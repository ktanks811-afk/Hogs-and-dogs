// Real grass: every blade is its own little curved strip, bent by the wind and by whoever walked there.
//   const grass = createGrass({ map, U, patch, parent, quality })      made by woods-view.js
//   grass.lay(eye, zoom, view)      picks the patches in view       grass.tread(x, z, r, k)      presses the grass down       grass.update(dt, eye)
// Blades come in three sizes of patch: fine ones at your feet, simpler ones past that, single wide triangles out to where the ground picture takes over.
// A patch is one instance. Its four corners carry the height of the drawn ground and how thick the grass is there; everything else happens on the graphics chip.
import * as THREE from 'three';
import { EDGE, noise, rng } from './woods-map.js';
import { drawnGround } from './ground.js';

// ---------- what other plants share: gusts that roll across the woods, and the trodden ground ----------
const TN = 192, TM = 64;      // the trodden picture: points across, and metres before it repeats
export const WIND = /* glsl */`
uniform sampler2D uNoise, uTrail; uniform vec2 uRoll;
float trod(vec2 p) { return textureLod(uTrail, p / ${TM.toFixed(1)}, 0.).r; }
float front(vec2 o) { vec2 q = o - uRoll; float a = textureLod(uNoise, q * .0085, 0.).g, b = textureLod(uNoise, q * .036 + .37, 0.).r; return .12 + 1.25 * smoothstep(.36, .66, a * .68 + b * .32); }      // a gust is a patch of moving air some 20 metres across, with smaller ripples inside it
`;
export const windU = { uTrail: { value: null }, uRoll: { value: new THREE.Vector2() } };

