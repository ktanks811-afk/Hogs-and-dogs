// The camera's film: draws the scene in full high dynamic range, then sun glow, eye adjustment, ACES filmic tone mapping and the
// color grade in one last pass.
//   look.impact(x, y, strength)    an impact frame: for under a tenth of a second the picture snaps to hard contrast with streaks out of x, y (0..1)
//   const look = createLook(renderer, { quality }); look.setTime('morning'); look.setSize(); look.render(scene, camera, dt)
// Falls back to plain ACES where a phone cannot draw to high-range targets (look.hdr is false).
import * as THREE from 'three';

// ev: exposure in stops. warm/tint: white balance. con: contrast round middle grey. sat, vib: saturation, and extra for dull colors.
// lift/gain: colors pushed into shadows and highlights. glow: how much bright light spreads. vig: corner falloff. key: brightness the eye settles on.
export const GRADES = {
  dawn: { ev: 1.75, warm: -.03, tint: .0, con: 1.16, sat: 1.0, vib: .20, lift: [-.003, .000, .007], gain: [1.02, 1.0, .98], glow: .16, vig: .34, key: .085, night: 1 },
  sunrise: { ev: .30, warm: .05, tint: .010, con: 1.22, sat: 1.10, vib: .30, lift: [-.004, .000, .005], gain: [1.06, 1.0, .92], glow: .13, vig: .30, key: .19 },
  morning: { ev: .34, warm: .045, tint: .004, con: 1.24, sat: 1.10, vib: .34, lift: [-.003, .001, .003], gain: [1.05, 1.005, .94], glow: .08, vig: .25, key: .18 },
  midday: { ev: .28, warm: .025, tint: .0, con: 1.20, sat: 1.10, vib: .30, lift: [-.002, .000, .003], gain: [1.02, 1.0, .97], glow: .06, vig: .20, key: .19 },
  evening: { ev: .38, warm: .065, tint: .012, con: 1.22, sat: 1.12, vib: .30, lift: [-.004, .0, .005], gain: [1.08, .995, .88], glow: .12, vig: .30, key: .18 },
};
const VERT = 'varying vec2 u; void main() { u = uv; gl_Position = vec4(position.xy, 0., 1.); }';

