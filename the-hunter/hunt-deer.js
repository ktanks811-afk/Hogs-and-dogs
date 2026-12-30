// The living herd in the hunt: loads the deer, rolls for rare ones, draws them, tells what a bullet hit inside them, and what happens then.
//   const D = await createDeer({ scene, cam, woods, map, phone, sound, onProgress })     D.setSeason('prerut')
//   each frame: D.update(dt, person), after the camera has moved D.dress()                person = { x, z, speed, high }
//   gun.targets = D.cast;  D.hit(hit, from);  D.heard(at, loud)                          D.fallen = deer that are down    D.onfall = a => {}
//   hit.path lists every bone and organ the bullet went through, nearest first; hit.stop is where it stopped (or null)
// Behavior is deer-society.js. Hits test the deer's own hide, then the bones and organs of deer-anatomy.js along the line of the shot. deer-ragdoll.js drops it.
import * as THREE from 'three';
import { DeerPen } from './deer-body.js'; import { DeerMotion } from './deer-motion.js'; import { DeerSociety, brainFor } from './deer-society.js'; import { drawnGround } from './ground.js'; import { rate } from './herd.js'; import { anatomy, coatHit, through } from './deer-anatomy.js'; import { Ragdoll } from './deer-ragdoll.js'; import { createFur } from './front-fur.js';

const MODELS = ['doe-old', 'doe-adult', 'doe-young', 'buck-mature', 'buck-wide', 'buck-tall', 'buck-eight', 'buck-yearling', 'buck-spike'], clamp = (x, a, b) => Math.min(b, Math.max(a, x)), smooth = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x) };
// chance per hunt that a big deer is a record one. Kimari wants them hard to find; the numbers are starting points
const RARE = { 'buck-mature': [['buck-legend', .015], ['buck-record', .03]], 'doe-record': [['doe-record', .03]] };
export const HUNTING = { fall: 'Fall', prerut: 'Before the rut', rut: 'Rut' };

// how much punch each part takes out of a bullet. A rifle brings D.power: about 1.25 for the .30-30 up to 2.3 for the .300
const TOLL = { rib: .05, bone: .35, shoulder: .55, hip: .60, thigh: .75, leg: .45, organ: .05 };
// what kills, worst first: [part, metres it covers before going down (0 = where it stands), what the hunter reads]
const DEADLY = [['brain', [0, 0], 'Brain shot'], ['spine', [0, 0], 'Spine shot'], ['neck', [0, 0], 'Neck shot'], ['heart', [18, 55], 'Heart shot'], ['lungs', [25, 85], 'Lung shot'], ['skull', [0, 0], 'Skull shot'], ['liver', [60, 120], 'Liver shot'], ['windpipe', [40, 90], 'Throat shot'], ['hip', [6, 30], 'Hip shot'], ['stomach', [110, 170], 'Gut shot'], ['guts', [110, 170], 'Gut shot'], ['thigh', [70, 140], 'Broken back leg']];

