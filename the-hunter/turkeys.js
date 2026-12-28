// Wild turkeys that live on the map: flocks feed and wander, gobblers strut and answer calls, all of them watch for you, run, fly, and roost in real limbs.
//   const T = await createTurkeys({ scene, cam, woods, map, ground, hits, sound, phone, random })
//   each frame: T.update(dt, person)      after the camera moved: T.dress()        person = { x, z, speed, high, soft } or null
//   T.birds (alive)   T.fallen (down)   T.reset() a new day   T.heard(at, loud) a shot   T.called({ id, x, z, high }, onanswer) a call
//   T.cast(o, d, max, load) -> hit or null, T.hit(hit) -> 'down' | 'hurt' | 'miss'          load: null for one bullet, { n, choke, reach } for a shell of shot
// A bird: { x, y, z, noun, facts, m (TurkeyMotion), body (turkey-body.js), wary 0..1, does }. All numbers for how they behave are Claude's starting points.
import * as THREE from 'three';
import { TurkeyPen } from './turkey-body.js'; import { TurkeyMotion } from './turkey-motion.js';

const TAU = Math.PI * 2, clamp = (x, a, b) => Math.min(b, Math.max(a, x)), wrap = a => a - TAU * Math.round(a / TAU), smooth = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x) }, between = (T, x) => { for (let i = 1; i < T.length; i++) if (x <= T[i][0]) { const [a, p] = T[i - 1], [b, q] = T[i]; return p + (q - p) * clamp((x - a) / (b - a), 0, 1) } return T.at(-1)[1] };
export const COATS = { natural: { name: 'Natural' }, smoke: { name: 'Smoke gray', oneIn: 100 }, cinnamon: { name: 'Cinnamon', oneIn: 200 }, black: { name: 'Black', oneIn: 200 } };
export const BOSS = .04;       // chance per hunt that one longbeard is a limb-hanger
const KIND = { gobbler: { noun: 'Gobbler', name: 'Longbeard gobbler', age: '3 years or older', lb: [17.5, 23], beard: [8.6, 11.2], spur: [.8, 1.35] }, jake: { noun: 'Jake', name: 'Jake', age: '1 year', lb: [12.5, 16], beard: [2.6, 5.4], spur: [.2, .5] }, boss: { noun: 'Gobbler', name: 'Limb-hanger gobbler', age: '5 years or older', lb: [23.5, 26.5], beard: [11.4, 13], spur: [1.45, 1.7] }, hen: { noun: 'Hen', name: 'Hen', age: 'Grown', lb: [8, 10.6] } };
// what the turkey federation adds up: pounds, twice the beard, ten times each spur
export const scoreOf = f => Math.round((f.weightLb + 2 * (f.beardIn || 0) + 20 * (f.spurIn || 0)) * 10) / 10;
const RATED = [[8, 5], [30, 20], [50, 40], [65, 60], [75, 85], [92, 99]];
const LIVES = { woods: [['hens', ['hen', 'hen', 'hen', 'jake']], ['toms', ['gobbler', 'gobbler']], ['lone', ['gobbler']]], swamp: [['hens', ['hen', 'hen', 'hen']], ['toms', ['gobbler', 'jake']]], farm: [['hens', ['hen', 'hen', 'hen']], ['toms', ['gobbler', 'gobbler']], ['jakes', ['jake', 'jake']]] };
const ANSWER = { hyelp: { far: 190, pull: .34 }, hcluck: { far: 80, pull: .30, near: true }, hcut: { far: 260, pull: .44, loud: true }, hgob: { far: 280, pull: .22, rival: true } };