export function createLook(renderer, { quality = 'phone' } = {}) {
  const gl = renderer.getContext(); let hdr = !!(renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float')); let grade = GRADES.morning, name = 'morning';
  const look = { hdr, on: true, setTime(n) { name = n; grade = GRADES[n]; apply() }, get time() { return name }, setSize() { }, impact() { }, render(s, c) { renderer.render(s, c) } }; let apply = () => { };
  let samples = Math.min(4, gl.getParameter(gl.MAX_SAMPLES)); const works = n => { const t = new THREE.WebGLRenderTarget(8, 8, { type: THREE.HalfFloatType, samples: n }); renderer.setRenderTarget(t); const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE; renderer.setRenderTarget(null); t.dispose(); return ok };
  if (hdr && !works(samples)) { samples = 0; hdr = works(0) } look.hdr = hdr;
  if (!hdr) { renderer.toneMapping = THREE.ACESFilmicToneMapping; apply = () => { renderer.toneMappingExposure = 2 ** (grade.ev + (grade.night ? 1.6 : 0)) }; return look }
  renderer.toneMapping = THREE.NoToneMapping;                                  // tone mapping happens once, at the end
  const rt = (w, h, o = {}) => new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false, ...o }), scene = rt(4, 4, { depthBuffer: true, samples });
  const LV = quality === 'phone' ? 5 : 6, down = [], up = []; for (let i = 0; i < LV; i++) { down.push(rt(2, 2)); if (i < LV - 1) up.push(rt(2, 2)) } const near = { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }, eye = [rt(1, 1, near), rt(1, 1, near)]; let e = 0, fresh = 2, scale = 1, struck = 0, STRIKE = .085;
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), stage = new THREE.Scene(), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); quad.frustumCulled = false; stage.add(quad);
  const mat = (f, uniforms) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: 'varying vec2 u;\n' + f, uniforms, depthTest: false, depthWrite: false }), V = v => ({ value: v });
  const mDown = mat(`uniform sampler2D t; uniform vec2 px; uniform float first;
    vec3 s(vec2 o) { vec3 c = clamp(texture2D(t, u + o * px).rgb, 0., 24.); if (!(c.r + c.g + c.b < 100.)) c = vec3(0.); return first > .5 ? c / (1. + max(c.r, max(c.g, c.b)) * .25) : c; }
    void main() { vec3 a = s(vec2(0.)) * 4. + s(vec2(-1., -1.)) + s(vec2(1., -1.)) + s(vec2(-1., 1.)) + s(vec2(1., 1.)); a /= 8.; if (first > .5) a /= max(1. - max(a.r, max(a.g, a.b)) * .25, .12); gl_FragColor = vec4(a, 1.); }`, { t: V(null), px: V(new THREE.Vector2()), first: V(0) });
  const mUp = mat(`uniform sampler2D t, b; uniform vec2 px; void main() { vec3 a = vec3(0.); for (int i = -1; i < 2; i++) for (int j = -1; j < 2; j++) a += texture2D(b, u + vec2(i, j) * px).rgb * (i == 0 ? 2. : 1.) * (j == 0 ? 2. : 1.); gl_FragColor = vec4(mix(texture2D(t, u).rgb, a / 16., .62), 1.); }`, { t: V(null), b: V(null), px: V(new THREE.Vector2()) });
  // the eye: the pupil (red) reacts fast and the retina (green) slowly, both quicker to brighter light than to darkness, as real eyes are.
  // It reads 160 centre-weighted points and mostly ignores the few that are far from the rest, so a campfire or the sun does not black out the woods.
  const mEye = mat(`uniform sampler2D t, old; uniform float dt, first; void main() { vec4 was = clamp(texture2D(old, vec2(.5)), -11., 5.); float s = 0., n = 0., mid = was.r; if (first > .5) { mid = 0.; for (int i = 0; i < 16; i++) for (int j = 0; j < 10; j++) mid += log2(max(dot(texture2D(t, (vec2(i, j) + .5) / vec2(16., 10.)).rgb, vec3(.2126, .7152, .0722)), .0004)) / 160.; }
    for (int i = 0; i < 16; i++) for (int j = 0; j < 10; j++) { vec2 p = (vec2(i, j) + .5) / vec2(16., 10.); float l = log2(max(dot(texture2D(t, p).rgb, vec3(.2126, .7152, .0722)), .0004)), o = l - mid, w = (1.3 - length(p - vec2(.5, .42))) / (1. + (o > 0. ? .30 : .14) * o * o); s += l * w; n += w; }
    float now = clamp(s / n, -11., 5.); vec2 k = first > .5 ? vec2(1.) : 1. - exp(-dt * (now > was.r ? vec2(4.5, 1.1) : vec2(1.3, .28))); gl_FragColor = vec4(mix(was.rg, vec2(now), k), now, 1.); }`, { t: V(null), old: V(null), dt: V(0), first: V(1) });
  const G = { t: V(scene.texture), bloom: V(null), eye: V(null), ev: V(0), key: V(.18), white: V(new THREE.Vector3()), con: V(1), sat: V(1), vib: V(0), lift: V(new THREE.Vector3()), gain: V(new THREE.Vector3()), glow: V(0), vig: V(0), seed: V(0), aspect: V(1), night: V(0), hit: V(new THREE.Vector3(.5, .5, 0)), px: V(new THREE.Vector2()), crisp: V(quality === 'phone' ? .22 : .16), airA: V(new THREE.Vector4()), airB: V(new THREE.Vector4()), airC: V(new THREE.Vector4()), tide: V(0), heatA: V(new THREE.Vector4()), heatB: V(new THREE.Vector4()), warm: V(new THREE.Vector3()), flare: V(null), rays: V(0), streak: V(0), past: V(new THREE.Matrix4()), swing: V(0), mover: V([0, 1, 2].map(() => new THREE.Vector4(-9, -9, 1, 1))), moved: V([0, 1, 2].map(() => new THREE.Vector2())) };
  look.air = { k: 0, t: 0, nose: new THREE.Vector2(), up: new THREE.Vector2(), dn: new THREE.Vector2(), tail: new THREE.Vector2(), end: new THREE.Vector2() };      // where a bullet's pressure waves are on screen (bullet-film.js)
  const mFilm = mat(/* glsl */`uniform sampler2D t, bloom, eye; uniform float ev, key, con, sat, vib, glow, vig, seed, aspect, crisp, night; uniform vec3 white, lift, gain, hit; uniform vec2 px; uniform vec4 airA, airB, airC, heatA, heatB, mover[3]; uniform vec2 moved[3]; uniform vec3 warm; uniform sampler2D flare; uniform float tide, rays, streak, swing; uniform mat4 past;
    // light bends where the air is squeezed: across the two edges of the wave, and in the churned air behind the bullet
    vec2 edge(vec2 p, vec2 a, vec2 b, float w) { vec2 d = b - a; float L = length(d) + 1e-5; d /= L; vec2 q = p - a; float s = dot(q, d), y = d.x * q.y - d.y * q.x, g = y / (w * (1. + s / L)); return vec2(-d.y, d.x) * g * exp(-g * g) * step(0., s) * smoothstep(1.6, .1, s / L) * w; }
    vec2 bent(vec2 p0) { vec2 k = vec2(aspect, 1.), p = p0 * k, n = airA.xy * k, o = (edge(p, n, airA.zw * k, .010) + edge(p, n, airB.xy * k, .010)) * 1.5, a = airB.zw * k, d = airC.xy * k - a; float L = length(d) + 1e-5; d /= L; float s = dot(p - a, d) / L, y = d.x * (p - a).y - d.y * (p - a).x, w = .012 + .030 * s, m = exp(-y * y / (w * w)) * step(0., s) * smoothstep(1.7, .2, s); o += m * .0075 * vec2(sin(s * 31. + airC.w * 47. + y * 260.), cos(s * 27. + airC.w * 53. - y * 310.)); return o / k * airC.z; }
    // hot air: rising sheets of warm and cool air act as weak lenses, strongest just above whatever is hot
    vec2 sheets(vec2 p) { return vec2(sin(p.y * 61. - tide * 9.1 + 2.3 * sin(p.x * 37. + tide * 2.1)) + .6 * sin(p.y * 117. - tide * 15.3 + p.x * 71.), .6 * sin(p.y * 83. - tide * 11.7 + p.x * 53.)); }
    vec2 swim(vec2 p) { vec2 o = vec2(0.), k = vec2(aspect, 1.); for (int i = 0; i < 2; i++) { vec4 h = i < 1 ? heatA : heatB; float a = i < 1 ? warm.x : warm.y; if (a > .00005) { vec2 e = (p - h.xy) / h.zw; o += a * exp(-e.x * e.x * 2.2) * smoothstep(-1.1, -.55, e.y) * smoothstep(1.3, .0, e.y) * sheets(p * k * .55 / max(h.w * 3., .12)); } } if (warm.z > .00001) o += warm.z * sheets(p * k * 1.6) * smoothstep(1.1, .25, p.y); return o / k; }
    // how far this spot moved while the shutter was open: from the turn of the camera, or from the animal that covers it
    vec2 sweep(vec2 p, float who) { vec4 q = past * vec4(p * 2. - 1., 1., 1.); vec2 v = (p - (q.xy / q.w * .5 + .5)); if (who > .6 && who < .93) for (int i = 0; i < 3; i++) { vec2 e = (p - mover[i].xy) / mover[i].zw; v = mix(v, moved[i], smoothstep(1.25, .75, length(e))); } v *= swing; float l = length(v); return v * min(1., .024 / max(l, 1e-6)); }
    const vec3 Y = vec3(.2126, .7152, .0722);
    // ACES: sRGB to the wide AP1 space, the reference rendering and output fits, and back
    const mat3 IN = mat3(.59719, .07600, .02840, .35458, .90834, .13383, .04823, .01566, .83777), OUT = mat3(1.60475, -.10208, -.00327, -.53108, 1.10813, -.07276, -.07367, -.00605, 1.07602);
    vec3 fit(vec3 v) { return (v * (v + .0245786) - .000090537) / (v * (.983729 * v + .4329510) + .238081); }
    vec3 squeeze(vec3 c) { float a = max(c.r, max(c.g, c.b)); if (a <= 0.) return c; vec3 d = (a - c) / a, k = max(d - .80, 0.); d = min(d, vec3(.80)) + k / (1. + k * 3.2); return a - d * a; }      // eases very strong colors in so bright leaves keep their detail
    vec3 aces(vec3 c) { return clamp(OUT * fit(squeeze(max(IN * c, 0.)) / .6), 0., 1.); }
    float rnd(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233)) + seed) * 43758.5453); }
    void main() {
      vec2 uu = u; if (airC.z > .01) uu += bent(u); if (warm.x + warm.y + warm.z > .00005) uu += swim(u) * step(.5, texture2D(t, u).a); vec3 c = clamp(texture2D(t, uu).rgb, 0., 200.); if (!(c.r + c.g + c.b < 1000.)) c = vec3(0.);
      { vec3 a = texture2D(t, uu + vec2(px.x, 0.)).rgb, b = texture2D(t, uu - vec2(px.x, 0.)).rgb, d = texture2D(t, uu + vec2(0., px.y)).rgb, e = texture2D(t, uu - vec2(0., px.y)).rgb; vec3 lo = min(c, min(min(a, b), min(d, e))), hi = max(c, max(max(a, b), max(d, e))); c = clamp(c + (c - (a + b + d + e) * .25) * crisp * 2., lo, hi); }
      if (hit.z > .01) { vec3 b = c; for (int i = 1; i < 7; i++) b += min(texture2D(t, mix(u, hit.xy, float(i) * .011 * hit.z)).rgb, 24.); c = mix(c, b / 7., .85); }
      if (swing > .001) { vec2 v = sweep(u, texture2D(t, u).a); float l = length(v / px), me = texture2D(t, u).a; if (l > 1.2 && me > .5) { vec3 b = c; float w = 1., j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) - .5; for (int i = -4; i < 5; i++) { if (i == 0) continue; vec4 k = texture2D(t, uu + v * (float(i) + j) / 8.); if (k.a > .5) { b += min(k.rgb, 24.); w += 1.; } } c = mix(c, b / w, smoothstep(1.2, 3.5, l)); } }
      c = mix(c, texture2D(bloom, u).rgb, glow); if (rays + streak > .001) { vec4 f = texture2D(flare, u); c += f.rgb * rays + vec3(.62, .80, 1.15) * f.a * streak; }
      vec2 ad = texture2D(eye, vec2(.5)).rg; float seen = mix(ad.r, ad.g, .4), stops = clamp((log2(key) - seen) * .60, -1.5, 1.2); c *= exp2(ev + stops);
      if (night > .01) { float rods = night * (1. - smoothstep(.02, .30, dot(c, Y))) * (1. - smoothstep(.0, .55, c.r - c.b)); c = mix(c, dot(c, vec3(.06, .50, .44)) * vec3(.74, .93, 1.32), rods * .72); }      // in the dark, color fades and blue holds on longest
      vec2 q = (u - .5) * vec2(mix(1., aspect, .5), 1.); c *= 1. - vig * smoothstep(.25, 1.05, length(q) * 1.25);
      c *= white; float l = max(dot(c, Y), 1e-5), l2 = .18 * pow(l / .18, con); c *= l2 / l; l = l2;
      float mx = max(c.r, max(c.g, c.b)), mn = min(c.r, min(c.g, c.b)), s = (mx - mn) / max(mx, 1e-5); c = max(mix(vec3(l), c, sat + vib * (1. - s) * (1. - s)), 0.);
      if (hit.z > .01) { vec2 d = (u - hit.xy) * vec2(aspect, 1.); float a = atan(d.y, d.x), r = length(d), ray = fract(sin(floor(a * 23.) * 12.99 + seed) * 43758.5), ink = dot(c, Y); c = mix(c, vec3(.95, .84, .72) * .62 * smoothstep(.10, .40, ink), .55 * hit.z); c *= 1. - hit.z * .75 * step(.62, ray) * smoothstep(.16 + .25 * ray, .75, r); }
      c = aces(c); float y = dot(c, Y); c = c * mix(vec3(1.), gain, smoothstep(.12, .8, y)) + lift * (1. - smoothstep(0., .45, y)); c = clamp(c, 0., 1.);
      c = mix(c * 12.92, 1.055 * pow(c, vec3(1. / 2.4)) - .055, step(.0031308, c)); float g = rnd(gl_FragCoord.xy) + rnd(gl_FragCoord.yx + 7.) - 1.; c += g * (.0045 + .012 * (1. - y) * step(.001, y)); gl_FragColor = vec4(c, 1.); }`, G);
  mFilm.toneMapped = false;
  // sun rays and the sideways streak of a wide-screen (anamorphic) lens, both worked out at an eighth of the size: what is bright first, then smeared outward from the sun and along the frame
  const fl = [rt(2, 2), rt(2, 2), rt(2, 2)], sunXY = V(new THREE.Vector2()), mBright = mat(`uniform sampler2D t; uniform vec2 sun; uniform float aspect; void main() { vec3 c = texture2D(t, u).rgb; float l = dot(c, vec3(.2126, .7152, .0722)); vec2 d = (u - sun) * vec2(aspect, 1.); vec3 r = min(c, vec3(4.)) * smoothstep(.45, 1.1, l) * exp(-dot(d, d) * 2.2); gl_FragColor = vec4(r, min(max(l - 3.2, 0.), 14.)); }`, { t: V(null), sun: sunXY, aspect: G.aspect });
  const mSmear = mat(`uniform sampler2D t; uniform vec2 sun, px; uniform float len, wide; void main() { vec3 c = vec3(0.); float s = 0., w = 0., k = 1., n = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))); vec2 d = (sun - u) * len / 8.; for (int i = 0; i < 8; i++) { c += texture2D(t, u + d * (float(i) + n * .6)).rgb * k; w += k; k *= .93; } float q = 0.; for (int i = -5; i < 6; i++) { float g = exp(-abs(float(i)) * .42); s += texture2D(t, u + vec2(float(i) * wide * px.x, 0.)).a * g; q += g; } gl_FragColor = vec4(c / w, s / q); }`, { t: V(null), sun: sunXY, px: V(new THREE.Vector2()), len: V(0), wide: V(1) });
  const pass = (m, to) => { quad.material = m; renderer.setRenderTarget(to); renderer.render(stage, cam) }, z = new THREE.Vector2();
  apply = () => { G.ev.value = grade.ev; G.key.value = grade.key; G.white.value.set(1 + grade.warm, 1 - grade.tint, 1 - grade.warm * 1.25); G.con.value = grade.con; G.sat.value = grade.sat; G.vib.value = grade.vib; G.lift.value.set(...grade.lift); G.gain.value.set(...grade.gain); G.glow.value = grade.glow; G.vig.value = grade.vig; G.night.value = grade.night || 0; fresh = 2 }; apply();
  const size = () => { renderer.getDrawingBufferSize(z); z.multiplyScalar(scale).round() };
  look.setScale = k => { scale = k };                                          // draw the woods smaller or larger; the canvas itself never changes, so nothing blinks
  look.setSize = () => { size(); scene.setSize(z.x, z.y); G.px.value.set(1 / z.x, 1 / z.y); G.aspect.value = z.x / z.y; let w = z.x, h = z.y; for (let i = 0; i < LV; i++) { w = Math.max(1, w >> 1); h = Math.max(1, h >> 1); down[i].setSize(w, h); up[i]?.setSize(w, h) } for (const f of fl) f.setSize(Math.max(2, z.x >> 3), Math.max(2, z.y >> 3)) };
  look.impact = (x, y, k = 1) => { G.hit.value.set(x, y, k); struck = STRIKE };
  look.jump = () => { fresh = 2 };                                           // after a teleport, adjust at once
  // ---------- what moved since the last picture ----------
  const was = { on: false, P: new THREE.Matrix4(), V: new THREE.Matrix4(), q: new THREE.Quaternion(), at: new THREE.Vector3(), fov: 0 }, R3 = new THREE.Matrix4(), M4 = new THREE.Matrix4(), v3 = new THREE.Vector3(), trail = new Map(), turnOnly = m => { R3.copy(m); R3.elements[12] = R3.elements[13] = R3.elements[14] = 0; return R3 };
  look.blur = 1; look.ground = () => 0; look.movers = null; look.hold = null; let checked = 0;
  const motion = (c, dt) => {
    c.updateMatrixWorld(); const cut = !was.on || dt <= 0 || was.q.angleTo(c.quaternion) > .45 || was.at.distanceTo(c.position) > 2.5 || Math.abs(was.fov - c.fov) > 6; G.swing.value = 0;
    if (!cut && look.blur > 0) { M4.copy(was.P).multiply(turnOnly(was.V)); G.past.value.copy(M4).multiply(M4.copy(turnOnly(c.matrixWorldInverse)).invert()).multiply(M4.copy(c.projectionMatrix).invert()); const turn = was.q.angleTo(c.quaternion) / Math.max(.05, c.fov * Math.PI / 180); let k = 0; const list = look.movers || [];
      const near = []; for (const a of list) { const sp = a.m?.speed || 0; if (sp < 1.2 || a.gone) continue; const s = a.m.size || 1; v3.set(a.x, look.ground(a.x, a.z) + .95 * s, a.z); const d = v3.distanceTo(c.position); if (d > 220) continue; v3.project(c); if (v3.z > 1 || Math.abs(v3.x) > 1.4 || Math.abs(v3.y) > 1.6) continue; near.push([1.15 * s * c.projectionMatrix.elements[5] / d, v3.x, v3.y, a]) } near.sort((a, b) => b[0] - a[0]);
      for (let i = 0; i < 3; i++) { const q = near[i], m = G.mover.value[i], o = G.moved.value[i], b = q && trail.get(q[3]); if (!q || !b) { m.set(-9, -9, 1, 1); o.set(0, 0); continue } v3.set(b[0], b[1], b[2]).applyMatrix4(was.V).applyMatrix4(was.P); m.set(q[1] * .5 + .5, q[2] * .5 + .5, q[0] * .5 * c.projectionMatrix.elements[0] / c.projectionMatrix.elements[5], q[0] * .5); o.set((q[1] - v3.x) * .5, (q[2] - v3.y) * .5); k = Math.max(k, o.length()) }
      G.swing.value = turn > .0025 || k > .0025 ? look.blur * Math.min(.8, .006 / dt) : 0; }
    trail.clear(); for (const a of look.movers || []) trail.set(a, [a.x, look.ground(a.x, a.z) + .95 * (a.m?.size || 1), a.z]);
    was.on = true; was.P.copy(c.projectionMatrix); was.V.copy(c.matrixWorldInverse); was.q.copy(c.quaternion); was.at.copy(c.position); was.fov = c.fov;
    // what the hunter holds moves with the view, so it must stay sharp: its pixels are marked in the picture's alpha
    if ((checked -= dt) < 0) { checked = .6; const mark = (g, k) => g?.traverse(o => { if (o.isMesh) for (const m of [o.material].flat()) if (!m.transparent && m.blending !== THREE.CustomBlending) { m.blending = THREE.CustomBlending; m.blendSrc = THREE.OneFactor; m.blendDst = THREE.ZeroFactor; m.blendAlpha = k; m.blendSrcAlpha = k ? THREE.ConstantAlphaFactor : THREE.ZeroFactor; m.blendDstAlpha = THREE.ZeroFactor } }); mark(look.hold, 0); for (const a of look.movers || []) mark(a.body?.group, .8) }
  };
  look.render = (sc, c, dt = .016) => {
    motion(c, dt); G.tide.value = (G.tide.value + dt) % 628.3; if (look.heat) { G.heatA.value.copy(look.heat[0]); G.heatB.value.copy(look.heat[1]); G.warm.value.set(look.warm[0], look.warm[1], look.shimmer) }
    G.ev.value = grade.ev + (look.dim || 0); { const A = look.air; G.airA.value.set(A.nose.x, A.nose.y, A.up.x, A.up.y); G.airB.value.set(A.dn.x, A.dn.y, A.tail.x, A.tail.y); G.airC.value.set(A.end.x, A.end.y, A.k, A.t) }
    if (struck > 0) { struck -= dt; if (struck <= 0) { struck = 0; G.hit.value.z = 0 } else if (struck < STRIKE - .02) G.hit.value.z *= .55 } size(); if (z.x !== scene.width || z.y !== scene.height) look.setSize(); renderer.setRenderTarget(scene); renderer.render(sc, c); const sh = renderer.shadowMap.needsUpdate; renderer.shadowMap.needsUpdate = false;
    for (let i = 0; i < LV; i++) { const f = i ? down[i - 1] : scene; mDown.uniforms.t.value = f.texture; mDown.uniforms.px.value.set(1 / f.width, 1 / f.height); mDown.uniforms.first.value = i ? 0 : 1; pass(mDown, down[i]) }
    for (let i = LV - 2; i >= 0; i--) { const b = i === LV - 2 ? down[LV - 1] : up[i + 1]; mUp.uniforms.t.value = down[i].texture; mUp.uniforms.b.value = b.texture; mUp.uniforms.px.value.set(1 / b.width, 1 / b.height); pass(mUp, up[i]) }
    mEye.uniforms.t.value = down[LV - 1].texture; mEye.uniforms.old.value = eye[e].texture; mEye.uniforms.dt.value = dt; mEye.uniforms.first.value = fresh ? 1 : 0; e ^= 1; pass(mEye, eye[e]); fresh = Math.max(0, fresh - 1);
    { let ray = 0; if (look.sunAt) { const e = v3.copy(look.sunAt).transformDirection(c.matrixWorldInverse); if (e.z < -.05) { const P = c.projectionMatrix.elements, x = -e.x / e.z * P[0], y = -e.y / e.z * P[5], out = Math.max(Math.abs(x), Math.abs(y)); sunXY.value.set(x * .5 + .5, y * .5 + .5); ray = (look.misty || 0) * Math.max(0, Math.min(1, (3.2 - out) / 1.8)) } } G.rays.value = ray * .55; G.streak.value = .16; if (!ray) sunXY.value.set(9, 9);
      mBright.uniforms.t.value = down[2].texture; pass(mBright, fl[0]); const S = mSmear.uniforms; S.px.value.set(1 / fl[0].width, 1 / fl[0].height); S.t.value = fl[0].texture; S.len.value = ray ? .16 : 0; S.wide.value = 1; pass(mSmear, fl[1]); S.t.value = fl[1].texture; S.len.value = ray ? .75 : 0; S.wide.value = 6; pass(mSmear, fl[2]); G.flare.value = fl[2].texture }
    G.bloom.value = up[0].texture; G.eye.value = eye[e].texture; G.seed.value = (G.seed.value + 1.37) % 97; pass(mFilm, null); renderer.shadowMap.needsUpdate = sh;
  };
  return look;
}