export async function createDeer({ scene, cam, woods, map, phone, sound, random = Math.random, onProgress = () => {}, wild = null }) {      // wild: hogs and coyotes for the other places, from wild-hunt.js
  const ground = drawnGround(map), pen = wild ? wild.pen() : new DeerPen('./deer/', '.json'); await pen.load(wild ? wild.models(map) : MODELS, onProgress);

  // ---------- light on the deer, and their shadows ----------
  let shadeAt = () => [1, 1], shadeFor = null; const readShade = () => { shadeFor = woods.time; const n = woods.shade.width, d = woods.shade.getContext('2d').getImageData(0, 0, n, n).data; shadeAt = (x, z) => { const i = (clamp(Math.floor((z + map.edge) / (map.edge * 2) * n), 0, n - 1) * n + clamp(Math.floor((x + map.edge) / (map.edge * 2) * n), 0, n - 1)) * 4; return [d[i] / 255, d[i + 1] / 255] } };
  const MAXD = 24, soft = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 2, 32, 32, 31); for (const [t, a] of [[0, 1], [.35, .82], [.7, .28], [1, 0]]) g.addColorStop(t, `rgba(255,255,255,${a})`); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c) })();
  const blobs = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8, uniforms: { t: { value: soft } }, vertexShader: 'attribute float dark; varying vec2 u; varying float k; void main() { u = uv; k = dark; gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(position, 1.); }', fragmentShader: 'uniform sampler2D t; varying vec2 u; varying float k; void main() { gl_FragColor = vec4(0., 0., 0., texture2D(t, u).a * k); }' }), MAXD * 2), dark = new THREE.InstancedBufferAttribute(new Float32Array(MAXD * 2), 1); blobs.geometry.setAttribute('dark', dark); blobs.frustumCulled = false; blobs.renderOrder = 6; scene.add(blobs);
  const M4 = new THREE.Matrix4(), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), P = new THREE.Vector3(), Q = new THREE.Vector3();
  function blob(i, x, z, yaw, len, wide, k) { const e = .5, c = Math.cos(yaw), s = -Math.sin(yaw), y = ground(x, z); X.set(c * len, (ground(x + c * e, z + s * e) - ground(x - c * e, z - s * e)) / (2 * e) * len, s * len); Z.set(-s * wide, (ground(x - s * e, z + c * e) - ground(x + s * e, z - c * e)) / (2 * e) * wide, c * wide); Y.crossVectors(Z, X).normalize(); M4.makeBasis(X, Y, Z).setPosition(x, y + .025, z); blobs.setMatrixAt(i, M4); dark.array[i] = k }
  const sunNow = () => { const v = P.copy(woods.sun.position).sub(woods.sun.target.position).normalize(); return [v.x, v.y, v.z] };

  // ---------- who is out there today ----------
  const coats = (await (await fetch('./deer/herd.json')).json()).coats, plain = new THREE.TextureLoader(), today = {}, roll = spec => {
    if (spec.wild) return wild.roll(spec, random);
    let model = spec.model === 'doe-record' ? 'doe-old' : spec.model; const big = today[spec.model]; if (big) { model = big; today[spec.model] = null }
    let coat = 'natural', c = random(); for (const k of ['albino', 'white', 'piebald']) { if (c < 1 / coats[k].oneIn) { coat = k; break } c -= 1 / coats[k].oneIn } if (D.force) { coat = D.force.coat && spec.key === 'mature' ? D.force.coat : coat }
    const look = { ...spec.look }, grown = spec.sex === 'buck' && look.fawn === undefined && (look.grow ?? 1) >= 1, doe = spec.sex === 'doe' && look.fawn === undefined, up = random() < .35; let rackUp = 1, fatUp = 1;      // every buck carries a bigger rack and every doe more weight; about one in three is bigger again
    if (grown) { rackUp = up ? 1.3 : 1.15; look.grow = rackUp } else if (doe && (look.belly || 0) < (up ? .5 : .3)) { look.belly = up ? .5 : .3; fatUp = up ? 1.15 : 1.08 }
    return { ...spec, model, coat, look, rackUp, fatUp };
  };
  const wear = (b, coat) => { if (coat === 'natural') return; for (const g of [b.near, b.far]) for (const m of g.children) { if (m.material.name === 'Coat') plain.load(`./deer/coat/${b.id}-${coat}.jpg`, t => { t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; m.material.map = t; m.material.needsUpdate = true }); if (coat === 'albino' && /eye/i.test(m.material.name)) plain.load('./deer/eye-albino.png', t => { t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; m.material.map = t; m.material.needsUpdate = true }) } };
  const herd = new (wild?.Society || DeerSociety)({ map, groundAt: ground, random, onevent: (k, a, gain) => { if (k === 'clash') a.voice?.say('clash', { gain }) },
    make: s => { const b = pen.make(s.model, s.look); scene.add(b.group); b.motion = new DeerMotion(b.group, b.bone, b.rest, ground, Math.random, b.motionOptions); b.brain = brainFor(b.motion, { sex: s.sex }); if (s.wild) wild.dress(b, s); wear(b, s.coat); return b } });
  const add = herd.add.bind(herd); herd.add = spec => { const s = roll(spec), a = add(s), i = a.body.info, k = (a.m.size / i.size) ** 3, v = .95 + random() * .1; a.voice = sound?.voice(a.m, a.b, { size: a.m.size, sex: a.sex, years: a.years }); a.coat = s.coat; if (s.wild) return wild.finish(a);
    a.facts = { id: i.id, sex: a.sex, name: a.fawn ? 'Fawn' : i.name, age: a.fawn ? 'Under 1 year' : i.age, coat: s.coat, coatName: coats[s.coat].name, weightLb: Math.round(i.weightLb * k * v * (s.fatUp || 1)), ...(i.points ? { points: i.points, insideSpreadIn: +(i.insideSpreadIn * (s.rackUp || 1) * (.97 + random() * .06)).toFixed(1), rackScore: Math.round(i.rackScore * (s.rackUp || 1) * (.97 + random() * .06)) } : {}) }; Object.assign(a.facts, rate(a.facts)); return a };
  // the cabin, the campfire and the stands are solid to deer too
  const way = herd.clearWay.bind(herd); herd.clearWay = (a, want, L) => { const b = way(a, want, L), c = map.camp; if (Math.hypot(a.x - c.x, a.z - c.z) > 22) return b; const y = want + b, d = map.campD(a.x + Math.cos(y) * 5, a.z - Math.sin(y) * 5); if (d > 1.5) return b; for (const o of [.6, -.6, 1.1, -1.1, 1.6, -1.6]) if (map.campD(a.x + Math.cos(want + o) * 5, a.z - Math.sin(want + o) * 5) > 1.5) return o; return b };
  const D = { herd, pen, ground, fallen: [], extra: [], onfall: null, force: null, get all() { return herd.deer.concat(D.fallen) } };
  D.setSeason = async id => {                // decide first whether a record deer is out there today, and fetch only that one
    for (const a of D.fallen) a.body.dispose(); D.fallen = []; for (const k in RARE) { today[k] = null; let u = random(); for (const [m, p] of RARE[k]) { if (u < p) { today[k] = m; break } u -= p } } if (D.force?.model) today['buck-mature'] = D.force.model; if (D.sure) today[/^doe/.test(D.sure) ? 'doe-record' : 'buck-mature'] = D.sure;      // sure: a record deer promised by a tip (missions.js)
    const need = Object.values(today).filter(Boolean); if (need.length) await pen.load(need).catch(e => { console.warn('record deer', e.message); for (const k in today) today[k] = null }); return herd.setSeason(id) };

  // ---------- what a shot hits ----------
  D.power = 1.7; D.fade = 700; D.run = 1;      // fade: metres in which the punch falls to 37%. run: how much further it goes than with a rifle bullet
  // Fair shots: a picture takes a moment to reach the screen, and longer when the phone stutters. So a shot is tested against where each deer stood in the
  // picture the player fired at (D.lag seconds ago), not where it has run to since. Moving the line of fire by the same step does that.
  D.lag = 0; let now = 0; const chest = a => a.body.bone.chest?.matrixWorld.elements, past = a => { const T = a.trace, c = chest(a); if (!D.lag || !T || !c || a.down || T.length < 2) return [0, 0, 0]; const t = now - D.lag; let i = T.length - 1; while (i > 0 && T[i - 1][0] >= t) i--; const q = T[Math.max(0, i - 1)], p = T[i], k = p[0] > q[0] ? Math.max(0, Math.min(1, (t - q[0]) / (p[0] - q[0]))) : 1, s = [0, 1, 2].map(n => c[12 + n] - q[1 + n] - (p[1 + n] - q[1 + n]) * k); return Math.hypot(...s) > 3 ? [0, 0, 0] : s };
  D.cast = (o, d, max) => {
    let best = max, hit = null; for (const a of D.all) { const mx = a.x - o[0], mz = a.z - o[2], my = ground(a.x, a.z) + .8 - o[1], t = mx * d[0] + my * d[1] + mz * d[2]; if (t < -2 || t - 2 > best || Math.hypot(mx - d[0] * t, my - d[1] * t, mz - d[2] * t) > 1.9) continue; a.body.group.updateMatrixWorld(true); const s = past(a), o2 = [o[0] + s[0], o[1] + s[1], o[2] + s[2]], c = coatHit(a.body, o2, d, best); if (c) { best = c.t; hit = { o: o2, t: c.t, at: [0, 1, 2].map(i => o2[i] + d[i] * c.t), n: c.n, deer: a, out: c.out, bone: c.bone, dir: [...d] } } }
    return hit && read(hit, hit.o, d);
  };
  // follow the bullet through the deer: bone slows it, a shoulder can stop it, and the worst thing it touched decides what happens
  function read(h, o, d) {
    const a = h.deer; let punch = D.power * Math.exp(-h.t / D.fade) * (.9 + random() * .2); h.path = []; h.stop = null; h.broken = [];
    for (const q of through(a.body, o, d, h.t, h.out)) { h.path.push(q); if (q.kind === 'leg' || q.kind === 'thigh' || q.kind === 'shoulder' || q.kind === 'hip') h.broken.push(q); punch -= TOLL[q.kind] || .05; const caught = q.kind === 'shoulder' && !h.held && (h.held = true) && random() < clamp(1.12 - D.power * .33, .30, .75); if (caught || punch <= 0) { h.stop = q.t + Math.min(.03, (q.out - q.t) / 2); break } }
    const near = h.path.filter(q => h.stop === null || q.t <= h.stop), has = n => near.some(q => q.name === n), lungs = has('lungL') + has('lungR'), hip = near.some(q => q.kind === 'hip'), sh = near.find(q => q.kind === 'shoulder'), thigh = near.find(q => q.kind === 'thigh'), leg = near.find(q => q.kind === 'leg'); h.path = near; h.end = h.stop ?? h.out; h.lame = {}; for (const q of h.broken) if (q.kind !== 'hip') h.lame[q.name.slice(-1) + (/fore|blade|shoulder/.test(q.name) ? 'F' : 'H')] = 1; if (hip) h.lame[near.find(q => q.kind === 'hip').name.slice(-1) + 'H'] = 1;
    const kill = DEADLY.find(([n]) => n === 'lungs' ? lungs : n === 'hip' ? hip : n === 'thigh' ? thigh : has(n)); h.run = null;
    if (kill) { h.where = kill[0]; h.run = [...kill[1]]; h.say = kill[2]; if (h.where === 'lungs' && lungs === 1) h.run = [80, 150]; if (h.run[1] && sh) h.run = h.run.map(v => v * .6); if (D.run !== 1) h.run = h.run.map(v => v * D.run) }
    else if (sh) Object.assign(h, { where: 'shoulder', say: 'Broken shoulder' }); else if (leg) Object.assign(h, { where: 'leg', say: /^fore/.test(leg.name) ? 'Broken front leg' : 'Broken back leg' }); else if (has('jaw')) Object.assign(h, { where: 'jaw', say: 'Jaw hit' }); else Object.assign(h, { where: 'flesh', say: 'Flesh wound' });
    return h;
  }
  D.hit = (h, from) => {
    const a = h.deer; if (a.down) return a.struck; if (a.struck && !h.run) Object.assign(a.m.lame, h.lame); if (a.struck && !(h.run && (!a.struck.run || h.run[1] < a.struck.left))) return h; if (a.duel) herd.endDuel(a.duel); a.fleeing = 0; a.struck = { say: h.say, where: h.where, run: h.run, from: { x: from[0], z: from[2] }, d: [...h.at], left: h.run ? h.run[0] + random() * (h.run[1] - h.run[0]) : Infinity, parts: [...new Set([...(a.struck?.parts || []), ...h.path.map(q => q.label), ...(h.more || [])])], dir: h.dir }; a.every = 1; Object.assign(a.m.lame, h.lame);
    if (h.run && a.struck.left < 1) collapse(a, true, h); else { a.m.offV += h.where === 'heart' || h.where === 'lungs' ? .5 : -.35; herd.alarm(a, a.struck.from); a.fleeing = Math.max(a.fleeing, 20) } return a.struck;
  };
  // every deer near enough hears the shot; most run, the rest stand and stare
  D.heard = ([x, , z], loud, miss) => { for (const a of [...herd.deer]) { const d = Math.hypot(a.x - x, a.z - z), m = miss ? Math.hypot(a.x - miss[0], a.z - miss[2]) : 99; if (a.fleeing > 0 || a.struck?.run) continue; if (m < 7 || d < 95 * loud) setTimeout(() => { if (!a.down && !(a.fleeing > 0) && herd.deer.includes(a)) herd.alarm(a, m < 7 && d > 95 * loud ? { x: miss[0], z: miss[2] } : { x, z }) }, d / 343 * 1000 + random() * 500); else if (d < 190 * loud) a.wary = Math.max(a.wary, .5) } };

  // a call blown or rattled by the hunter: who is near, and what they make of it. onanswer(deer, 'come' | 'look' | 'off' | 'run')
  D.called = (what, onanswer) => herd.called(what, onanswer);

  // ---------- going down ----------
  // The walking system lets go and physics takes the body from the exact pose and speed it had.
  function collapse(a, instant, h) {
    a.down = true; if (a.struck?.run) for (let i = 0; i < 4; i++) D.onbleed?.(a); if (a.duel) herd.endDuel(a.duel); a.b.stop?.(); a.fell = 0; const m = a.m, z = m.size, L = m.legs; a.body.group.updateMatrixWorld(true);
    // it goes down away from the bullet, or toward the leg that is broken or off the ground
    const d = a.struck?.dir || [0, 0, 1], push = d[0] * Math.sin(a.yaw) + d[2] * Math.cos(a.yaw), bad = Object.keys(m.lame).find(k => m.lame[k]); a.side = bad ? (bad[0] === 'L' ? -1 : 1) : instant && Math.abs(push) > .3 ? Math.sign(push) : random() < .5 ? 1 : -1;
    a.rag = new Ragdoll(a.body, { ground, trees: map.near(a.x, a.z, 9), speed: m.speed, yaw: a.yaw, up: m.state === 'air' ? m.offV * z : 0, side: a.side, limp: instant ? 1 : .4, antlers: a.buck ? m.antlers ?? .5 : 0 }); if (instant && h) a.rag.push(h.at, h.dir, 1.5); a.rag.kick = instant ? 1 : .45;
    herd.deer = herd.deer.filter(q => q !== a); D.fallen.push(a); a.life = null; a.mark = { x: a.x, z: a.z };
  }
  function falling(a, dt) {
    a.fell += dt; const r = a.rag; if (r && !r.asleep) { r.update(dt); a.mark.x = r.middle.x; a.mark.z = r.middle.z; a.m.x = r.middle.x / a.m.size; a.m.z = r.middle.z / a.m.size; a.lay = r.heading; a.out = r.legs; if (!a.thud && r.P.withers.p.y - ground(r.middle.x, r.middle.z) < .42 * a.m.size) { a.thud = true; a.voice?.say?.('stomp', { gain: 1.3 }) } }
    if (a.fell > 1 && !a.told) { a.told = true; D.onfall?.(a) }
  }
  D.update = (dt, who) => {
    if (woods.time !== shadeFor) readShade(); herd.clock = woods.time; for (const a of herd.deer) { const T = a.trace ||= [], c = chest(a); if (c) { T.push([now, c[12], c[13], c[14]]); if (T.length > 16) T.shift() } } now += dt; herd.update(dt, who); for (const a of D.fallen) falling(a, dt);
    for (const a of herd.deer) { const z = a.m.size, on = who && a.wary > .3 && !(a.fleeing > 0) && !a.struck && (a.m.speed || 0) < .5 && !(a.m.pose?.ground > .3) && Math.hypot(a.x - who.x, a.z - who.z) < 110; a.m.watch = on ? { x: who.x / z, z: who.z / z, y: (map.heightAt(who.x, who.z) + 1.6) / z } : null }
    for (const a of [...herd.deer]) { const s = a.struck; if (!s) continue; a.every = 1; const go = a.m.speed * dt; s.left -= go; s.drip = (s.drip ?? .6) - go; if (s.drip < 0 && s.run) { s.drip = .5 + random() * (s.where === 'body' ? 3.4 : 1.5); D.onbleed?.(a) } if (a.fleeing < 3 && s.run) a.fleeing = 3; if (s.run && s.left < 9) { if (a.nav) a.nav.speed = 1.6 + s.left * .5; if (!a.staggered) { a.staggered = true; a.b.pose?.('clamp', 4, { n1: -.35, n2: -.25, open: .3 }) } } if (s.run && (s.left <= 0 || (s.t = (s.t || 0) + dt) > 26) && a.m.state === 'ground') collapse(a, false) }
  };

  // ---------- drawing: level of detail, light and shadow for each deer ----------
  const F = new THREE.Frustum(), ball = new THREE.Sphere(new THREE.Vector3(), 1.3);
  D.dress = () => {
    M4.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); F.setFromProjectionMatrix(M4); const s = sunNow(), low = Math.max(s[1], .14), sy = Math.atan2(s[2], -s[0]), T = woods.sun.target.position, zoom = Math.tan(28 * Math.PI / 180) / Math.tan(cam.fov * Math.PI / 360); let i = 0;
    let near = 0;      // hogs come in groups: past two, only the ones right by you are drawn in full
    for (const a of [...D.all, ...D.extra]) { if (i >= MAXD) { a.body.see(2); continue } const ax = a.down ? a.mark?.x ?? a.x : a.x, az = a.down ? a.mark?.z ?? a.z : a.z, g = ground(ax, az), d = Math.hypot(ax - cam.position.x, az - cam.position.z); ball.center.set(ax, g + .8, az); const inView = F.intersectsSphere(ball) && d < 230 * Math.max(1, zoom * .6); a.body.see(!inView ? 2 : d / zoom < (a.wild && near++ > 1 ? 5 : phone ? 12 : 17) ? 0 : 1); if (!a.struck) a.every = inView ? d / zoom < 45 ? 1 : 2 : d < 30 ? 1 : 3; a.dist = d; a.inView = inView;
      const [lit, open] = shadeAt(ax, az), own = clamp((34 - 6 - Math.hypot(ax - T.x, az - T.z)) / 8, 0, 1), U = a.body.U, L = lit + (1 - lit) * own; U.uLit.value += (L - U.uLit.value) * .12; U.uSky.value += (.60 + .45 * open - U.uSky.value) * .12; if (!inView) { dark.array[i * 2] = dark.array[i * 2 + 1] = 0; i++; continue }
      const m = a.m, z = m.size; if (a.down) { const k = smooth(.2, .7, a.fell), q = a.lay ?? a.yaw, l = a.out ?? q; blob(i * 2, ax + Math.cos(l) * .16 * z * k, az - Math.sin(l) * .16 * z * k, q, 1.5 * z, (.7 + .4 * k) * z, .62 * k + .3); dark.array[i * 2 + 1] = 0; i++; continue }
      const down = m.pose.dropH > .2, k = down ? .72 : .50, air = clamp(m.off * 1.4, 0, .8), H = (down ? .45 : .85) * z, len = Math.min(H * Math.hypot(s[0], s[2]) / low, 2.6); blob(i * 2, a.x - Math.cos(a.yaw) * .03, a.z, a.yaw, 1.45 * z * (1 + air), .62 * z * (1 + air), k * (1 - air)); blob(i * 2 + 1, a.x + Math.cos(sy) * len * .55, a.z - Math.sin(sy) * len * .55, sy, len + .9 * z, (.55 + .5 * Math.abs(Math.sin(a.yaw - sy))) * z, .42 * lit * (1 - air * .5)); i++ }
    blobs.count = i * 2; blobs.instanceMatrix.needsUpdate = dark.needsUpdate = true; comb(zoom); if (seen) wires();
  };
  // real hair on the deer that fill the picture, which mostly means through the scope: one on a phone, two on a computer. D.hair = false leaves it out
  D.hair = true; const hairy = []; const comb = zoom => {
    hairy.length = 0; if (D.hair && !D.hidden) for (const a of D.all) if (!a.wild && a.inView && a.body.near.visible && a.dist / zoom < (phone ? 4.5 : 7)) hairy.push(a); hairy.sort((a, b) => a.dist - b.dist); hairy.length = Math.min(hairy.length, phone ? 1 : 2);
    for (const a of D.all) { if (hairy.includes(a)) a.body.fur ||= D.fur(a.body); a.body.fur?.show(hairy.includes(a)) } };
  D.fur = body => createFur(body, { layers: phone ? 7 : 12, sun: woods.uniforms.uSun, sunCol: woods.uniforms.uSunCol, wind: woods.uniforms.uTime });
  D.away = () => { for (const a of D.all) { a.body.fur?.show(false); a.body.see(2) } blobs.count = 0 };      // out of sight until the next dress()
  D.sounds = () => { sound.listen(cam); for (const a of herd.deer) if (a.dist < 50) a.voice.update() };
  // ---------- hit shapes: the hide as wire, with the bones and organs a bullet is tested against ----------
  let seen = null; const look = [new THREE.MeshBasicMaterial({ color: 0x3fd06a, wireframe: true, fog: false, transparent: true, opacity: .30 }), new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, depthTest: false, transparent: true, opacity: .9 })];
  D.boxes = on => { for (const [, l] of seen || []) for (const m of l) m.removeFromParent(); seen = on ? new Map() : null };
  function wires() { for (const a of D.all) { let l = seen.get(a); if (!l) { l = [a.body.shape.far.Coat, anatomy(a.body).geometry].map((g, i) => { const m = new THREE.SkinnedMesh(g, look[i]); m.bind(a.body.skel, new THREE.Matrix4()); m.frustumCulled = false; m.renderOrder = 39 - i; a.body.group.add(m); return m }); seen.set(a, l) } for (const m of l) m.visible = a.inView && a.dist < 90 } }
  return D;
}