export async function createTurkeys({ scene, cam, woods, map, ground, hits, sound, phone, random = Math.random }) {
  const pen = new TurkeyPen('./turkeys/'); await pen.load(); const rnd = (a, b) => a + (b - a) * random(), T = { birds: [], fallen: [], flocks: [], pen, boss: null }, P = new THREE.Vector3(), lim = 232, dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z); let clock = 0, serial = 0, time = '', calls = [], who = null;

  // ---------- where a turkey can stand, and the limbs it can sleep on ----------
  const boxed = (x, z, r) => (map.blocks || []).some(b => { const c = Math.cos(b.a), s = Math.sin(b.a), dx = x - b.x, dz = z - b.z; return Math.abs(dx * c - dz * s) < b.w + r && Math.abs(dx * s + dz * c) < b.d + r });
  const dry = (x, z, r = .35) => Math.abs(x) < lim && Math.abs(z) < lim && map.waterAt(x, z) === null && map.campD(x, z) > 3 && !boxed(x, z, r + .3) && !map.near(x, z, 1.6).some(t => Math.hypot(t.x - x, t.z - z) < t.r * 1.15 + r) && !(map.stumps || []).some(t => Math.hypot(t.x - x, t.z - z) < t.r + r);
  const spot = (x, z, r0, r1, n = 40) => { let best = null; for (let i = 0; i < n; i++) { const a = rnd(0, TAU), r = Math.sqrt(rnd(r0 * r0, r1 * r1)), p = { x: x + Math.cos(a) * r, z: z + Math.sin(a) * r }; if (!dry(p.x, p.z, .8)) continue; p.k = map.near(p.x, p.z, 7).length + 5 * (map.beddingAt(p.x, p.z) > 0) + random() * 3; if (!best || p.k < best.k) best = p; if (best.k < 2.5) break } return best };
  function limb(c, taken, far = 45) {      // a stout, nearly level limb six to twelve metres up
    let best = null; for (const t of map.near(c.x, c.z, far)) { if (t.h < 11 || t.kind === 'knee' || taken.some(p => p.tree === t)) continue; const S = hits.shapeOf(t), co = Math.cos(t.a), si = Math.sin(t.a); for (const q of S) { if (q[8] !== 1) continue; const at = k => { const x = (q[0] + (q[4] - q[0]) * k) * t.s, y = (q[1] + (q[5] - q[1]) * k) * t.s, z = (q[2] + (q[6] - q[2]) * k) * t.s; return [t.x + co * x + si * z, t.y + y, t.z - si * x + co * z] }, A = at(0), B = at(1), len = Math.hypot(B[0] - A[0], B[2] - A[2]), r = q[3] * t.s, up = (B[1] - A[1]) / (len || 1), h = A[1] - t.y; if (len < .9 || Math.abs(up) > .5 || h < 5.5 || h > 13 || r < .03) continue; const k = Math.min(.6, .75 / len), m = at(k), R = (q[3] + (q[7] - q[3]) * k) * t.s, v = Math.abs(up) * 3 + Math.abs(h - 8) * .25 + dist(c, t) * .03 + random(); if (!best || v < best.v) best = { v, tree: t, x: m[0], y: m[1] + R * .85, z: m[2], yaw: Math.atan2(-(B[2] - A[2]), B[0] - A[0]) + Math.PI / 2 * (random() < .5 ? 1 : -1) } } } return best;
  }

  // ---------- who is out there today ----------
  function hatch(kind, flock) {
    const K = KIND[kind], k = random(), v = (a, j = .25) => a[0] + (a[1] - a[0]) * clamp(k + rnd(-j, j), 0, 1); let coat = 'natural', c = random(); for (const n of ['smoke', 'cinnamon', 'black']) { if (c < 1 / COATS[n].oneIn) { coat = n; break } c -= 1 / COATS[n].oneIn } if (T.force?.coat) coat = T.force.coat;
    const body = pen.make(kind, coat), lb = +v(K.lb).toFixed(1); body.size = body.info.size * (lb / ((K.lb[0] + K.lb[1]) / 2)) ** (1 / 3); body.bones.root.scale.setScalar(body.size); const tom = kind !== 'hen', f = { id: 'turkey-' + kind, animal: 'turkey', sex: tom ? 'gobbler' : 'hen', name: K.name, age: K.age, coat, coatName: COATS[coat].name, weightLb: lb, ...(tom ? { beardIn: +v(K.beard).toFixed(1), spurIn: +v(K.spur).toFixed(2) } : {}) };
    f.score = scoreOf(f); f.rating = Math.round(between(RATED, tom ? f.score : f.weightLb)); f.tier = f.rating >= 85 ? 'Record' : f.rating >= 60 ? 'Trophy' : f.rating >= 40 ? 'Good' : 'Common'; scene.add(body.group);
    const m = new TurkeyMotion(body, ground, random); m.size = body.size; const a = { key: 'turkey' + ++serial, turkey: true, noun: K.noun, kind, tom, long: kind === 'gobbler' || kind === 'boss', facts: f, flock, body, m, wary: 0, does: 'feed', t: 0, wait: rnd(0, 6), say: rnd(5, 40), heat: 0, warm: 0, off: [rnd(-3, 3), rnd(-3, 3)], left: 0, dist: 99, inView: false, tall: .5 * body.size, every: 1, owed: 0, tick: 0, get x() { return m.pos.x }, get y() { return m.pos.y }, get z() { return m.pos.z }, get yaw() { return m.yaw } };
    a.body.onfull = (full, pictures) => T.onfull?.(full, pictures); m.onsay = k => voice(a, k); m.onflap = k => { if (a.dist < 70) sound?.play('flap', m.pos, { gain: .8 * k, rate: rnd(.92, 1.08) }) }; m.onstep = v => { if (a.dist < 28) sound?.play('step', m.pos, { gain: .10 + .12 * Math.min(2, v), rate: rnd(1.25, 1.5) }) }; m.onscratch = () => { if (a.dist < 40) sound?.play('paw', m.pos, { gain: .5, rate: rnd(1.1, 1.3) }) }; m.onland = (perch, dead) => { if (dead) sound?.play('stomp', m.pos, { gain: 1.1 }); a.landed = clock }; return a;
  }
  const SAY = { yelp: 'tyelp', cluck: 'tcluck', purr: 'tpurr', putt: 'tputt', gobble: 'gobble', drum: 'drum' }, voice = (a, k) => { const h = a.body.bones.head.matrixWorld.elements; sound?.play(SAY[k], P.set(h[12], h[13], h[14]), { rate: (a.kind === 'jake' && k === 'gobble' ? 1.14 : a.kind === 'boss' ? .95 : 1) * rnd(.96, 1.04) }) };
  T.reset = () => {
    for (const a of [...T.birds, ...T.fallen]) a.body.dispose(); T.birds = []; T.fallen = []; T.flocks = []; calls = []; let boss = T.force?.boss ?? random() < BOSS; const camp = map.camp || { x: 0, z: 0 };
    for (const [id, kinds] of LIVES[map.id || 'woods']) { let c = null; for (let i = 0; i < 60; i++) { const p = spot(rnd(-190, 190), rnd(-190, 190), 0, 16, 8); if (!p) continue; const d = Math.min(...T.flocks.map(f => dist(f, p)), 999); if (d < 80 || dist(camp, p) < (id === 'toms' ? 65 : 55)) continue; if (!c || Math.abs(dist(camp, p) - 120) < Math.abs(dist(camp, c) - 120)) c = p; if (i > 14 && c) break } c ||= spot(0, 0, 0, 200, 200) || { x: 0, z: 0 };
      const f = { id, x: c.x, z: c.z, birds: [], t: 0, wait: rnd(15, 40), roost: null }; T.flocks.push(f); kinds.forEach((k, i) => { if (k === 'gobbler' && boss) { boss = false; k = 'boss' } const a = hatch(k, f); f.birds.push(a); T.birds.push(a); const p = spot(f.x, f.z, 0, 5, 20) || f; a.m.place(p.x, p.z, rnd(0, TAU)); a.m.mode = 'feed' }) }
    settle();
  };
  // before and at sunrise they are still in the trees
  function settle() {
    time = woods.time; const dark = /dawn|sunrise/.test(time); for (const f of T.flocks) { f.roost = null; f.bed = Infinity; if (time === 'evening') f.bed = clock + rnd(150, 280); if (!dark) { for (const a of f.birds) if (a.does === 'roost' && a.m.perch) down(a); continue } const L = []; f.down = clock + (time === 'dawn' ? rnd(110, 190) : rnd(30, 75)); for (const a of f.birds) { if (a.fleeing || a.does === 'come') continue; const p = limb(f, L) || limb(f, L, 120); if (!p) continue; L.push(p); a.does = 'roost'; a.perch = p; a.m.air = null; a.m.dead = null; a.m.go('stand'); a.m.pos.set(p.x, p.y, p.z); a.m.yaw = p.yaw; a.m.perch = { y: p.y }; a.m.mode = 'roost'; a.m.asleep = time === 'dawn' && random() < .6; a.m.plant(); a.wait = rnd(0, 9) } f.roost = L } }

  // ---------- moving ----------
  const open = (a, yaw, d) => { const x = a.x + Math.cos(yaw) * d, z = a.z - Math.sin(yaw) * d; return dry(x, z, .28) };
  function head(a, x, z, pace, dt) {      // walk toward a point, around whatever stands in the way
    const m = a.m; let want = Math.atan2(-(z - a.z), x - a.x), L = pace > 2 ? 3.4 : 1.6; for (const b of a.flock.birds) if (b !== a) { const d = dist(a, b); if (d < 1.0 && d > .01) { const away = Math.atan2(a.z - b.z, b.x - a.x) + Math.PI; want += clamp(wrap(away - want), -1, 1) * (1 - d) * .9 } }
    if (!(a.probe > clock)) { a.probe = clock + .15; a.bend = 0; if (!(open(a, want, L * .4) && open(a, want, L))) { a.bend = null; for (const o of [.45, -.45, .9, -.9, 1.4, -1.4, 2, -2, 2.7]) { const b = a.lastBend && Math.sign(a.lastBend) !== Math.sign(o) ? o * 1.02 : o; if (open(a, want + b, L * .5) && open(a, want + b, L)) { a.bend = b; break } } a.bend ??= 3; a.lastBend = a.bend } else a.lastBend = 0 }
    const e = wrap(want + a.bend - m.yaw); m.turn = clamp(e * 2.2, -1, 1); m.go(Math.abs(e) > 1.2 ? Math.min(pace, .7) : pace);
  }
  const rest = a => { a.m.turn = 0; a.m.go('stand') };
  function airborne(a, from, far = rnd(70, 120)) {      // pick the clearest lane away from the danger
    const away = Math.atan2(-(a.z - from.z), a.x - from.x); let best = null; for (let i = 0; i < 16; i++) { const y = away + rnd(-1.1, 1.1), d = far * rnd(.7, 1.1), x = a.x + Math.cos(y) * d, z = a.z - Math.sin(y) * d; if (!dry(x, z, .9)) continue; let k = 0; for (let s = 4; s < d - 3; s += 4) k += map.near(a.x + Math.cos(y) * s, a.z - Math.sin(y) * s, 1.3).length; k += random(); if (!best || k < best.k) best = { x, z, k } }
    if (!best) return false; a.m.flyTo({ x: best.x, y: ground(best.x, best.z), z: best.z }, { arc: 4 + dist(a, best) * .045 }); sound?.play('takeoff', a.m.pos, { gain: 1 }); a.does = 'fly'; a.wary = .8; return true;
  }
  const down = a => { const p = spot(a.x, a.z, 9, 30, 30) || spot(a.flock.x, a.flock.z, 0, 20, 60); if (!p) return; a.m.asleep = false; a.m.mode = 'normal'; a.m.flyTo({ x: p.x, y: ground(p.x, p.z), z: p.z }); a.does = 'land' };

  // ---------- being afraid ----------
  function spook(a, from, hard) {
    if (a.does === 'fly' || a.m.air) return; const d = dist(a, from); a.go = null; a.heat = 0; a.fear = { x: from.x, z: from.z }; a.m.asleep = false; if (a.does !== 'flee' && a.dist < 90) a.m.act('putt'); if (a.m.perch || hard || d < 16 || random() < .22) { a.m.mode = 'normal'; if (airborne(a, from)) return } a.does = 'flee'; a.m.mode = 'normal'; a.fleeFor = clock + rnd(4, 7); a.wary = 1; a.to = null;
    for (const b of a.flock.birds) if (b !== a && dist(a, b) < 30 && b.does !== 'flee' && b.does !== 'fly') b.jump ??= { at: clock + rnd(.15, .7), from };
  }
  T.heard = ([x, , z], loud = 1) => { for (const a of T.birds) { const d = Math.hypot(a.x - x, a.z - z), late = d / 343 + rnd(.1, .4); if (d < 85 * loud) a.jump ??= { at: clock + late, from: { x, z }, hard: d < 45 && random() < .6 }; else if (a.long && d < 340 && !a.m.air && random() < .4) a.reply = { at: clock + late + .3, act: 'gobble' } } };      // far enough off, a gobbler shouts back at a shot
  T.shock = () => { for (const a of T.birds) if (a.long && !a.m.air && random() < .5) a.reply = { at: clock + rnd(.2, 1.4), act: 'gobble' } };
  function watch(a, dt) {
    if (T.calm || !who || a.m.air || a.does === 'flee') return; const d = Math.hypot(a.x - who.x, a.z - who.z), v = who.speed || 0, busy = a.m.mode === 'strut' ? .8 : a.m.mode === 'feed' ? .78 : 1; let R = (v > 3 ? 78 : v > 1.5 ? 46 : v > .5 ? 28 : v > .12 ? 18 : 7.5) * (who.soft ?? 1) * (who.high ? .55 : 1) * busy * (a.does === 'roost' ? .8 : 1);
    if (d < R) { if (!(a.look > clock)) { a.look = clock + .4; a.sees = d < 6 || !hits.cast([a.x, a.y + .75, a.z], [who.x - a.x, map.heightAt(who.x, who.z) + 1.4 - a.y - .75, who.z - a.z], d - .8).what } if (a.sees) { a.wary = Math.min(1, a.wary + dt * (.22 + 1.5 * (1 - d / R))); if (a.wary >= 1) spook(a, who, d < 12) ; return } } a.wary = Math.max(0, a.wary - dt * .07);
  }

  // ---------- calls: a hen's voice brings a gobbler that likes what it hears ----------
  T.called = (what, onanswer) => {
    const C = ANSWER[what.id], at = { x: what.x, z: what.z }, r = { over: false }; if (!C) return r; calls = calls.filter(t => clock - t < 120); calls.push(clock); r.over = calls.length > 6; const secs = what.secs || 2, later = (a, s, f) => { a.plan = { at: clock + s, f } };
    for (const a of T.birds) { const d = dist(a, at); if (d > C.far || a.m.air || a.does === 'flee' || a.m.dead) continue; const k = 1 - d / C.far, wait = secs + d / 343 + rnd(.4, 1.8);
      if (C.near && d < 9 || a.wary > .6) { if (a.wary > .6 && C.near) a.wary = .3; continue }      // soft clucks calm a bird that is only wondering
      if (!a.tom) { if (random() < .30 * k + .12 && a.does !== 'roost') later(a, wait, () => { a.m.act(random() < .6 ? 'yelp' : 'cluck'); onanswer?.(a, 'look'); if (random() < .5) { a.does = 'come'; a.go = { ...at, stop: rnd(14, 24), pause: clock + 1, met: 0 } } }); continue }
      const tired = r.over ? .35 : 1, keen = C.pull * (.55 + .75 * k) * (a.kind === 'jake' ? 1.15 : a.kind === 'boss' ? .62 : .95) * (C.rival ? a.kind === 'boss' ? 2 : a.kind === 'jake' ? .1 : 1 : 1) * tired; a.heat = Math.min(1.5, a.heat + keen * rnd(.7, 1.3)); a.warm = clock;
      if (r.over && a.does === 'come' && random() < .4) { a.go.stop = Math.max(a.go.stop, d - 2); continue }      // too much calling and he hangs up out of range
      if (a.does === 'come') { a.go = { ...at, stop: Math.max(8, a.go.stop - 5), pause: clock + 3, met: 0 }; if (random() < .75) later(a, wait * .6, () => { a.m.act('gobble'); onanswer?.(a, 'gobble') }); continue }
      if (a.does === 'roost') { if (random() < .85 * tired) later(a, wait, () => { a.m.asleep = false; a.m.act('gobble'); onanswer?.(a, 'gobble') }); continue }
      if (a.heat > .52) later(a, wait, () => { if (a.kind !== 'jake' || random() < .5) a.m.act('gobble'); a.does = 'come'; a.m.mode = 'normal'; a.go = { ...at, stop: a.kind === 'jake' ? rnd(8, 14) : rnd(11, 24), pause: clock + rnd(4, 9), met: 0 }; onanswer?.(a, 'come') }); else if (random() < (.35 + .5 * k) * tired) later(a, wait, () => { a.m.act(a.kind === 'jake' ? 'yelp' : 'gobble'); onanswer?.(a, 'gobble') }) }
    return r;
  };

  // ---------- what each bird does ----------
  function think(a, dt) {
    const m = a.m, f = a.flock; a.t += dt; if (m.dead) return; if (a.jump && clock > a.jump.at) { const j = a.jump; a.jump = null; spook(a, j.from, j.hard) } if (a.plan && clock > a.plan.at) { const p = a.plan; a.plan = null; if (a.does !== 'flee' && !m.air) p.f() } if (a.reply && clock > a.reply.at) { const r = a.reply; a.reply = null; if (a.does !== 'flee') m.act(r.act) } watch(a, dt); if (a.bleed) { a.bleed.left -= m.speed * a.m.size * dt; a.bleed.t -= dt; if ((a.bleed.left <= 0 || a.bleed.t < 0) && !m.air) return fall(a, a.bleed.how) }
    if (m.air) return; if (a.does === 'fly' || a.does === 'land') { a.wait = rnd(2, 5); if (a.does === 'fly') { a.does = 'hide'; a.fleeFor = clock + rnd(14, 26); a.m.mode = 'alert' } else { a.does = 'feed'; a.wary = 0; if (a.tom && random() < .7) a.strut = clock + rnd(10, 25) } }
    if (a.does === 'flee') { const q = a.fear; if (!a.to || dist(a, a.to) < 3) { const y = Math.atan2(-(a.z - q.z), a.x - q.x) + rnd(-.4, .4); a.to = { x: clamp(a.x + Math.cos(y) * 40, -lim, lim), z: clamp(a.z - Math.sin(y) * 40, -lim, lim) } } head(a, a.to.x, a.to.z, a.bleed ? 4 : 5.4, dt); m.mode = 'normal'; if (clock > a.fleeFor) { if (!a.bleed && who && dist(a, who) < 40 && airborne(a, who)) return; a.does = 'hide'; a.fleeFor = clock + rnd(12, 24) } return }
    if (a.does === 'hide') { m.mode = 'alert'; rest(a); a.wary = Math.max(a.wary, .3); if (clock > a.fleeFor) { a.does = 'feed'; a.wary = .15; f.x = a.x; f.z = a.z; f.wait = rnd(20, 40) } return }
    if (a.does === 'roost') { m.mode = 'roost'; if ((a.wait -= dt) < 0) { a.wait = a.long ? rnd(14, 34) : rnd(12, 30); m.asleep = false; if (a.long) m.act('gobble'); else m.act(random() < .5 ? 'yelp' : 'cluck') } if (clock > f.down + a.off[0] * 4 + 12 && !m.busy) down(a); return }
    if (a.does === 'up') { if (!a.perch) { a.does = 'feed'; return } a.does = 'roost'; f.down = Infinity; m.mode = 'roost'; a.wait = rnd(5, 20); return }
    if (a.wary > .35) { m.mode = 'alert'; rest(a); if (a.wary > .55 && !(a.told > clock)) { a.told = clock + rnd(2, 5); m.act('putt') } const e = who ? wrap(Math.atan2(-(who.z - a.z), who.x - a.x) + .5 - m.yaw) : 0; if (Math.abs(e) > .9) m.turn = clamp(e, -.6, .6); return }
    if (a.does === 'come') return come(a, dt);
    // an ordinary day: feed, scratch, talk a little, drift with the flock
    if (m.now === 'scratch') return; const x = f.x + a.off[0], z = f.z + a.off[1], d = Math.hypot(x - a.x, z - a.z), show = a.long && (a.strut > clock || a.m.mode === 'strut' && a.until > clock); if ((a.say -= dt) < 0) { a.say = a.long ? /dawn|sunrise|morning/.test(time) ? rnd(35, 90) : rnd(80, 200) : rnd(15, 55); if (a.long) m.act('gobble'); else m.act(['yelp', 'cluck', 'cluck', 'purr'][Math.floor(random() * 4)]) }
    if (d > 7) { m.mode = 'normal'; head(a, x, z, d > 30 ? 2.2 : 1.0, dt); return } if (show) { if (m.mode !== 'strut') a.until = clock + rnd(12, 26); a.strut = 0; m.mode = 'strut'; if ((a.turnFor = (a.turnFor || 0) - dt) < 0) { a.turnFor = rnd(2, 5); m.turn = rnd(-.45, .45); m.go(random() < .7 ? 'strut' : 'stand') } if (!dry(a.x + Math.cos(m.yaw) * .9, a.z - Math.sin(m.yaw) * .9)) { m.go('stand'); m.turn = .4 } if (random() < dt * .12) m.act('drum'); return }
    if ((a.wait -= dt) < 0) { a.wait = rnd(4, 10); a.off = [clamp(a.off[0] + rnd(-2.5, 2.5), -4.5, 4.5), clamp(a.off[1] + rnd(-2.5, 2.5), -4.5, 4.5)]; const u = random(); a.busy = u < .72 ? 'feed' : 'normal'; if (u > .80 && u < .93) m.act('scratch'); if (a.long && random() < (f.id === 'hens' || T.flocks.some(g => g.id === 'hens' && dist(g, a) < 45) ? .35 : .12)) a.strut = clock + 1 } m.mode = a.busy || 'feed'; if (d > 1.1) head(a, x, z, .5, dt); else rest(a);
  }
  // toward the caller: he walks, stops to listen and show off, and gets careful at the end
  function come(a, dt) {
    const m = a.m, g = a.go, d = Math.hypot(g.x - a.x, g.z - a.z); if (a.wary > .2) m.mode = 'normal';
    if (g.met) { if (clock > g.met) { a.does = 'feed'; a.heat = .1; const p = spot(a.x, a.z, 18, 35, 20); if (p && a.flock.birds.length < 3) Object.assign(a.flock, { x: p.x, z: p.z, wait: rnd(30, 60) }); return } m.mode = a.tom ? 'strut' : 'alert'; if ((a.turnFor = (a.turnFor || 0) - dt) < 0) { a.turnFor = rnd(2.5, 5); const e = wrap(Math.atan2(-(g.z - a.z), g.x - a.x) + rnd(-1.3, 1.3) - m.yaw); m.turn = clamp(e * .5, -.5, .5); m.go(a.tom && random() < .5 && d > 9 ? 'strut' : 'stand') } if (random() < dt * .16) m.act(a.tom ? 'drum' : 'cluck'); if (a.long && random() < dt * .05) m.act('gobble'); return }
    if (clock < g.pause) { rest(a); m.mode = a.tom ? 'strut' : 'alert'; if (a.tom && random() < dt * .12) m.act('drum'); g.next = null; return } if (d < g.stop) { g.met = clock + rnd(28, 48); T.onmet?.(a, d); return }
    m.mode = 'normal'; g.next ??= Math.max(g.stop, d - rnd(16, 30)); head(a, g.x, g.z, d > 70 ? 2.3 : d > 35 ? 1.35 : .85, dt); if (d < g.next) { g.next = null; g.pause = clock + rnd(3, 8); if (a.long && random() < .5) m.act('gobble') } if ((g.stuck = (g.stuck || 0) + dt) > 12) { g.stuck = 0; if (g.was && g.was - d < 3) g.met = clock + 15; g.was = d }
  }
  function group(f, dt) {
    f.t += dt; if (!f.birds.length) return; if (clock > (f.bed ?? Infinity) && !f.roost) { f.roost = []; for (const a of f.birds) { if (a.does !== 'feed' || a.wary > .3) continue; const p = limb(f, f.roost); if (!p) continue; f.roost.push(p); a.perch = p; a.m.mode = 'normal'; setTimeout2(a, rnd(0, 14), () => { if (a.does !== 'feed') return; a.m.flyTo({ x: p.x, y: p.y, z: p.z }, { perch: true, yaw: p.yaw }); a.does = 'up'; sound?.play('takeoff', a.m.pos, { gain: .9 }) }) } }
    if ((f.wait -= dt) < 0) { f.wait = rnd(30, 70); const p = spot(f.x, f.z, 18, 48, 24); if (p) { f.x = p.x; f.z = p.z } }
  }
  const setTimeout2 = (a, s, fn) => { a.plan = { at: clock + s, f: fn } };

  T.update = (dt, person) => {
    clock += dt; who = person; if (woods.time !== time) settle(); for (const f of T.flocks) group(f, dt);
    for (const a of [...T.birds, ...T.fallen]) { a.owed += dt; if (++a.tick % (a.m.dead || a.dist < 14 ? 1 : a.every)) continue; const q = Math.min(a.owed, .1); a.owed = 0; if (!a.m.dead) think(a, q); if (!a.m.still) a.m.update(q); if (a.m.dead) a.fell = (a.fell || 0) + q }
  };

  // ---------- drawing ----------
  let shade = null, shadeFor = ''; const readShade = () => { shadeFor = woods.time; const n = woods.shade.width; shade = { n, d: woods.shade.getContext('2d').getImageData(0, 0, n, n).data } }, at = (x, z) => { const n = shade.n, q = v => clamp(Math.floor((v + map.edge) / (map.edge * 2) * n), 0, n - 1), i = (q(z) * n + q(x)) * 4; return [shade.d[i] / 255, shade.d[i + 1] / 255] };
  const MAX = 16, soft = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 2, 32, 32, 31); for (const [t, a] of [[0, 1], [.35, .8], [.7, .26], [1, 0]]) g.addColorStop(t, `rgba(255,255,255,${a})`); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c) })();
  const blobs = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8, uniforms: { t: { value: soft } }, vertexShader: 'attribute float dark; varying vec2 u; varying float k; void main() { u = uv; k = dark; gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(position, 1.); }', fragmentShader: 'uniform sampler2D t; varying vec2 u; varying float k; void main() { gl_FragColor = vec4(0., 0., 0., texture2D(t, u).a * k); }' }), MAX * 2), dark = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 2), 1); blobs.geometry.setAttribute('dark', dark); blobs.frustumCulled = false; blobs.renderOrder = 6; scene.add(blobs);
  const M4 = new THREE.Matrix4(), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), F = new THREE.Frustum(), ball = new THREE.Sphere(new THREE.Vector3(), 1.1);
  const blob = (i, x, z, yaw, len, wide, k) => { const e = .3, c = Math.cos(yaw), s = -Math.sin(yaw), y = ground(x, z); X.set(c * len, (ground(x + c * e, z + s * e) - ground(x - c * e, z - s * e)) / (2 * e) * len, s * len); Z.set(-s * wide, (ground(x - s * e, z + c * e) - ground(x + s * e, z - c * e)) / (2 * e) * wide, c * wide); Y.crossVectors(Z, X).normalize(); M4.makeBasis(X, Y, Z).setPosition(x, y + .02, z); blobs.setMatrixAt(i, M4); dark.array[i] = k };
  T.dress = () => {
    if (woods.time !== shadeFor) readShade(); M4.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); F.setFromProjectionMatrix(M4); const v = P.copy(woods.sun.position).sub(woods.sun.target.position).normalize(), sx = v.x, sy = Math.max(v.y, .14), sz = v.z, sa = Math.atan2(sz, -sx), S = woods.sun.target.position, zoom = Math.tan(28 * Math.PI / 180) / Math.tan(cam.fov * Math.PI / 360), all = [...T.birds, ...T.fallen]; let i = 0, full = 0;
    for (const a of all) a.dist = Math.hypot(a.x - cam.position.x, a.y - cam.position.y, a.z - cam.position.z); all.sort((a, b) => a.dist - b.dist);
    for (const a of all) {
      const z = a.body.size, d = a.dist; ball.center.set(a.x, a.y + .5, a.z); a.inView = F.intersectsSphere(ball) && d < 190 * Math.max(1, zoom * .6); if (d < 40 && a.inView) a.body.want(); const near = a.inView && d / zoom < (phone ? 9 : 14) && full < (phone ? 1 : 2) && ++full; a.body.see(!a.inView ? 2 : near ? 0 : 1); a.every = a.m.air ? 1 : a.inView ? d / zoom < 30 ? 1 : 2 : 3;
      const [lit, sky] = at(a.x, a.z), own = clamp((28 - Math.hypot(a.x - S.x, a.z - S.z)) / 8, 0, 1), up = clamp((a.y - ground(a.x, a.z)) / 6, 0, 1), U = a.body.U; U.uLit.value += (lit + (1 - lit) * Math.max(own, up * .6) - U.uLit.value) * .12; U.uSky.value += (.60 + .45 * sky - U.uSky.value) * .12; if (!a.inView || i >= MAX) continue;
      const k = 1 - up, st = a.m.k.strut, lay = a.m.dead && !a.m.dead.up ? 1 : 0, H = (.42 + .12 * st) * z, len = Math.min(H * Math.hypot(sx, sz) / sy, 1.7); blob(i * 2, a.x, a.z, a.yaw, (.72 + .15 * st + .15 * lay) * z, (.42 + .22 * st + .18 * lay) * z, .55 * k); blob(i * 2 + 1, a.x + Math.cos(sa) * len * .55, a.z - Math.sin(sa) * len * .55, sa, len + .5 * z, (.36 + .30 * st) * z, lay ? 0 : .42 * lit * k); i++;
    }
    blobs.count = i * 2; blobs.instanceMatrix.needsUpdate = dark.needsUpdate = true;
  };

  T.away = () => { for (const a of [...T.birds, ...T.fallen]) a.body.see(2); blobs.count = 0 };      // out of the front page's film

  // ---------- a shot ----------
  const E = (a, n) => { const e = a.body.bones[n].matrixWorld.elements; return [e[12], e[13], e[14]] }, seg = (o, d, A, B) => {      // how close a line comes to a segment: [gap, distance along the line]
    let best = [9, 0]; for (let i = 0; i <= 6; i++) { const k = i / 6, x = A[0] + (B[0] - A[0]) * k - o[0], y = A[1] + (B[1] - A[1]) * k - o[1], z = A[2] + (B[2] - A[2]) * k - o[2], t = x * d[0] + y * d[1] + z * d[2], g = Math.hypot(x - d[0] * t, y - d[1] * t, z - d[2] * t); if (g < best[0]) best = [g, t] } return best };
  const V3 = new THREE.Vector3(), spine = a => { const e = a.body.bones.body.matrixWorld; return [V3.set(.15, .01, 0).applyMatrix4(e).toArray(), V3.set(-.14, .01, 0).applyMatrix4(e).toArray()] };
  T.shape = a => { const z = a.body.size; return { neck: [E(a, 'neck2'), E(a, 'neck3'), E(a, 'neck4'), E(a, 'head')], body: spine(a), r: { neck: .030 * z, body: .100 * z, feathers: (.165 + .07 * a.m.k.strut) * z } } };
  T.cast = (o, d, max, load) => {
    let hit = null; for (const a of T.birds) {
      const x = a.x - o[0], y = a.y + .5 - o[1], z = a.z - o[2], t = x * d[0] + y * d[1] + z * d[2]; if (t < .5 || t > max + 1 || Math.hypot(x - d[0] * t, y - d[1] * t, z - d[2] * t) > 1.1 + (load ? .02 * t : 0)) continue; const q = T.shape(a); let n = [9, t]; for (let i = 1; i < 4; i++) { const s = seg(o, d, q.neck[i - 1], q.neck[i]); if (s[0] < n[0]) n = s } const b = seg(o, d, ...q.body); if (Math.min(n[1], b[1]) > max) continue; const h = { a, t: Math.min(n[1], b[1]), dir: [...d] };
      if (load) {      // shot: how many pellets find the head and neck, and how many the body, from how wide the pattern has opened
        const s = .012 + load.choke * t, hurt = clamp(1.5 - t / load.reach, 0, 1), on = (g, area) => load.n * Math.min(1, area / (TAU * s * s)) * Math.exp(-g * g / (2 * s * s)) * hurt; h.head = on(Math.max(0, n[0] - .02), .0105); h.body = on(Math.max(0, b[0] - .08), .042); if (h.head + h.body < .35) continue; h.what = random() < 1 - Math.exp(-h.head / 1.7) ? 'head' : t < 20 && h.body > 28 ? 'body' : h.body > 9 ? 'hurt' : 'feathers';
      } else h.what = n[0] < q.r.neck && n[1] <= b[1] + .3 ? 'head' : b[0] < q.r.body ? 'body' : b[0] < q.r.feathers ? 'feathers' : null;
      if (!h.what) continue; h.at = [0, 1, 2].map(i => o[i] + d[i] * h.t); if (!hit || h.t < hit.t) hit = h;
    } return hit;
  };
  function fall(a, how, dir = [0, 0, 0], hard = 1) { if (a.m.dead) return; a.struck = { say: how, run: null, parts: [] }; a.jump = a.plan = a.reply = a.bleed = null; a.down = true; a.fell = 0; a.m.die({ x: dir[0] * hard, z: dir[2] * hard }); T.birds = T.birds.filter(b => b !== a); a.flock.birds = a.flock.birds.filter(b => b !== a); T.fallen.push(a); T.onfall?.(a) }
  T.hit = (h, from) => {
    const a = h.a; if (a.down) return 'down'; T.onfeathers?.(a, h, h.what === 'feathers' ? 7 : 18); if (h.what === 'head') { fall(a, 'Head and neck', h.dir, 1.2); return 'down' } if (h.what === 'body') { if (h.arrow && random() < .55) { a.bleed = { left: rnd(8, 35), t: 12, how: 'Body' }; spook(a, from, false); a.does = 'flee'; a.m.air = null; return 'hurt' } fall(a, 'Body', h.dir, 1.5); return 'down' }
    if (h.what === 'hurt' && random() < .45) { a.bleed = { left: rnd(25, 60), t: 20, how: 'Body, a few pellets' }; spook(a, from, false); return 'hurt' } spook(a, from, true); return 'miss';
  };
  T.take = a => { T.fallen = T.fallen.filter(b => b !== a); a.body.dispose() };
  T.reset(); return T;
}