export function createGrass({ map, U, patch, parent, quality }) {
  const phone = quality === 'phone', R = phone ? [5, 13, 34] : [8, 22, 50], ground = drawnGround(map);
  // ---------- blades of one patch: position = where in the patch (0 to 1) and how far up the blade; bl = side, three dice ----------
  const RINGS = [{ size: 1.5, n: phone ? 860 : 1500, seg: 3, w: .0036, cap: 110 }, { size: 3, n: phone ? 1000 : 1700, seg: 2, w: .0062, cap: 90 }, { size: 6, n: phone ? 1200 : 2000, seg: 1, w: .018, cap: 130 }];
  RINGS.push(...RINGS.map((r, k) => ({ ...r, ring: k, wild: true, n: Math.round(r.n * [.50, .42, .30][k]) }))); RINGS.forEach((r, k) => { r.ring ??= k });      // the second three are for thin wild grass, so nothing is spent on blades that would not grow
  const mesh = r => {
    const P = [], B = [], I = [], d = rng(r.n * 7 + r.seg), side = Math.ceil(Math.sqrt(r.n)), order = Array.from({ length: r.n }, (_, i) => i); for (let i = r.n - 1; i > 0; i--) { const j = Math.floor(d() * (i + 1)); [order[i], order[j]] = [order[j], order[i]] } for (const k of order) { const u = (k % side + d()) / side, v = (Math.floor(k / side) + d()) / Math.ceil(r.n / side), q = [d(), d(), d()], b = P.length / 3; for (let s = 0; s <= r.seg; s++) for (const e of s === r.seg ? [0] : [-1, 1]) { P.push(u, s / r.seg, v); B.push(e, ...q) } for (let s = 0; s < r.seg; s++) { const a = b + s * 2; if (s === r.seg - 1) I.push(a, a + 1, a + 2); else I.push(a, a + 1, a + 2, a + 2, a + 1, a + 3) } }
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(P.map((_, i) => i % 3 === 1 ? 1 : 0), 3)); g.setAttribute('bl', new THREE.Float32BufferAttribute(B, 4)); g.setIndex(I);
    r.at = ['iA', 'iB', 'iC'].map(k => { const a = new THREE.InstancedBufferAttribute(new Float32Array(r.cap * 4), 4).setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); return a }); g.instanceCount = 0; return g;
  };
  const uPx = { value: .001 }, uWide = { value: 1 };      // uWide: fewer blades are drawn a little wider
  RINGS.forEach(r => {
    const i = r.ring, lo = i ? R[i - 1] : 0, hi = R[i], mat = patch(new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), {
      key: 'blade' + i + !!r.wild, inst: true, thin: true, self: 'vI.w', soak: '.3', uniforms: { uPx, uWide }, head: 'varying vec4 vB;\n', ...(i === 2 ? {} : { rough: '.52', gloss: '.6', env: '.40' }),
      vhead: 'attribute vec4 bl, iC; varying vec4 vB; uniform vec3 uEye; uniform float uPx, uWide;\n',
      // iA = corner x, corner z, size, kind and seed      iB = thickness at the corners      iC = height at the corners
      vnormal: /* glsl */`
        float kind = floor(iA.w), seed = fract(iA.w), far = 0.; vec2 q = position.xz; if (seed > .5) q = q.yx; if (fract(seed * 4.) > .5) q.x = 1. - q.x; if (fract(seed * 8.) > .5) q.y = 1. - q.y;
        vec2 at = iA.xy + q * iA.z; vec4 cw = vec4((1. - q.x) * (1. - q.y), q.x * (1. - q.y), (1. - q.x) * q.y, q.x * q.y); float thick = dot(cw, iB), gy = dot(cw, iC), t = position.y;
        vec3 c1 = textureLod(uNoise, at * .23 + kind * .3, 0.).rgb, c2 = textureLod(uNoise, at * .037, 0.).rgb; float clump = smoothstep(.30, .72, c1.r), dist = distance(at, uEye.xz), D = dist * uZoom;
        float a0 = fract(bl.y * 7.7 + seed) * 6.2832, tan1 = step(.5, kind) * step(kind, 1.5), keep = step(bl.z, thick * mix(mix(.70, 1.25, clump), smoothstep(.38, .56, c1.r) * 1.7, tan1));
        float edgeLo = ${lo ? `smoothstep(${(lo * .62).toFixed(2)}, ${(lo * .80).toFixed(2)}, D - ${(lo * .32).toFixed(2)} * bl.w)` : '1.'}, edgeHi = 1. - smoothstep(${(hi * .62).toFixed(2)}, ${(hi * .80).toFixed(2)}, D - ${(hi * .32 * (i === 2 ? .6 : 1)).toFixed(2)} * bl.w);
        float tall = mix(.13 + .12 * clump + .09 * c2.g, .34 + .42 * clump, tan1) * (.55 + .75 * bl.w * bl.w + .2 * bl.y); if (kind > 1.5) tall *= .55; tall *= keep * edgeLo * edgeHi * smoothstep(.15, .5, dist);
        // the bend: each blade's own lean, the gust pushing it over, a quick shiver, and feet
        float g = front(at), blow = g * uWind; vec2 lean = vec2(cos(a0), sin(a0)) * (.30 + .72 * bl.z * mix(1., .45, tan1)); lean += uGale * blow * (.20 + .16 * bl.w) * mix(1., 1.35, tan1); float ph = uTime * (3.4 + 2.6 * bl.y) + a0 + dot(at, vec2(1.9, 1.3)); lean += (uGale * sin(ph) + vec2(-uGale.y, uGale.x) * cos(ph * .83)) * (.025 + .085 * blow) * (.6 + .4 * sin(uTime * 1.1 + at.x * .7));
        float down = trod(at) * step(.01, tall); vec2 away = vec2(0.); for (int k = 0; k < 6; k++) { vec2 d = at - uPush[k].xz; float r = uPush[k].w * .62, l = length(d); if (r > 0. && l < r && abs(gy - uPush[k].y) < 2.) { float f = 1. - l / r; f *= f; away += d / max(l, .03) * f * 1.5; down = max(down, f * .75); } }
        lean = lean * (1. - .5 * down) + away + vec2(cos(a0 * 1.3 + c1.g * 9.), sin(a0 * 1.3 + c1.g * 9.)) * down * .95; float m = length(lean); if (m > 1.15) { lean *= 1.15 / m; m = 1.15; }
        float up2 = t * (1. - .34 * m * m * t); vec2 dirB = lean * t * t * .78; vec3 along = normalize(vec3(lean * 1.56 * t + 1e-4, 1. - .68 * m * m * t).xzy); vec3 toEye = uEye - vec3(at.x, gy + tall * .5, at.y); toEye /= max(length(toEye), .01);
        vec3 wide = normalize(cross(along, normalize(vec3(cos(a0 + 1.1), .15, sin(a0 + 1.1)) + toEye * ${i ? '1.6' : '.75'})));      // blades turn a little toward you, so few are seen as a bare edge
        float width = max(${r.w.toFixed(4)} * uWide * (.7 + .6 * bl.y) * mix(1., .72, tan1), dist * uPx * .62) * ${r.seg === 1 ? '1.' : '(1. - .62 * t * t)'} * step(.004, tall);
        vec3 bPos = vec3(at.x + dirB.x * tall, gy - .012 + up2 * tall, at.y + dirB.y * tall) + wide * bl.x * width; vec3 bn = normalize(cross(wide, along)); if (bn.y < 0.) bn = -bn;
        vec3 objectNormal = normalize(mix(bn + wide * bl.x * .55, vec3(0., 1., 0.), ${['.42', '.60', '.82'][i]})); vShade = 1.; vI = vec4(a0, bl.y, kind, gy); vB = vec4(t, bl.x, bl.z, clump + g * .0); vBand = vec3(blow, down, D);`,
      vert: 'vec3 transformed = bPos;',
      color: /* glsl */`{ float t = vB.x, r = vI.y; vec3 root = vec3(.022, .040, .010), mid = mix(vec3(.050, .100, .016), vec3(.075, .118, .028), r), tip = mix(vec3(.120, .190, .034), vec3(.175, .205, .060), vB.z); float dry = step(.90, fract(r * 13.3)) + .5 * step(.86, vB.z) * smoothstep(.55, 1., t);
        if (vI.z > .5 && vI.z < 1.5) { root = vec3(.105, .062, .030); mid = mix(vec3(.30, .185, .085), vec3(.38, .27, .14), r); tip = mix(vec3(.50, .38, .23), vec3(.42, .26, .12), vB.z); dry = 0.; } else if (vI.z > 1.5) { root *= 1.3; mid = mix(mid, vec3(.20, .16, .075), .55 * r); tip = mix(tip, vec3(.30, .235, .115), .6); }
        vec3 c = t < .45 ? mix(root, mid, t / .45) : mix(mid, tip, (t - .45) / .55); c = mix(c, vec3(.34, .27, .135) * (.5 + .7 * t), clamp(dry, 0., 1.) * .8); c *= 1. - .20 * (1. - smoothstep(.0, .30, abs(vB.y))) * step(vBand.z, 9.);      // the crease down the middle
        diffuseColor.rgb = c * (.86 + .3 * vB.w) * (1. + .35 * vBand.x * .3); }`,
      occlude: 'mix(.34, 1., vB.x * vB.x * .4 + vB.x * .6)',
    });
    r.g = mesh(r); r.mesh = new THREE.Mesh(r.g, mat); r.mesh.frustumCulled = false; r.mesh.receiveShadow = true; r.mesh.matrixAutoUpdate = false; r.mesh.visible = false; r.mesh.renderOrder = 1; parent.add(r.mesh); r.cells = new Map();
  });

  // ---------- where grass grows, and how thick: 0 green food plot, 1 tan broomsedge and wiregrass, 2 short grass along the road and in camp ----------
  const kindAt = (x, z) => map.edgeOf(x, z) > -.6 ? 0 : map.roadD(x, z) < 3.2 || map.campD(x, z) < 6 ? 2 : 1;
  function thickness(x, z, kind) {
    if (Math.abs(x) > EDGE - 6 || Math.abs(z) > EDGE - 6 || map.creekD(x, z) < 3.4) return 0; const e = map.edgeOf(x, z), rd = map.roadD(x, z), td = map.trailD(x, z), S = (a, b, v) => { v = Math.max(0, Math.min(1, (v - a) / (b - a))); return v * v * (3 - 2 * v) };
    { const [a, b] = map.camp.at(4.1, 1.9); if (Math.hypot(x - a, z - b) < 2.6) return 0 }      // the store cabinet stands here
    if (kind === 0) return S(-.6, .8, e) * (.35 + .65 * S(-.75, -.25, noise(x * .3, z * .3, 71)));
    if (kind === 2) { const yard = map.campD(x, z); if (yard < 6) return .55 * S(-2, 3, yard) * S(-.1, .45, noise(x * .22, z * .22, 78)) * S(1.2, 2, rd); return Math.max(rd < .8 ? .42 * S(.75, .2, rd) : 0, .5 * S(1.7, 2.6, rd)) * S(-.45, .3, noise(x * .16, z * .16, 77)) }
    const own = map.grassAt?.(x, z); if (own !== undefined) return own; const zone = map.zoneAt(x, z), n = noise(x * .11, z * .11, 79); let k = zone === 'bedding' ? S(-.55, .1, n) : zone === 'pines' ? .55 * S(-.15, .4, n) : .30 * S(.2, .6, n); if (e > -6) k = Math.max(k, .8 * S(-6, -2, e) * S(-.5, .2, n)); if (rd < 6) k = Math.max(k, .42 * S(6, 3.5, rd) * S(-.1, .5, n)); return k * S(.25, 1.1, td);
  }
  const cell = (r, i, j) => {
    const key = (i + 4096) * 8192 + j + 4096, have = r.cells.get(key); if (have !== undefined) return have; const s = r.size, x = i * s, z = j * s, kind = kindAt(x + s / 2, z + s / 2), C = [[x, z], [x + s, z], [x, z + s], [x + s, z + s]], th = C.map(c => thickness(c[0], c[1], kind)); let c = null;
    if (Math.max(...th) > .015) { const h = C.map(c => ground(c[0], c[1])), d = rng((Math.imul(i, 92837111) ^ Math.imul(j, 689287499)) >>> 0); c = { wild: kind > 0, x: x + s / 2, z: z + s / 2, y: (Math.min(...h) + Math.max(...h)) / 2, r: s * .72 + (Math.max(...h) - Math.min(...h)) / 2 + .5, a: [x, z, s, kind + d() * .998], b: th, c: h } }
    if (r.cells.size > 1400) r.cells.delete(r.cells.keys().next().value); r.cells.set(key, c); return c;
  };
  const near = []; let last = -1;
  function lay(eye, zoom, view, all) {
    if (last === view.n && !lay.short) return; last = view.n; lay.short = false; let left = all ? 1e9 : 90;
    RINGS.forEach(r => {
      const s = r.size, w = r.ring, hi = R[w] / zoom * (w === 2 ? 1 : 1.13), lo = (w ? R[w - 1] : 0) / zoom * .60, n = Math.ceil(hi / s), ci = Math.floor(eye.x / s), cj = Math.floor(eye.z / s); near.length = 0;
      for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) { const x = (ci + i + .5) * s, z = (cj + j + .5) * s, dx = Math.abs(x - eye.x), dz = Math.abs(z - eye.z), d = Math.hypot(Math.max(0, dx - s / 2), Math.max(0, dz - s / 2)); if (d > hi || Math.hypot(dx + s / 2, dz + s / 2) < lo) continue; near.push([d, ci + i, cj + j]) }
      near.sort((a, b) => a[0] - b[0]); let c = 0; for (const [, i, j] of near) { const key = (i + 4096) * 8192 + j + 4096; if (!r.cells.has(key) && left-- <= 0) { lay.short = true; continue } const q = cell(r, i, j); if (!q || q.wild !== !!r.wild || c >= r.cap || !view.ball(q.x, q.y, q.z, q.r)) continue; r.at[0].array.set(q.a, c * 4); r.at[1].array.set(q.b, c * 4); r.at[2].array.set(q.c, c * 4); c++ }
      for (const a of r.at) { a.clearUpdateRanges(); a.addUpdateRange(0, c * 4); a.needsUpdate = true } r.g.instanceCount = c; r.mesh.visible = c > 0;
    });
  }

  // ---------- trodden ground: pressed flat by feet and hooves, and slowly standing up again ----------
  const td = new Uint8Array(TN * TN), life = new Float32Array(TN * TN), tex = new THREE.DataTexture(td, TN, TN, THREE.RedFormat, THREE.UnsignedByteType); tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.magFilter = tex.minFilter = THREE.LinearFilter; tex.needsUpdate = true; windU.uTrail.value = tex; let wait = 0, live = false;
  const mod = v => ((v % TN) + TN) % TN;
  function tread(x, z, r = .3, k = 1) { const s = TN / TM, cx = x * s - .5, cz = z * s - .5, q = Math.max(1.2, r * s); for (let j = Math.floor(cz - q); j <= cz + q + 1; j++) for (let i = Math.floor(cx - q); i <= cx + q + 1; i++) { const f = k * Math.max(0, 1 - Math.hypot(i - cx, j - cz) / q), n = mod(j) * TN + mod(i); if (f > life[n]) { life[n] = Math.min(1, f * 1.3); live = true } } }
  function update(dt) {
    windU.uRoll.value.addScaledVector(U.uGale.value, dt * (2.6 + 3.4 * U.uWind.value)); if ((wait -= dt) > 0 || !live) return; const gone = Math.max(0, .2 - wait) + .0; wait = .2; live = false; const fall = Math.exp(-gone / 24), out = gone * .010;      // about a minute to stand again
    for (let n = 0; n < life.length; n++) { let v = life[n]; if (v > 0) { v = v * fall - out; if (v < .01) v = 0; else live = true; life[n] = v; td[n] = v * 255 } else td[n] = 0 } tex.needsUpdate = true;
  }
  const wipe = () => { life.fill(0); td.fill(0); tex.needsUpdate = true };
  let lush = 1; const setLush = k => { lush = k; uWide.value = 1 + (1 - k) * .9; for (const r of RINGS) r.g.setDrawRange(0, Math.floor(r.g.index.count / (r.seg * 6 - 3) * k) * (r.seg * 6 - 3)) };      // the share of blades drawn, 0 to 1
  return { get lush() { return lush }, set lush(k) { if (k !== lush) setLush(k) }, lay, tread, update, wipe, rings: RINGS, uPx, R };
}
