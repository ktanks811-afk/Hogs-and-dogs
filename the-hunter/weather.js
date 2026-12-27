// The sky and the weather: clouds marched through a real 3D noise volume, the shade they drag over the hills, rain, wet ground,
// fractal lightning and thunder. Weather drifts from one kind to the next by itself, or stays on the kind the player picks.
//   const weather = createWeather({ renderer, scene, woods, map, audio: () => AudioContext | null, calm, phone })
//   weather.set('auto' | 'clear' | 'cloudy' | 'rain' | 'storm', now)      weather.update(dt, cam)      weather.strike()      weather.onthunder = metres => {}
//
// How it stays cheap: the clouds are painted into a dome picture a tile per frame (a full new sky about once a second) and blended from one to the
// next, so a frame marches only a few thousand rays. Rain, splashes and dust are placed by the graphics chip alone.
import * as THREE from 'three';

export const KINDS = {      // cover: how much of the sky is cloud. storm: how dark and tall. rain, wind. hold: seconds it stays when the weather is changing by itself
  clear: { name: 'Clear', cover: .30, storm: 0, rain: 0, wind: 0, hold: [90, 170], next: ['fair', 'fair', 'cloudy'] },
  fair: { name: 'Fair', cover: .46, storm: 0, rain: 0, wind: .15, hold: [80, 150], next: ['cloudy', 'clear', 'cloudy'] },
  cloudy: { name: 'Cloudy', cover: .70, storm: .25, rain: 0, wind: .3, hold: [60, 120], next: ['rain', 'fair', 'storm'] },
  rain: { name: 'Rain', cover: .86, storm: .55, rain: .55, wind: .4, hold: [70, 130], next: ['storm', 'cloudy', 'cloudy'] },
  storm: { name: 'Thunderstorm', cover: .94, storm: 1, rain: 1, wind: 1, hold: [70, 120], next: ['rain', 'rain', 'cloudy'] },
};
export const WEATHERS = { auto: 'Changing', clear: 'Clear', cloudy: 'Cloudy', rain: 'Rain', storm: 'Thunderstorm' };
const R = (a, b) => a + (b - a) * Math.random(), clamp = (x, a, b) => Math.min(b, Math.max(a, x)), ss = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x) }, V = v => ({ value: v });

// ---------- a bolt: a line broken in the middle again and again, each half pushed aside less than the last, with side branches that do the same ----------
export function bolt(from, to, random = Math.random) {      // returns [x0, y0, z0, x1, y1, z1, width, order, light] rows; order 0..1 is when the leader gets there
  const out = [], r = () => random() * 2 - 1;
  const grow = (a, b, depth, wide, t0, t1, main) => {
    let P = [a, b], push = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) * (main ? .115 : .17);
    for (let k = 0; k < depth; k++) { const Q = [P[0]]; for (let i = 1; i < P.length; i++) { const p = P[i - 1], q = P[i]; Q.push([(p[0] + q[0]) / 2 + r() * push, (p[1] + q[1]) / 2 + r() * push * .45, (p[2] + q[2]) / 2 + r() * push], q) } P = Q; push *= .54 }
    const n = P.length - 1; for (let i = 0; i < n; i++) { const u = i / n, w = wide * (main ? 1 - .35 * u : 1 - .85 * u); out.push([...P[i], ...P[i + 1], w, t0 + (t1 - t0) * u, main ? 1 : wide * .55 * (1 - u * .8)]);
      if (depth > 2 && i && i < n * .9 && random() < (main ? .15 : .10)) { const d = P[i + 1].map((v, k) => v - P[i][k]), l = Math.hypot(...d) || 1, left = (1 - u) * (main ? .42 : .5) * Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) * (.35 + random() * .65), e = [P[i][0] + (d[0] / l + r() * 1.1) * left, P[i][1] + Math.min(d[1] / l, -.12) * left * (.55 + random() * .5), P[i][2] + (d[2] / l + r() * 1.1) * left]; grow(P[i], e, depth - 2, w * .5, t0 + (t1 - t0) * u, Math.min(1, t0 + (t1 - t0) * u + .35), false) } }
  };
  grow(from, to, 7, 1, 0, 1, true); return out;
}

