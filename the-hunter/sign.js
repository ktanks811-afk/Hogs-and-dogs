// Deer sign: the tracks every deer leaves, the beds they lie in, droppings, and who made which rub and scrape. All of it comes from what the deer really did.
//   const sign = createSign({ woods, map, herd, ground })
//   sign.fresh()            after a season starts: lays down what happened before you came, along the routes each deer uses
//   sign.update(dt, me)     each frame: records steps, and draws the sign within SEE metres of you
//   sign.look(x, z, down)   the sign at your feet, nearest first: { kind: 'track' | 'bed' | 'rub' | 'scrape', deer, at, ... } or null. down: is the hunter looking at the ground
//   sign.read(s)            what it tells a hunter: { title, lines: [..], deer }
//   sign.follow = deer      its tracks show with a faint glow, so a trail can be kept
// What it says follows field guides: a mature buck's track is about 3 inches or more and spreads at the toes, front feet sink deeper, running opens the hoof and prints the dewclaws;
// small bucks almost never rub big trees; fresh rubs look wet and bright; edges of a track crumble and leaves fall in it as it ages.
import * as THREE from 'three';
import { creekX, hash } from './woods-map.js';

const SEE = 17, MAX = 520, KEEP = 1100, clamp = (x, a, b) => Math.min(b, Math.max(a, x)), D = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const VERT = 'attribute vec4 mA, mB; attribute vec3 mC; varying vec2 u; varying vec3 vW, vN, vC; varying float vT, vS; void main() { u = uv; vN = mB.xyz; vT = floor(mB.w); vS = fract(mB.w); vC = mC; vec3 f = vec3(cos(mC.x), 0., -sin(mC.x)); f = normalize(f - vN * dot(f, vN)); vec3 b = cross(f, vN); vec2 q = vT > 1.5 && vT < 2.5 ? vec2(1., .66) : vec2(1.); vec2 p = position.xy * mA.w * q; vW = mA.xyz + f * p.x + b * p.y + vN * .012; gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.); }';
const FRAG = `varying vec2 u; varying vec3 vN, vC; varying float vT, vS; uniform sampler2D uNoise; uniform float uPulse;
  float toe(vec2 p, float s, float open) { p.y -= s * (.17 + open * (.10 + .20 * p.x)); p.x += .02; float w = .150 * sqrt(max(0., 1. - pow(abs(p.x + .06) / .62, 2.2))) * (1. - .62 * smoothstep(-.1, .62, p.x)); return w - abs(p.y + s * .035 * p.x); }      // half a hoof: round at the heel, pointed ahead
  void main() { vec2 p = (u - .5) * 2.; vec3 n = texture2D(uNoise, u * .5 + vS * 7.).rgb; vec3 c; float al;
    if (vT < 1.5) { float open = vT < .5 ? .10 + .25 * vS : .85, e = (n.g - .5) * .09, d = max(toe(p, 1., open), toe(p, -1., open)) + e; if (vT > .5) for (float s = -1.; s < 2.; s += 2.) d = max(d, .085 - length((p - vec2(-.80, s * .27)) * vec2(.8, 1.)) + e); float cut = smoothstep(-.012, .035, d), rim = smoothstep(-.12, -.01, d) * (1. - cut), scuff = smoothstep(1., .25, length(p * vec2(.95, 1.15)) + (n.b - .5) * .9); c = mix(vec3(.060, .037, .022), vec3(.012, .008, .005), cut); c = mix(c, vec3(.27, .175, .11), rim * .55) * (.7 + .6 * n.r); al = max(max(cut * .96, rim * .6), scuff * .42); }      // each half presses in, pushes up a rim, and scuffs the leaves around it
    else if (vT < 2.5) { float r = length(p) + (n.g - .5) * .45; al = smoothstep(.98, .55, r) * .62; c = mix(vec3(.080, .050, .030), vec3(.17, .105, .060), smoothstep(.45, .9, r)) * (.6 + .8 * n.b); }      // leaves pressed flat and dark
    else { al = 0.; c = vec3(.022, .015, .009); for (int i = 0; i < 14; i++) { float k = float(i) + vS * 40.; vec2 o = vec2(fract(sin(k * 12.98) * 437.5), fract(sin(k * 78.2) * 437.5)) * 1.2 - .6; o *= length(o) * 1.3; vec2 q = p - o; float a = k * 2.4; q = mat2(cos(a), sin(a), -sin(a), cos(a)) * q; float d = length(q * vec2(7.5, 11.)); al = max(al, smoothstep(1., .75, d)); c += vec3(.045, .036, .026) * smoothstep(.55, .1, length(q * vec2(7.5, 11.) - vec2(-.25, .3))); } }
    al *= vC.y; if (al < .015) discard; float sun = bakedShade(vW, vW.y - .3).r, sky = mix(.45, 1.1, bakedShade(vW, vW.y - .3).g); vec3 light = uSunCol * sun * max(dot(vN, uSun), 0.) * .31 + uHaze * sky; c *= light;
    if (vC.z > .01) { float g = vC.z * (.78 + .22 * uPulse) * smoothstep(.25, .75, al); c = mix(c, vec3(1., .42, .08) * (.12 + dot(light, vec3(.33))) * 1.5, g); al = min(1., al * (1. + g)); }
    gl_FragColor = vec4(hazeOver(c, vW) * al, al);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

export const ago = s => s < 90 ? 'a minute ago' : s < 3300 ? `${Math.max(2, Math.round(s / 60))} minutes ago` : s < 5400 ? 'about an hour ago' : s < 36000 ? `${Math.round(s / 3600)} hours ago` : s < 130000 ? 'last night' : `${Math.round(s / 86400)} days ago`;
const WAYS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'], way = yaw => WAYS[Math.round(((Math.atan2(Math.cos(yaw), Math.sin(yaw)) + 6.2832) % 6.2832) / .7854) % 8];

export function createSign({ woods, map, herd, ground, random = Math.random }) {
  const S = { follow: null, beds: [], trails: new Map(), marks: [] }, U = { ...woods.uniforms, uPulse: { value: 0 } }; let t = 0, due = 0, at = null, wasFollow = null; const R = (a, b) => a + (b - a) * random();
  const g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1), attr = (k, n) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(MAX * n), n).setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); return a }; g.index = q.index; g.setAttribute('position', q.attributes.position); g.setAttribute('uv', q.attributes.uv); const A = attr('mA', 4), B = attr('mB', 4), C = attr('mC', 3); g.instanceCount = 0;
  const mesh = S.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -10, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: U, vertexShader: VERT, fragmentShader: woods.FRAG_COMMON + FRAG })); mesh.frustumCulled = false; mesh.renderOrder = 5; mesh.visible = false; woods.group.add(mesh);
  const heavy = a => a.facts?.weightLb || 110, inches = a => clamp(1.55 + heavy(a) / 148, 1.5, 3.4), big = a => a.buck && heavy(a) > 175;
  // how well the ground takes a print: bare clay on the road, trails and creek banks, soft dirt in the plots, only bruised leaves in the woods
  const soft = (x, z) => map.roadD(x, z) < 2 || map.trailD(x, z) < .8 || map.creekD(x, z) < 8 ? 1 : map.edgeOf(x, z) > 0 ? .85 : .74;
  const step = (a, x, z, yaw, when, run) => { if (a.wild === 'coyote') return; let L = S.trails.get(a); if (!L) S.trails.set(a, L = []); if (map.waterAt(x, z) !== null) return; L.push({ x, z, yaw, t: when, run, deer: a }); if (L.length > KEEP) L.splice(0, 100) };

  // ---------- what happened before you came ----------
  S.fresh = () => {
    t = 0; S.trails.clear(); S.beds = []; S.follow = null; S.marks = []; due = 0; const grown = herd.deer.filter(a => a.fawn !== 'new'), bucks = grown.filter(a => a.buck).sort((a, b) => b.strength - a.strength);
    for (const a of grown) {      // three legs of its night and morning, ending where it stands now
      const h = a.home || { x: a.x, z: a.z, r: 45 }, stops = [], n = a.buck ? 4 : 2, near = L => { const q = L.filter(s => Math.hypot(s.x - h.x, s.z - h.z) < h.r * 1.2); return q.length ? q[Math.floor(random() * q.length)] : null }; for (let i = 0; i < n; i++) { const s = a.buck && i % 2 === 0 ? near(random() < .5 ? map.scrapes : map.rubs) : null, p = s ? [s.x + R(-1, 1), s.z + 1.2] : herd.spot(h.x, h.z, Math.max(25, h.r * .8)); stops.push(p) } stops.push([a.x, a.z]);
      let when = -R(240, 1500) - stops.length * R(1200, 3600), p = stops[0], L = []; for (let i = 1; i < stops.length; i++) { const path = herd.route({ x: p[0], z: p[1] }, stops[i], true); let from = p; for (const to of path) { const l = Math.hypot(to[0] - from[0], to[1] - from[1]), m = Math.max(1, Math.round(l / 1.15)), yaw = Math.atan2(-(to[1] - from[1]), to[0] - from[0]), w = R(0, 9); for (let k = 0; k < m; k++) { const u = k / m, off = Math.sin(u * l * .11 + w) * Math.min(1.4, l * .04) * Math.sin(u * 3.14); L.push([from[0] + (to[0] - from[0]) * u + Math.sin(yaw) * off, from[1] + (to[1] - from[1]) * u + Math.cos(yaw) * off, yaw]) } from = to } if (i < stops.length - 1) L.push(null); p = stops[i] }
      const walk = L.filter(Boolean).length; let left = walk * 1.0; const end = -R(30, 160), rests = stops.length - 2; let rest = rests; for (const s of L) { if (!s) { rest--; if (random() < .4) S.beds.push({ x: p[0] + R(-2, 2), z: p[1] + R(-2, 2), yaw: R(0, 6), t: end - left - rest * 2400, deer: a }); continue } left -= 1; const T = map.near(s[0], s[1], .5)[0]; if (!T) step(a, s[0], s[1], s[2], Math.max(when - 9999, end - left - rest * 2400), false) }
    }
    for (const [x, z] of map.sign?.bed || []) for (let i = 0; i < 3; i++) { const a = grown[Math.floor(random() * grown.length)]; if (a) S.beds.push({ x: x + R(-5, 5), z: z + R(-5, 5), yaw: R(0, 6), t: -R(9000, 40000), deer: a }) }
    // who works which rub and scrape: the ones whose ground it is on. Big trees belong to big bucks.
    const owner = (s, r) => { const L = bucks.filter(b => Math.hypot(b.home.x - s.x, b.home.z - s.z) < b.home.r * 1.2 && b.years >= 2 - (r < .04 ? 1 : 0)); if (!L.length) return bucks[Math.floor(random() * Math.min(3, bucks.length))] || null; const w = L.map(b => (r > .05 ? b.strength ** 2 : b.strength) / (1 + Math.hypot(b.home.x - s.x, b.home.z - s.z) / 60)); let u = random() * w.reduce((p, q) => p + q, 0); return L[w.findIndex(v => (u -= v) < 0)] || L[0] };
    if (bucks.length) for (const [kind, list] of [['rub', map.rubs], ['scrape', map.scrapes]]) for (const s of list) { const o = owner(s, kind === 'rub' ? s.r : .06); if (o) S.marks.push({ kind, x: s.x, z: s.z, r: s.r, deer: o, t: -(random() < .45 ? R(1500, 30000) : R(60000, 420000)), id: kind + s.x.toFixed(1) }) }
  };

  // ---------- as it happens ----------
  function record() {
    for (const a of herd.deer) {
      if (a.fawn === 'new') continue; const L = a.lastStep; if (!L || D(L, a) > 14) { a.lastStep = { x: a.x, z: a.z }; continue } const run = a.m.speed > 2.6; if (D(L, a) > (run ? 2.3 : 1.15)) { step(a, a.x, a.z, Math.atan2(-(a.z - L.z), a.x - L.x), t, run); a.lastStep = { x: a.x, z: a.z } }
      if (a.m.isDown && !a.bedded) { a.bedded = { x: a.x, z: a.z, yaw: a.yaw, t, deer: a }; S.beds.push(a.bedded); if (S.beds.length > 90) S.beds.shift() } else if (a.m.isDown && a.bedded) a.bedded.t = t; else a.bedded = null;
      const sg = a.b.rubbing || (a.doing === 'Freshening his scrape' && a.last.sign); if (sg) { const m = S.marks.find(m => Math.hypot(m.x - sg.x, m.z - sg.z) < .3); if (m) { m.t = t; m.deer = a } }
    }
  }
  function show(me) {
    let n = 0; const put = (x, z, size, yaw, type, alpha, glow, seed) => { if (n >= MAX) return; const e = .15, y = ground(x, z), nx = ground(x - e, z) - ground(x + e, z), nz = ground(x, z - e) - ground(x, z + e), l = Math.hypot(nx, 2 * e, nz); A.array.set([x, y, z, size], n * 4); B.array.set([nx / l, 2 * e / l, nz / l, type + clamp(seed, .01, .98)], n * 4); C.array.set([yaw, alpha, glow], n * 3); n++ };
    const fade = d => clamp((SEE - d) / 4, 0, 1), old = s => clamp(1 - (t - s) / 16000, .35, 1), list = []; for (const [a, L] of S.trails) { const hot = a === S.follow; for (let i = L.length - 1; i >= 0; i--) { const s = L[i], d = Math.hypot(s.x - me.x, s.z - me.z); if (d < SEE) list.push([d - (hot ? 40 : 0), s, hot, i]) } } list.sort((p, q) => p[0] - q[0]);
    for (const b of S.beds) { const d = Math.hypot(b.x - me.x, b.z - me.z); if (d < SEE && !(b.deer.bedded === b)) put(b.x, b.z, 1.25 * (b.deer.m?.size || 1), b.yaw, 2, fade(d) * .9, b.deer === S.follow ? .35 : 0, hash(Math.round(b.x * 9), 1)) }
    for (const [d0, s, hot, i] of list) { const d = hot ? d0 + 40 : d0, a = s.deer, w = .062 * (a.m?.size || 1), c = Math.cos(s.yaw), v = -Math.sin(s.yaw), size = inches(a) * .0254 * 3.1 * (hot ? 1.2 : 1), k = fade(d) * old(s.t) * soft(s.x, s.z); if (k < .05) continue; const u = hash(Math.round(s.x * 50), Math.round(s.z * 50), 7);
      if (s.run) for (const [f, l] of [[-.28, 1], [-.12, -1], [.22, 1], [.40, -1]]) put(s.x + c * f - v * w * l * 1.1, s.z + v * f + c * w * l * 1.1, size * 1.15, s.yaw + l * .12, 1, k, hot ? .9 : 0, u);
      else for (const [f, l] of [[0, 1], [.56, -1]]) put(s.x + c * f - v * w * l, s.z + v * f + c * w * l, size, s.yaw - l * .06 + (u - .5) * .16, 0, k, hot ? .9 : 0, u);
      if (u > .985 && !s.run) put(s.x - v * .2, s.z + c * .2, .16, u * 400, 3, fade(d), 0, u * 13 % 1) }
    A.needsUpdate = B.needsUpdate = C.needsUpdate = true; g.instanceCount = n; mesh.visible = n > 0; S.shown = n;
  }
  S.update = (dt, me) => { t += dt; S.time = t; U.uPulse.value = Math.sin(t * 3); record(); if ((due -= dt) < 0 || !at || Math.hypot(at[0] - me.x, at[1] - me.z) > 1.4 || wasFollow !== S.follow) { due = .7; at = [me.x, me.z]; wasFollow = S.follow; show(me) } };

  // ---------- reading it ----------
  S.look = (x, z, down) => {
    let best = null, k = 1e9; const near = (o, d, r, bonus, kind) => { if (d < r && d - bonus < k) { k = d - bonus; best = { kind, deer: o.deer, at: o, id: o.id || kind + o.x.toFixed(1) + o.z.toFixed(1) } } }; for (const m of S.marks) near(m, Math.hypot(m.x - x, m.z - z), m.kind === 'rub' ? 1.9 : 2.0, 3, m.kind); if (!down) return best;
    for (const b of S.beds) if (b.deer.bedded !== b) near(b, Math.hypot(b.x - x, b.z - z), 1.3, 1, 'bed'); if (best) return best; for (const [, L] of S.trails) for (let i = L.length - 1; i >= 0; i--) { const s = L[i]; if (Math.abs(s.x - x) < 1.3 && Math.abs(s.z - z) < 1.3) near(s, Math.hypot(s.x - x, s.z - z), 1.3, clamp((s.t - t) / 20000, -.8, 0), 'track') } return best;
  };
  // the freshest print of the deer being followed that is near enough to see
  S.head = (x, z) => { let b = null; for (const s of S.trails.get(S.follow) || []) if (Math.hypot(s.x - x, s.z - z) < 7 && (!b || s.t > b.t)) b = s; return b && t - b.t };
  S.read = s => {
    const a = s.deer, w = heavy(a), age = t - s.at.t, lines = [], who = a.noun ? (w > 230 ? 'Big hog' : w > 95 ? 'Grown hog' : 'Young hog') : a.fawn ? 'Fawn' : big(a) ? 'Big buck' : a.buck && w > 145 ? 'Buck' : w > 118 ? 'Grown doe or young buck' : 'Young deer', q = Math.round(inches(a) * 4) / 4, frac = { .25: '¼', .5: '½', .75: '¾' }, long = Math.floor(q) + (frac[q % 1] || '');
    if (s.kind === 'track') { lines.push(`${long}-inch track${big(a) ? ', toes spread wide' : ''}, about ${Math.round(w / 10) * 10} lb`, `${s.at.run ? 'Running' : 'Walking'} ${way(s.at.yaw)}, ${ago(age)}`, age < 900 ? 'Sharp edges. This one is close.' : age < 5000 ? 'Edges still crisp' : 'Edges crumbled, leaves blown in'); return { title: who, lines, deer: a, follow: true } }
    if (s.kind === 'bed') { lines.push(`${Math.round(38 + w / 14)} inches long, ${age < 1200 ? 'still warm' : age < 9000 ? 'leaves pressed flat' : 'leaves starting to lift'}`, `Left ${ago(age)}`); return { title: `Bed: ${who.toLowerCase()}`, lines, deer: a, follow: (S.trails.get(a)?.length || 0) > 0 } }
    if (s.kind === 'rub') { const inch = Math.max(1, Math.round(s.at.r * 2 / .0254)); lines.push(`${inch}-inch tree, rubbed ${big(a) ? 'waist' : 'knee'} high`, age < 40000 ? `Bark still wet. Made ${ago(age)}` : `Dried out. Made ${ago(age)}`); return { title: `Rub: ${big(a) ? 'big buck' : 'young buck'}`, lines, deer: a, follow: age < 12000 } }
    lines.push(age < 40000 ? `Pawed ${ago(age)}, smells strong` : `Last pawed ${ago(age)}`, 'Limb above it is chewed and licked'); return { title: `Scrape: ${big(a) ? 'big buck' : 'buck'}`, lines, deer: a, follow: age < 12000 };
  };
  return S;
}