export function createWeather({ renderer, scene, woods, map, audio, calm = false, phone = true }) {
  const U = woods.uniforms, hdr = woods.look.hdr, W = { mode: 'auto', kind: 'fair', cover: .46, storm: 0, rain: 0, wind: .15, wet: 0, flash: 0, onthunder: null, get name() { return KINDS[W.kind].name } };
  const type = hdr ? THREE.HalfFloatType : THREE.UnsignedByteType, quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), stage = new THREE.Scene(), flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); quad.frustumCulled = false; stage.add(quad);
  const VERT = 'varying vec2 u; void main() { u = uv; gl_Position = vec4(position.xy, 0., 1.); }', pass = (m, to, layer) => { quad.material = m; renderer.setRenderTarget(to, layer); renderer.render(stage, flat) };
  const quietly = f => { const t = renderer.getRenderTarget(), a = renderer.autoClear, s = renderer.shadowMap.enabled, tm = renderer.toneMapping; renderer.autoClear = false; renderer.shadowMap.enabled = false; renderer.toneMapping = THREE.NoToneMapping; f(); renderer.autoClear = a; renderer.shadowMap.enabled = s; renderer.toneMapping = tm; renderer.setRenderTarget(t) };

  // ---------- the noise volume: rounded billows in red, fine wisps in green. Painted by the graphics chip, slice by slice ----------
  const VS = phone ? 48 : 64, vol = new THREE.WebGL3DRenderTarget(VS, VS, VS, { depthBuffer: false }); Object.assign(vol.texture, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, wrapR: THREE.RepeatWrapping, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false });
  const volM = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { z: V(0) }, vertexShader: VERT, fragmentShader: `varying vec2 u; uniform float z;
    vec3 h3(vec3 p, float n) { p = mod(p, n); p = vec3(dot(p, vec3(127.1, 311.7, 74.7)), dot(p, vec3(269.5, 183.3, 246.1)), dot(p, vec3(113.5, 271.9, 124.6))); return fract(sin(p) * 43758.5453); }
    float cells(vec3 p, float n) { p *= n; vec3 i = floor(p), f = fract(p); float d = 1.; for (int x = -1; x < 2; x++) for (int y = -1; y < 2; y++) for (int k = -1; k < 2; k++) { vec3 g = vec3(x, y, k), o = g + h3(i + g, n) - f; d = min(d, dot(o, o)); } return 1. - sqrt(d); }
    float grad(vec3 p, float n) { p *= n; vec3 i = floor(p), f = fract(p), w = f * f * f * (f * (f * 6. - 15.) + 10.); float v = 0.; for (int k = 0; k < 8; k++) { vec3 o = vec3(k & 1, (k >> 1) & 1, k >> 2), g = h3(i + o, n) * 2. - 1.; vec3 b = mix(1. - w, w, o); v += dot(g, f - o) * b.x * b.y * b.z; } return v; }
    void main() { vec3 p = vec3(u, z); float w = cells(p, 4.) * .62 + cells(p, 8.) * .26 + cells(p, 16.) * .12, g = grad(p, 4.) * .55 + grad(p + .3, 8.) * .28 + grad(p + .7, 16.) * .14; float body = clamp((g * 1.1 + .5) * .52 + w * .62 - .10, 0., 1.), wisp = cells(p + .37, 6.) * .6 + cells(p + .11, 12.) * .4; gl_FragColor = vec4(body, wisp, 0., 1.); }` });
  quietly(() => { for (let i = 0; i < VS; i++) { volM.uniforms.z.value = (i + .5) / VS; pass(volM, vol, i) } }); volM.dispose();

  // ---------- cloud density, shared by the sky picture and by the shade on the ground ----------
  const CU = { uVol: V(vol.texture), uNoise: U.uNoise, uSun: U.uSun, uSun0: V(new THREE.Color()), uAir: V(new THREE.Color()), uTop: V(new THREE.Color()), uCover: V(.46), uStorm: V(0), uGo: V(new THREE.Vector2()), uSeed: V(0) };
  const CLOUD = `precision highp sampler3D; uniform sampler3D uVol; uniform sampler2D uNoise; uniform vec3 uSun, uSun0, uAir, uTop; uniform float uCover, uStorm, uSeed; uniform vec2 uGo;
    const float RAD = 160000., LOW = 750., TALL = 1350.;
    float high(vec3 p) { return (p.y + dot(p.xz, p.xz) / (2. * RAD) - LOW) / TALL; }
    float dens(vec3 p, bool fine) { float h = high(p); if (h < 0. || h > 1.) return 0.; vec2 q = p.xz + uGo; vec2 m = texture2D(uNoise, q / 9400.).rg * .62 + texture2D(uNoise, q / 3900. + .37).gb * .38; float c = clamp(uCover + (m.x - .5) * 1.5 * (1. - .75 * uStorm), 0., 1.), top = mix(.34 + .5 * m.y, .95, uStorm);
      float shape = smoothstep(0., .09, h) * smoothstep(top, top * .35, h), b = texture(uVol, vec3(q.x, p.y * 1.25, q.y) / 2700.).r, d = clamp((b * mix(1., shape, .85) - (1. - c)) / max(c, .12), 0., 1.) * shape; if (d <= 0. || !fine) return d;
      float w = texture(uVol, vec3(q.x, p.y - uGo.x * .35, q.y) / 640. + b * .15).g; return max(0., d - (1. - w) * .42 * (1. - d) * mix(.55, 1., h)); }
    float into(float y, float far) { return -RAD * y + sqrt(RAD * RAD * y * y + 2. * RAD * far + far * far); }      // how far until a ray this steep reaches that height above a round earth\n`;
  const SIZE = phone ? 512 : 768, TILES = phone ? 8 : 6, STEPS = phone ? 30 : 44, skyRT = () => new THREE.WebGLRenderTarget(SIZE, SIZE, { type, depthBuffer: false }), maps = [skyRT(), skyRT(), skyRT()]; let a = 0, b = 1, c = 2, tile = 0;
  // sky pictures are domes seen from below: straight up is the middle, the horizon is the rim
  const cloudM = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, blending: THREE.NoBlending, uniforms: CU, vertexShader: VERT, fragmentShader: `varying vec2 u; ${CLOUD}
    float lobe(float g, float m) { float k = 1. + g * g - 2. * g * m; return (1. - g * g) / (12.566 * k * sqrt(k)); }
    void main() { vec2 q = u * 2. - 1.; float r2 = dot(q, q); if (r2 > 1.06) { gl_FragColor = vec4(0.); return; } r2 = min(r2, .9995); vec3 d = vec3(2. * q.x, 1. - r2, 2. * q.y) / (1. + r2);
      float t0 = into(d.y, LOW), t1 = min(into(d.y, LOW + TALL), t0 + 7000.), dt = (t1 - t0) / ${STEPS}., t = t0 + dt * fract(52.98 * fract(dot(gl_FragCoord.xy + uSeed, vec2(.0671, .00584)))), thru = 1.; vec3 sum = vec3(0.); float m = dot(d, uSun), ph = lobe(.72, m) * .55 + lobe(-.25, m) * .45 + lobe(.94, m) * .10, seen = 0., wt = 0.;
      for (int i = 0; i < ${STEPS}; i++) { vec3 p = d * t; float D = dens(p, true); if (D > .001) { float sig = D * mix(.0125, .021, uStorm), od = 0., st = 65.; vec3 s = p; for (int k = 0; k < ${phone ? 4 : 5}; k++) { s += uSun * st; od += dens(s, k < 2) * st; st *= 1.75; } od *= .013;
          float direct = exp(-od) * ph + exp(-od * .28) * .052 + exp(-od * .09) * .014, powder = 1. - .55 * exp(-D * 9.), h = clamp(high(p), 0., 1.); vec3 L = uSun0 * direct * powder * 2.55 + mix(uAir * mix(.62, .26, uStorm), uTop * .85 + uAir * .55, h) * mix(1., .50, uStorm); float T = exp(-sig * dt); sum += thru * (1. - T) * L; seen += thru * (1. - T) * t; wt += thru * (1. - T); thru *= T; if (thru < .02) break; } t += dt; }
      float a = 1. - thru, far = wt > 0. ? exp(-seen / wt / 15000.) : 0.; a *= far; sum *= far; float rim = smoothstep(.0, .035, d.y); gl_FragColor = vec4(sum * mix(1., .36 + .30 * smoothstep(.0, .5, d.y), uStorm * uStorm), a) * rim; }` });
  const shadeRT = new THREE.WebGLRenderTarget(96, 96, { depthBuffer: false }), shadeM = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, blending: THREE.NoBlending, uniforms: CU, vertexShader: VERT, fragmentShader: `varying vec2 u; ${CLOUD} void main() { vec2 g = (u - .5) * 900.; vec3 s = normalize(vec3(uSun.x, max(uSun.y, .2), uSun.z)); float od = 0.; for (int i = 0; i < 9; i++) { float y = LOW + TALL * (float(i) + .5) / 9.; od += dens(vec3(g.x, 0., g.y) + s * (y / s.y), false); } float o = 1. - exp(-od * TALL / 9. / s.y * .0085); gl_FragColor = vec4(o, 0., 0., 1.); }` });
  U.uCloudShade.value = shadeRT.texture; U.uSkyA.value = maps[0].texture; U.uSkyB.value = maps[1].texture;
  const paint = (to, k) => { const s = SIZE / TILES; to.scissorTest = true; to.scissor.set((k % TILES) * s, Math.floor(k / TILES) * s, Math.ceil(s), Math.ceil(s)); pass(cloudM, to); to.scissorTest = false };
  const order = Array.from({ length: TILES * TILES }, (_, i) => i).filter(i => { const x = Math.abs((i % TILES) - (TILES - 1) / 2) - .5, y = Math.abs(Math.floor(i / TILES) - (TILES - 1) / 2) - .5; return Math.hypot(Math.max(0, x), Math.max(0, y)) < TILES / 2 });
  const whole = () => quietly(() => { for (const m of maps) { m.scissorTest = false; m.scissor.set(0, 0, SIZE, SIZE) } pass(cloudM, maps[a]); pass(cloudM, maps[b]); pass(shadeM, shadeRT); tile = 0; U.uSkyMix.value = 0 });

  // ---------- the ground's height as a picture, so rain and splashes land on it without the main program ----------
  const HN = 256, HE = map.edge * 2, hd = new Uint16Array(HN * HN); for (let j = 0; j < HN; j++) for (let i = 0; i < HN; i++) { const x = (i + .5) / HN * HE - map.edge, z = (j + .5) / HN * HE - map.edge; hd[j * HN + i] = THREE.DataUtils.toHalfFloat(Math.max(map.heightAt(x, z), map.waterAt(x, z) ?? -99)) }
  const high = new THREE.DataTexture(hd, HN, HN, THREE.RedFormat, THREE.HalfFloatType); high.minFilter = high.magFilter = THREE.LinearFilter; high.needsUpdate = true;
  const G = { ...U, uHigh: V(high), uAmt: V(0), uBlow: V(new THREE.Vector2()), uClock: V(0), uDry: V(0), uMotes: V(1) }, HEAD = `uniform sampler2D uHigh; uniform float uAmt, uClock, uDry; uniform vec2 uBlow; float land(vec2 p) { return texture2D(uHigh, p / ${HE.toFixed(1)} + .5).r; }\n`;
  const field = (n, seedN, vert, frag, order2, blend = {}) => { const g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1); g.index = q.index; g.setAttribute('position', q.attributes.position); g.setAttribute('uv', q.attributes.uv); const S = new Float32Array(n * 4); for (let i = 0; i < n * 4; i++) S[i] = Math.random(); g.setAttribute('seed', new THREE.InstancedBufferAttribute(S, 4)); g.instanceCount = n; const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: G, ...blend, vertexShader: vert, fragmentShader: frag })); m.frustumCulled = false; m.renderOrder = order2; m.visible = false; m.userData.full = n; scene.add(m); return m };
  const END = '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}';
  // rain: streaks that fall through a box that follows you; each is smeared along its own speed, the way an eye sees it
  const rain = field(phone ? 2600 : 3600, 4, `attribute vec4 seed; varying vec2 u; varying float vA; varying vec3 vW; ${HEAD}
    void main() { u = uv; vec3 B = vec3(15., 9., 15.); float v = 8.2 + seed.w * 2.4; vec3 fall = vec3(uBlow.x, -v, uBlow.y), p = seed.xyz * B + vec3(uBlow.x, -v, uBlow.y) * uClock; p = mod(p - cameraPosition + B * .5, B) - B * .5 + cameraPosition; vec3 eye = cameraPosition - p; float d = length(eye), on = step(seed.w, uAmt) * step(land(p.xz), p.y) * smoothstep(uDry, uDry + .4, length(eye.xz)); vec3 ax = normalize(fall), side = normalize(cross(ax, eye)); float w = max(.0020, d * .0012);
      vA = on * smoothstep(.7, 2.2, d) * smoothstep(7.4, 5., d) * sqrt(.0020 / w) ; p += side * position.x * w * 2. - fall * (position.y + .5) * .030; vW = p; gl_Position = on > .5 ? projectionMatrix * viewMatrix * vec4(p, 1.) : vec4(0., 0., 2., 1.); }`,
    `${woods.FRAG_COMMON} varying vec2 u; varying float vA; void main() { float a = smoothstep(0., .5, u.x) * smoothstep(1., .5, u.x) * smoothstep(0., .25, u.y) * smoothstep(1., .5, u.y) * vA * 1.15; vec3 v = normalize(vW - uEye); vec3 c = uHaze * 2.1 + uSunCol * .05 * (.4 + 4. * pow(max(dot(v, uSun), 0.), 6.)) + uFlash; gl_FragColor = vec4(c, a);${END}`, 36);
  // splashes: a crown of water and a ring, on the ground where each drop lands
  const splash = field(phone ? 620 : 1000, 4, `attribute vec4 seed; varying vec2 u; varying float vK, vR; varying vec3 vW; ${HEAD}
    void main() { u = uv; float T = .34 + seed.w * .2, k0 = uClock / T + seed.z * 7., id = floor(k0), k = fract(k0); vec2 h = fract(sin(vec2(dot(vec2(id, seed.x * 91.), vec2(12.99, 78.23)), dot(vec2(id, seed.y * 53.), vec2(39.35, 11.14)))) * 43758.5), o = (h - .5) * 20.; vec2 q = floor(cameraPosition.xz / 20.) * 20. + o; q += 20. * floor((cameraPosition.xz - q) / 20. + .5); float y = land(q) + .025, d = distance(vec3(q.x, y, q.y), cameraPosition), on = step(seed.w * .999, uAmt) * step(uDry, distance(q, cameraPosition.xz)); vK = k; vR = step(.55, seed.y);
      vec3 p = vec3(q.x, y, q.y); vec2 e = normalize(cameraPosition.xz - q); float s = vR > .5 ? .05 + .16 * k : .05 + .07 * k; p += vR > .5 ? vec3(position.x, 0., position.y) * s : vec3(e.y * position.x * s, (position.y + .5) * s * 1.1, -e.x * position.x * s); vW = p; gl_Position = on > .5 && d < 11. ? projectionMatrix * viewMatrix * vec4(p, 1.) : vec4(0., 0., 2., 1.); }`,
    `${woods.FRAG_COMMON} varying vec2 u; varying float vK, vR; void main() { vec2 p = u - .5; float a; if (vR > .5) { float r = length(p) * 2.; a = smoothstep(.62, .82, r) * smoothstep(1., .86, r) * (1. - vK) * .5; } else { float x = p.x * 2., rays = .5 + .5 * sin(x * 22. + floor(vK * 3.)); a = smoothstep(.25, .0, abs(u.y - (.25 + .7 * abs(x)) * sin(min(vK * 1.3 + .15, 1.) * 3.14))) * rays * (1. - vK) * smoothstep(1., .8, abs(x)) * .55; } if (a < .01) discard; gl_FragColor = vec4(uHaze * 1.9 + uSunCol * .03 + uFlash, a);${END}`, 34);
  // dust and tiny seeds that hang in the air and light up where the sun gets through
  const motes = field(phone ? 260 : 460, 4, `attribute vec4 seed; varying vec2 u; varying float vA; varying vec3 vW; ${HEAD}
    void main() { u = uv; vec3 B = vec3(13., 5.5, 13.), p = seed.xyz * B + vec3(uBlow.x * .16 + .05, -.035 - .05 * seed.w, uBlow.y * .16) * uClock + vec3(sin(uClock * .7 + seed.w * 40.), sin(uClock * .5 + seed.x * 40.) * .6, cos(uClock * .6 + seed.y * 40.)) * .22; p = mod(p - cameraPosition + B * .5, B) - B * .5 + cameraPosition; vec3 eye = cameraPosition - p; float d = length(eye), s = max(.0035 + .004 * seed.w * seed.w, d * .0016); vA = smoothstep(.5, 1.6, d) * smoothstep(6.4, 3.5, d) * step(land(p.xz), p.y); vec3 e = normalize(eye), r = normalize(cross(vec3(0., 1., 0.), e)), q = cross(e, r); vW = p; p += (r * position.x + q * position.y) * s * 2.; gl_Position = vA > .001 ? projectionMatrix * viewMatrix * vec4(p, 1.) : vec4(0., 0., 2., 1.); }`,
    `${woods.FRAG_COMMON} uniform float uMotes; varying vec2 u; varying float vA; void main() { float r = length(u - .5) * 2., s = bakedShade(vW, vW.y - .3).r; vec3 d = normalize(vW - uEye); float g = .25 + 2.6 * pow(max(dot(d, uSun), 0.), 3.); float a = smoothstep(1., .1, r) * vA * uMotes; gl_FragColor = vec4(uSunCol * s * s * g * .16 * a, 1.);${END}`, 33, { blending: THREE.AdditiveBlending });

  // ---------- lightning ----------
  const MAXB = 900, bg = new THREE.InstancedBufferGeometry(), bq = new THREE.PlaneGeometry(1, 1); bg.index = bq.index; bg.setAttribute('position', bq.attributes.position); const B = ['bA', 'bB', 'bC'].map(k => { const t = new THREE.InstancedBufferAttribute(new Float32Array(MAXB * 3), 3); bg.setAttribute(k, t); return t }), BU = { uK: V(0), uLead: V(0), uAir2: V(1) };
  const boltM = new THREE.Mesh(bg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: BU, vertexShader: 'attribute vec3 bA, bB, bC; varying vec2 q; varying float vL; uniform float uLead; void main() { vec4 a = projectionMatrix * viewMatrix * vec4(bA, 1.), b = projectionMatrix * viewMatrix * vec4(bB, 1.); if (a.w < 1. || b.w < 1. || bC.y > uLead) { gl_Position = vec4(0., 0., 2., 1.); return; } vec2 as = vec2(projectionMatrix[1][1] / projectionMatrix[0][0], 1.), d = (b.xy / b.w - a.xy / a.w) * as; float l = max(length(d), 1e-5); d /= l; float w = .030 * (.35 + .65 * bC.x); vec4 p = position.x < 0. ? a : b; vec2 o = vec2(-d.y, d.x) * position.y * 2. * w + d * sign(position.x) * .0011; q = vec2(position.y * 2., w); vL = bC.z; gl_Position = vec4(p.xy + o / as * p.w, p.w * .99995, p.w); }',
    fragmentShader: 'varying vec2 q; varying float vL; uniform float uK, uAir2; void main() { float x = abs(q.x) * q.y, core = smoothstep(.0030, .0010, x / (.35 + .65 * vL)), halo = exp(-x * x / .00003) * .10 + exp(-x * x / .00022) * .022; gl_FragColor = vec4((vec3(1.) * core * 9. + vec3(.62, .78, 1.) * halo * 6.) * uK * (.25 + .75 * vL) * uAir2, 1.); }' })); boltM.frustumCulled = false; boltM.renderOrder = 16; boltM.visible = false; scene.add(boltM);
  let hot = null, nextBolt = 6; const D = new THREE.Vector3();
  W.strike = (cam, near) => {
    cam.getWorldDirection(D); const ahead = Math.atan2(D.x, D.z), az = ahead + (Math.random() < .7 ? R(-.55, .55) : R(-3.1, 3.1)), far = near ?? R(480, 1150), x = cam.position.x + Math.sin(az) * far, z = cam.position.z + Math.cos(az) * far, sheet = near === undefined && Math.random() < .35; hot = { t: 0, far: far * R(1, 2.2), az, sheet, hits: calm ? [[.02, .5]] : [[.055, 1], ...Array.from({ length: Math.floor(R(1, 3)) }, (_, i) => [.19 + i * R(.13, .19), R(.4, .75)])] };
    if (!sheet) { const S = bolt([x + R(-90, 90), 560, z + R(-90, 90)], [x, map.heightAt(clamp(x, -300, 300), clamp(z, -300, 300)) - 2, z]).slice(0, MAXB); S.forEach((s, i) => { B[0].array.set(s.slice(0, 3), i * 3); B[1].array.set(s.slice(3, 6), i * 3); B[2].array.set(s.slice(6), i * 3) }); B.forEach(t => { t.needsUpdate = true }); bg.instanceCount = S.length } else bg.instanceCount = 0;
    U.uBoltAt.value.set(Math.sin(az), .42, Math.cos(az)).normalize(); thunder(hot.far, sheet); W.onthunder?.(hot.far); return hot;
  };
  const ZERO = new THREE.Color(0, 0, 0); function burn(dt) {
    let k = 0; if (hot) { hot.t += dt; for (const [t, p] of hot.hits) if (hot.t > t) k = Math.max(k, p * Math.exp(-(hot.t - t) * (calm ? 3 : 13))); BU.uLead.value = hot.t < .055 ? hot.t / .055 : 2; BU.uK.value = Math.max(k, hot.t < .055 ? .10 : 0) * (U.uDark.value > .5 ? .35 : 1); boltM.visible = !hot.sheet && BU.uK.value > .004; if (hot.t > 1.4) { hot = null; boltM.visible = false } }
    W.flash = k; const f = k * (calm ? .25 : 1) * (U.uDark.value > .5 ? .30 : 1); U.uFlash.value.copy(ZERO).setRGB(.80 * f, .92 * f, 1.06 * f).multiplyScalar(.62);
  }

  // ---------- sounds: rain on leaves and thunder, both made from noise ----------
  let noise = null, bed = null; const hiss = ac => { if (noise) return noise; const n = ac.sampleRate * 4, q = ac.createBuffer(1, n, ac.sampleRate), x = q.getChannelData(0); for (let i = 0; i < n; i++) x[i] = (Math.random() * 2 - 1) * (Math.random() < .004 ? 2.2 : .55); const m = 3000; for (let i = 0; i < m; i++) x[i] = x[i] * i / m + x[n - m + i] * (1 - i / m); return noise = q };
  const patter = ac => { const mk = (type2, f, q) => { const s = ac.createBufferSource(), e = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = hiss(ac); s.loop = true; s.loopEnd = 4 - 3000 / ac.sampleRate; e.type = type2; e.frequency.value = f; e.Q.value = q; g.gain.value = 0; s.connect(e).connect(g).connect(ac.destination); s.start(0, Math.random() * 3); return g.gain }; return [mk('bandpass', 5200, .5), mk('lowpass', 750, .3)] };
  function thunder(far, sheet) {      // sound needs three seconds a kilometre; near strikes crack, far ones only roll
    const ac = audio(); if (!ac || ac.state !== 'running') return; const T = ac.currentTime + far / 343, near = clamp(1 - far / 1400, 0, 1), n = Math.floor(ac.sampleRate * (4.5 + far / 500)), q = ac.createBuffer(1, n, ac.sampleRate), x = q.getChannelData(0), claps = Array.from({ length: 7 + Math.floor(R(0, 6)) }, (_, i) => [i ? R(.05, .7) ** 1.3 * n : 0, R(.25, 1) * (i ? .8 : 1), R(.12, .7) * ac.sampleRate]); let s1 = 0, s2 = 0;
    for (let i = 0; i < n; i++) { let e = 0; for (const [at, k, l] of claps) if (i > at) e += k * Math.exp(-(i - at) / l); s1 = s1 * .985 + (Math.random() * 2 - 1) * .13; s2 = s2 * .7 + (Math.random() * 2 - 1) * .3; x[i] = (s1 * 1.5 + s2 * near * .7 * Math.exp(-i / ac.sampleRate * 5)) * e * (1 - i / n) }
    const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = q; f.type = 'lowpass'; f.frequency.setValueAtTime(260 + 4200 * near, T); f.frequency.exponentialRampToValueAtTime(160, T + 3); g.gain.value = (.34 + .5 * near) * (sheet ? .6 : 1); s.connect(f).connect(g).connect(ac.destination); s.start(T);
  }

  // ---------- each frame ----------
  let hold = 100, frame = 0, light = null, roof = 0; const go = CU.uGo.value.set(R(0, 9000), R(0, 9000)), sub = new THREE.Vector2(); W.go = go;
  W.set = (mode, now) => { W.mode = mode; W.kind = mode === 'auto' ? (now ? 'fair' : W.kind) : mode; hold = R(...KINDS[W.kind].hold); if (now) { const k = KINDS[W.kind]; Object.assign(W, { cover: k.cover, storm: k.storm, rain: k.rain, wind: k.wind, wet: k.rain > 0 ? 1 : 0 }); light = null } };
  W.dry = r => { roof = r };
  W.update = (dt, cam) => {
    const real = Math.min(dt, .1); if (W.mode === 'auto' && (hold -= dt) < 0) { const L = KINDS[W.kind].next; W.kind = L[Math.floor(Math.random() * L.length)]; hold = R(...KINDS[W.kind].hold) }
    const k = KINDS[W.kind], ease = 1 - Math.exp(-dt / 9), wasRain = k.rain > W.rain ? ss(.62, .82, W.cover) : 1; W.cover += (k.cover - W.cover) * ease; W.storm += (k.storm - W.storm) * ease; W.wind += (k.wind - W.wind) * ease; W.rain += (k.rain * wasRain - W.rain) * (1 - Math.exp(-dt / 6)); W.wet += ((W.rain > .04 ? 1 : 0) - W.wet) * (1 - Math.exp(-dt * (W.rain > .04 ? .03 + .09 * W.rain : .011)));
    const wx = Math.sin(woods.windAt), wz = Math.cos(woods.windAt), sp = 11 + 14 * W.wind; go.x -= wx * sp * dt; go.y -= wz * sp * dt; CU.uCover.value = W.cover; CU.uStorm.value = W.storm; const over = ss(.60, .92, W.cover);
    CU.uSun0.value.copy(woods.base.sun); CU.uAir.value.copy(woods.base.haze); CU.uTop.value.copy(woods.base.zenith); burn(real); woods.tone({ over, storm: W.storm, rain: W.rain, flash: W.flash * (calm ? .25 : 1) }); woods.look.dim = -.55 * W.storm * over; U.uWet.value = W.wet; U.uRain.value = W.rain;
    if (light !== woods.time) { light = woods.time; whole() } else quietly(() => { CU.uSeed.value = (CU.uSeed.value + 3.7) % 64; paint(maps[c], order[tile]); if (frame++ % 3 === 0) pass(shadeM, shadeRT); U.uSkyMix.value = tile / order.length; if (++tile >= order.length) { tile = 0;[a, b, c] = [b, c, a]; U.uSkyA.value = maps[a].texture; U.uSkyB.value = maps[b].texture; U.uSkyMix.value = 0 } });
    G.uClock.value += dt; G.uAmt.value = W.rain; G.uBlow.value.set(wx, wz).multiplyScalar(1 + 3.2 * W.wind); G.uDry.value += ((roof || 0) - G.uDry.value) * (1 - Math.exp(-dt * 8)); rain.visible = splash.visible = W.rain > .02; motes.visible = !cam.userData.scoped && U.uDark.value < .5 && over < .9; G.uMotes.value = (1 - over) * (1 - W.wet * .6);
    if (W.storm > .75 && W.rain > .4 && (nextBolt -= dt) < 0) { nextBolt = R(6, 17); W.strike(cam) }
    const ac = audio(); if (ac && ac.state === 'running') { bed ||= patter(ac); bed[0].setTargetAtTime(W.rain * .075, ac.currentTime, .5); bed[1].setTargetAtTime(W.rain * .10, ac.currentTime, .5) }
  };
  W.quiet = () => { if (bed) for (const g of bed) g.setTargetAtTime(0, audio().currentTime, .3) }; W.meshes = [rain, splash, motes, boltM]; W.maps = maps; return W;
}
