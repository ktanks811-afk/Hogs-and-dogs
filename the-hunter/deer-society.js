// How whitetails live together: who follows whom, who gives way, and what changes through the year.
//   const s = new DeerSociety({ map, groundAt, make, random });     make(spec) returns { motion, brain, ... } for one deer
//   s.setSeason('rut');  each frame: s.update(dt, person)            person = { x, z, speed } when somebody is walking there, or null
// Every deer has a `life`: a script that picks what to do next and waits. Something bigger (danger, a rival) interrupts it, then it picks again.
//
// What it follows (see README.md for sources): does live in family groups led by the oldest doe. Bucks do not own land or keep a harem: their home
// ranges overlap, they know who outranks whom, rubs and scrapes are signposts, and in the rut a buck stays with one doe for about a day and
// keeps the others off, then looks for the next. Bucks of about the same rank are the ones that fight. Bucks spend summer together. Does go off
// alone to fawn and chase last year's young away, and most young bucks leave the place they were born.
import { creekX, HALF } from './woods-map.js';
import { DeerBehavior } from './deer-behavior.js';

const TAU = Math.PI * 2, clamp = (x, a, b) => Math.min(b, Math.max(a, x)), wrap = a => a - TAU * Math.round(a / TAU), dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const FREE = { n1: 0, n2: 0, n3: 0, hd: 0, yaw: 0, tilt: 0, busy: 0, ground: 0, clear: 0, roll: 0, arch: 0, sway: 0, earF: 0, earB: 0, tail: 0, wave: 0, flare: 0, tuck: 0, chew: 0, open: 0, tongue: 0, lick: 0, lip: 0, shut: 0, stiff: 0, dropF: 0, dropH: 0 };
export const POSE = {
  walk: {}, wary: { n1: .16, n2: .06, hd: -.18, earF: .8, busy: .6 },
  trail: { busy: 1, ground: 1, dropF: .06, hd: .22, clear: .10, n1: -.46, n2: -.32, n3: -.22, tail: .30, earB: .25 },                  // nose to the ground on a doe's track
  low: { busy: 1, n1: -.34, n2: -.20, n3: -.06, hd: .30, tail: .35, earB: .35 },                                                       // neck out level, chin up: a buck behind a doe
  hard: { busy: 1, n1: -.26, n2: -.16, n3: -.10, hd: .05, earB: 1, stiff: 1, tuck: 1 },                                                // ears back, hair up, stiff legs
  square: { busy: 1, n1: -.62, n2: -.36, n3: -.12, hd: -.42, earB: 1, dropF: .05, tail: .2 },                                          // antlers down and forward
  flag: { busy: 1, flare: 1 }, clamp: { busy: 1, tuck: 1 }, meek: { busy: 1, n1: -.30, n2: -.10, hd: .08, earB: .4, tuck: .7, dropF: .03 },
};

class SocialBrain extends DeerBehavior { pose(name, w = 5, extra) { if (!this.script) this.aim({ ...FREE, ...POSE[name], ...extra }, w) } }
export const brainFor = (motion, o) => new SocialBrain(motion, o);

// ---------- one deer ----------
class Animal {
  constructor(soc, spec, body) { Object.assign(this, { soc, spec, body, m: body.motion, b: body.brain, home: null, nav: null, life: null, wait: 0, doing: '', heat: 0, yaw0: 0, sense: 0, wary: 0, last: {}, tired: 0 }, spec); this.b.r = soc.r; this.m.agile = 1.7; this.r = soc.r; }
  get x() { return this.m.wx } get z() { return this.m.wz } get yaw() { return this.m.yaw }
  get buck() { return this.sex === 'buck' } get grown() { return this.years >= 2 } get still() { return this.m.speed < .1 }
  rnd(a, b) { return a + (b - a) * this.r() }
  live(script) { this.life = script; this.held = false; this.m.shove = null; this.b.rubbing = null; this.after = null; this.wait = 0; this.nav = null; if (this.duel) this.soc.endDuel(this.duel); this.tending = false; this.coming = null; }
  say(t) { this.doing = t }
  // ---- helpers for scripts ----
  *calm() { if (this.b.script || this.b.name) { this.b.stop(); while (this.b.busy) yield .1 } }
  *go(at, { speed = 1.15, near = 1.6, pose = 'walk', max = 90, trails = true } = {}) {   // at: [x, z], or a function giving it afresh
    yield* this.calm(); const f = typeof at === 'function' ? at : null, p = f ? f() : at; this.b.pose(pose); this.nav = { to: p, f, speed, near, route: f ? [] : this.soc.route(this, p, trails) }; let t = 0; while (this.nav && t < max) { yield .2; t += .2 } this.nav = null; }
  *act(name, secs) { this.nav = null; if (this.b.name !== name) { yield* this.calm(); this.b.start(name) } yield secs; }
  *face(p, tol = .25) { yield* this.calm(); let t = 0; for (;;) { const e = wrap(Math.atan2(-(p.z - this.z), p.x - this.x) - this.yaw); if (Math.abs(e) < tol || t > 5) break; this.m.targetSpeed = Math.abs(e) > .9 ? .5 : .28; this.m.turn = clamp(e * 2, -1, 1); this.held = true; yield .1; t += .1 } this.held = false; this.m.targetSpeed = 0; this.m.turn = 0; }
  // step to an exact spot and heading, for nursing, rubbing a tree or locking antlers
  slide(x, z, yaw, rate = 1.2, top = .55) { const dx = x - this.x, dz = z - this.z, l = Math.hypot(dx, dz), v = Math.min(top, l * rate * 2.2), e = wrap(yaw - this.yaw); this.m.shove = { x: l ? dx / l * v : 0, z: l ? dz / l * v : 0, yaw: clamp(e * 2.5, -.9, .9) }; return l + Math.abs(e) * .3; }
  *settle(at, tol = .07, max = 5) { let t = 0; this.held = true; for (;;) { const [x, z, yaw] = at(); if (this.slide(x, z, yaw) < tol || t > max) break; yield .05; t += .05 } this.m.shove = null; this.held = false; }

  // ---- moving ----
  steer(dt) {
    const m = this.m, N = this.nav; if (this.b.script || this.held || this.duel) { if (!this.b.script || !this.m.isDown) this.ease(dt); return }
    if (!N) { m.targetSpeed = 0; m.turn = 0; this.ease(dt); return }
    if (m.plan) return;
    if (N.f) { const p = N.f(); if (!p) { this.nav = null; return } N.to = p; if (N.route.length === 0 && this.soc.side(p[0], p[1]) !== this.soc.side(this.x, this.z) && Math.abs(this.x - creekX(this.z)) > 7) N.route = this.soc.route(this, p, false).slice(0, -1); }
    const goal = N.route.length ? N.route[0] : N.to, last = N.route.length <= 1 && goal === (N.route[0] || N.to) && (!N.route.length || N.route.length === 1 && !N.f), dx = goal[0] - this.x, dz = goal[1] - this.z, D = Math.hypot(dx, dz);
    if (N.route.length > (N.f ? 0 : 1) && D < 2.2 + m.speed * .5) { N.route.shift(); return }
    const speed = typeof N.speed === 'function' ? N.speed(D) : N.speed; if (last && D < N.near + m.speed * m.speed / 5) { if (N.f && N.stay) { m.targetSpeed = 0; m.turn = 0; return } if (D < N.near || m.speed < .3) { this.nav = null; m.targetSpeed = 0; m.turn = 0; return } }
    const want = Math.atan2(-dz, dx); this.sense -= dt; if (this.sense <= 0) { this.sense = m.speed > 3 ? .09 : .16; this.bias = this.soc.clearWay(this, want, D) }
    const e = wrap(want + (this.bias || 0) - m.yaw); m.turn = clamp(e * 2.4, -1, 1); const slow = Math.abs(e) > 1.3 ? .35 : Math.abs(e) > .7 ? .62 : 1; m.targetSpeed = Math.min(speed * (speed > 2.2 ? Math.max(.55, slow) : slow), last ? Math.max(.5, Math.sqrt(2 * 1.5 * Math.max(0, D - N.near * .6))) : 99);
    this.logs(); this.ease(dt);
  }
  logs() { const m = this.m; if (m.plan || m.speed < .55) return; const c = Math.cos(m.yaw), s = -Math.sin(m.yaw), run = m.speed > 2.4, far = run ? m.speed * 1.0 + 2.2 : 1.9; for (let d = run ? 2.2 : 1.1; d < far; d += .16) { const x = this.x + c * d, z = this.z + s * d, h = this.soc.map.logAt(x, z); if (h > .08) { m.jump(h + .08, d + .12); return } } }
  // trunks and other deer are solid
  ease(dt) {
    const m = this.m, c = Math.cos(m.yaw), s = -Math.sin(m.yaw), z0 = m.size; for (const [d, r] of [[.42 * z0, .17], [.06 * z0, .17], [-.30 * z0, .19]]) { const x = this.x + c * d, z = this.z + s * d; for (const t of this.near || []) { const R = t.r + r * z0, dx = x - t.x, dz = z - t.z, l = Math.hypot(dx, dz); if (l < R && l > .001 && t !== this.b.rubbing) { const k = Math.min(R - l, (.35 + m.speed * .5) * dt) / l; m.x += dx * k / z0; m.z += dz * k / z0 } } }
    if (!this.duel && !this.held) for (const o of this.soc.deer) if (o !== this && o.leader !== this && this.leader !== o) { const dx = this.x - o.x, dz = this.z - o.z, l = Math.hypot(dx, dz), R = .62 * (z0 + o.m.size) * .5 + .16; if (l < R && l > .001 && !m.isDown) { const k = Math.min(R - l, (m.speed > .3 ? .5 : .10) * dt) / l; m.x += dx * k / z0; m.z += dz * k / z0 } }
  }
  update(dt) {
    this.wait -= dt; let n = 0; while (this.wait <= 0 && n++ < 20) { if (!this.life) this.live(this.start ? this.start(this) : idle(this)); const q = this.life, s = q.next(); if (q !== this.life) continue; if (s.done) { this.life = null; continue } this.wait += Math.max(.02, s.value || .1) }
    this.steer(dt); this.b.update(dt);
  }
}

// ---------- the herd ----------
export class DeerSociety {
  constructor({ map, groundAt, make, random = Math.random, onevent = () => {} }) { Object.assign(this, { map, groundAt, make, r: random, onevent, deer: [], duels: [], time: 0, season: null }); }
  rnd(a, b) { return a + (b - a) * this.r() }
  side(x, z) { return x > creekX(z) }
  add(spec) { const a = new Animal(this, spec, this.make(spec)); const [x, z, yaw = this.rnd(0, 6)] = this.free(spec.at); a.m.place(x, z, yaw); a.home ||= { x, z, r: 45 }; this.deer.push(a); return a; }
  free([x, z, yaw]) { for (let i = 0; i < 60; i++) { const q = i * .35, a = i * 2.4, X = x + Math.cos(a) * q, Z = z + Math.sin(a) * q; if (!this.map.near(X, Z, 1.1).length && !this.map.logAt(X, Z) && this.map.waterAt(X, Z) === null && this.deer.every(d => Math.hypot(d.x - X, d.z - Z) > 1.3)) return [X, Z, yaw]; } return [x, z, yaw]; }
  clear() { for (const d of this.deer) d.body.dispose?.(); this.deer = []; this.duels = []; }
  // over a bank the deer use the worn crossings; on a long way they use a trail when it is not much out of the way
  route(a, to, trails = true) {
    const from = [a.x, a.z], cross = [[creekX(62), 62], [creekX(-152), -152]], D = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]); if (D(from, to) < 14) return [to];
    let best, cost = 1e9; if (this.side(...from) === this.side(...to)) { best = [to]; cost = D(from, to) } else for (const c of cross) { const s = this.side(...from) ? 1 : -1, l = D(from, c) + D(c, to); if (l < cost) { cost = l; best = [[c[0] + s * 9, c[1] + 1], [c[0], c[1]], [c[0] - s * 9, c[1] - 1], to] } }
    if (trails && cost > 45) for (const t of this.map.trails) { let i = 0, j = 0; for (let k = 0; k < t.length; k++) { if (D(t[k], from) < D(t[i], from)) i = k; if (D(t[k], to) < D(t[j], to)) j = k } const via = t.slice(Math.min(i, j), Math.max(i, j) + 1), c = D(from, t[i]) + D(t[j], to) + via.length * 3 * .8; if (this.side(...from) !== this.side(...t[i]) || this.side(...to) !== this.side(...t[j])) continue; if (c < cost * 1.12) { cost = c; if (i > j) via.reverse(); best = [...via.filter((_, k) => k % 4 === 0), to] } }
    return best;
  }
  // look at a few headings either side and take the one that clears trunks and steep banks with the least turning
  clearWay(a, want, D) {
    const v = a.m.speed, L = clamp(v * 1.5 + 1.8, 2.4, 13), T = this.map.near(a.x, a.z, L + 1); a.near = T; const big = T.filter(t => t.r > .012), h0 = this.groundAt(a.x, a.z); let best = 0, low = 1e9;
    for (const o of v > 3 ? [0, .14, -.14, .3, -.3, .5, -.5, .8, -.8] : [0, .3, -.3, .6, -.6, 1, -1, 1.5, -1.5]) {
      const y = want + o, c = Math.cos(y), s = -Math.sin(y); let k = Math.abs(o) * .9 + Math.abs(wrap(y - a.m.yaw)) * .22 + Math.abs(o - (a.bias || 0)) * .25;
      for (const t of big) { const dx = t.x - a.x, dz = t.z - a.z, f = dx * c + dz * s; if (f < .1 || f > Math.min(L, D + .5)) continue; const n = Math.abs(dx * s - dz * c), R = t.r + .30 * a.m.size + (v > 3 ? .15 : 0); if (n < R) k += 3.4 * (1.15 - f / L); else if (n < R + .35) k += .5 * (1 - f / L) }
      for (const o2 of this.deer) if (o2 !== a && o2 !== a.after) { const dx = o2.x - a.x, dz = o2.z - a.z, f = dx * c + dz * s; if (f > .2 && f < Math.min(L, 6) && Math.abs(dx * s - dz * c) < .8) k += 1.6 * (1.1 - f / L) }
      const x = a.x + c * 2.2, z = a.z + s * 2.2, up = Math.abs(this.groundAt(x, z) - h0) / 2.2; if (up > .45) k += (up - .45) * 5; if (Math.abs(x) > HALF - 8 || Math.abs(z) > HALF - 8) k += 2; if (this.map.stands[0] && Math.hypot(a.x + c * 2 - this.map.stands[0].x, a.z + s * 2 - this.map.stands[0].z) < 2.4) k += 4;
      if (k < low) { low = k; best = o }
    } return best;
  }
  others(a, d, f = () => true) { return this.deer.filter(o => o !== a && dist(a, o) < d && f(o)).sort((p, q) => dist(a, p) - dist(a, q)); }
  spot(x, z, R) { for (let i = 0; i < 24; i++) { const q = this.rnd(0, TAU), l = Math.sqrt(this.r()) * R, X = clamp(x + Math.cos(q) * l, -235, 235), Z = clamp(z + Math.sin(q) * l, -235, 235); if (!this.map.near(X, Z, .9).length && this.map.waterAt(X, Z) === null && this.map.creekD(X, Z) > 5) return [X, Z] } return [x, z]; }

  // ---------- danger ----------
  alarm(a, from, why) {
    if (a.fleeing > 0 || a.fawn === 'new') return; a.fleeing = 14; const flag = a.r() < (a.buck ? .45 : .9);
    a.live(flee(a, from, flag)); if (flag || a.r() < .5) for (const o of this.others(a, 38)) if (!(o.fleeing > 0)) { const near = dist(a, o) < 24 || o.family === a.family; setLater(o, this.rnd(.15, .9), () => near && o.r() < .92 ? this.alarm(o, from) : !(o.fleeing > 0) && o.live(startle(o, a))); }
    this.onevent('alarm', a);
  }
  watch(dt, who) {
    for (const a of this.deer) { a.fleeing = Math.max(0, (a.fleeing || 0) - dt); if (!who || a.fleeing > 0) continue; const d = Math.hypot(a.x - who.x, a.z - who.z), rut = a.lost ? .55 : 1, down = a.m.isDown ? .8 : 1, seen = (who.high ? .35 : 1) * (who.soft ?? 1) * rut * down * (who.speed > 3 ? 48 : who.speed > 1.2 ? 30 : who.speed > .3 ? 19 : 9);   // a deer sees movement; a person who stands still or sits up high is easy to miss
      a.wary = clamp(a.wary + (d < seen ? dt * (1 + 2 * (1 - d / seen)) * .45 : -dt * .12), 0, 1.2); if (d < seen * .33 || a.wary >= 1) { a.wary = .3; this.alarm(a, who) } else if (a.wary > .42 && !(a.eyed > this.time)) { a.eyed = this.time + 9; if (!a.duel) a.live(stare(a, who)) } }
  }

  // ---------- a hunter's call ----------
  // soc.called({ id, x, z, secs, wind, high }) -> { near, over } and, as each deer makes up its mind, onanswer(deer, 'come' | 'look' | 'off' | 'run').    wind: [x, z] the way the air moves; high: called from a stand
  // CALLS below says who answers what, and when. Calling again and again, or calling when a deer is already close and looking, gives the hunter away.
  called({ id, x, z, secs = 1, wind = [0, 1], high = false }, onanswer = () => {}) {
    const C = CALLS[id], n = { fall: 0, prerut: 1, rut: 2 }[this.season?.id]; if (!C || n === undefined) return { near: 0, over: false }; const T = this.time, at = { x, z, wind };
    this.noise = Math.max(0, (this.noise || 0) - (T - (this.noiseAt ?? T)) / 55) + C.noise; this.noiseAt = T; const over = this.noise > 2.2; let near = 0;
    for (const a of this.deer) {
      const d = Math.hypot(a.x - x, a.z - z); if (d > C.far || a.fawn === 'new' || a.duel || a.struck) continue; near++; const wait = secs * .55 + d / 343 + this.rnd(.4, 2.6), away = 1 - .55 * d / C.far;
      if (a.fleeing > 0) { if (C.calms && d < 110 && this.r() < .6) setLater(a, wait, () => { if (a.struck) return; a.fleeing = 0; a.wary = .15; a.live(settled(a, at)); onanswer(a, 'look') }); continue }
      const who = !a.buck ? 'doe' : a.strength >= 7 ? 'big' : a.grown ? 'buck' : 'young', [come, off] = [C.come[who][n], (C.off[who] || [0, 0, 0])[n]];
      let yes = come * away * (a.m.isDown ? .7 : 1) * (a.fooled > T ? .3 : 1), no = off * away; if (over) { yes *= .35; no += .35 } if (a.wise > T) { yes *= .2; no += .25 }
      const close = a.coming && d < 45; if (close) { if (C.noise > .4) { yes = 0; no = .55 } else yes = Math.max(yes, .55) } else if (d < 22 && !high) { yes *= .5; no += .3 }      // near enough to look straight at whoever is making it
      const u = this.r(), act = u < yes ? (a.tending && !C.angers ? 'look' : 'come') : u < yes + no ? (this.r() < (d < 40 ? .6 : .25) ? 'run' : 'off') : this.r() < .7 * away ? 'look' : null; if (!act) continue;
      setLater(a, wait, () => { if (a.fleeing > 0 || a.duel || a.struck) return; if (act === 'come') a.live(answer(a, at, C)); else if (act === 'look') { if (a.coming) return; a.live(listen(a, at)) } else { a.wise = this.time + 150; if (act === 'run') this.alarm(a, at); else a.live(leery(a, at)) } onanswer(a, act) });
    }
    return { near, over };
  }

  // ---------- two bucks head to head ----------
  startDuel(a, b, hard) { if (a.duel || b.duel || a.m.isDown || b.m.isDown) return null; const d = { a, b, hard, t: 0, stage: 'meet', push: 0, pv: 0, turn: 0, tv: 0, want: 0, next: 0, last: hard ? this.rnd(16, 26) : this.rnd(14, 24) }; for (const q of [a, b]) { q.live(dueling(q)); q.duel = d; q.b.stop() } const w = (hard ? a.strength + a.rnd(-1, 1) : a.strength + a.rnd(-2, 2)) - b.strength; d.win = w > 0 ? a : b; d.lose = w > 0 ? b : a; this.duels.push(d); return d; }
  endDuel(d) { if (d.done) return; d.done = true; for (const q of [d.a, d.b]) { q.duel = null; q.m.shove = null } this.duels = this.duels.filter(x => x !== d); }
  duelStep(d, dt) {
    const { a, b, hard } = d; d.t += dt; if (a.b.busy || b.b.busy) { d.t = 0; a.m.targetSpeed = b.m.targetSpeed = 0; return }
    const dx = b.x - a.x, dz = b.z - a.z, D = Math.hypot(dx, dz), ya = Math.atan2(-dz, dx), yb = Math.atan2(dz, -dx);
    if (d.stage === 'meet') {      // walk in with ears back, then turn to face
      for (const [q, y] of [[a, ya], [b, yb]]) { const e = wrap(y - q.yaw), go = D > 3.6; if (!d.set) q.b.pose(hard ? 'hard' : 'walk', 4); q.m.shove = null; q.m.turn = clamp(e * 2.4, -1, 1); q.m.targetSpeed = go ? (Math.abs(e) < .7 ? (hard ? 1.3 : 1) : .45) : Math.abs(e) > .14 ? .22 : 0 } d.set = true;
      if (hard && !d.wheezed && D < 7) { d.wheezed = true; a.b.utter('wheeze') } if (D < 3.7 && a.m.speed < .3 && b.m.speed < .3 && Math.abs(wrap(ya - a.yaw)) < .3 && Math.abs(wrap(yb - b.yaw)) < .3) { d.stage = 'lower'; d.t = 0; for (const q of [a, b]) { q.m.targetSpeed = q.m.turn = 0; q.b.pose('square', 6) } d.x = (a.x + b.x) / 2; d.z = (a.z + b.z) / 2; d.yaw = ya; d.gap = D } else if (d.t > 22) this.endDuel(d); return;
    }
    // where the brow points of each buck reach, measured on the living skeleton, so the racks meet whatever the size of the deer
    const reach = q => { const h = q.m.b.head.matrixWorld.elements, lx = .10, ly = q.points >= 8 ? .19 : .13; const X = h[0] * lx + h[4] * ly + h[12], Z = h[2] * lx + h[6] * ly + h[14]; return clamp((X - q.x) * Math.cos(q.yaw) - (Z - q.z) * Math.sin(q.yaw), .5, 1.6) };
    if (d.stage === 'lower') { d.close = Math.min(1, (d.close || 0) + dt / (hard ? .9 : 1.7)); if (d.t > .5) d.stage = d.close >= 1 ? 'push' : 'lower'; if (d.stage === 'push') { d.t = 0; this.onevent('clash', a, hard ? 1 : .5); d.pv = 0 } }
    if (d.stage === 'push') { d.next -= dt; if (d.next <= 0) { d.next = this.rnd(.5, 1.5); const lean = d.t > d.last * .7 ? (d.win === a ? .5 : -.5) : 0; d.want = clamp(this.rnd(-1, 1) * (hard ? .5 : .2) + lean * (hard ? .8 : .4), -.62, .62); d.wt = this.rnd(-1, 1) * (hard ? .42 : .16); for (const [q, s] of [[a, 1], [b, -1]]) q.b.aim({ tilt: s * this.rnd(-.32, .32), yaw: this.rnd(-.16, .16), n1: POSE.square.n1 + this.rnd(-.07, .09), hd: POSE.square.hd + this.rnd(-.08, .1) }, hard ? 8 : 5); if (this.r() < (hard ? .8 : .5)) this.onevent('clash', this.r() < .5 ? a : b, hard ? this.rnd(.5, 1) : this.rnd(.2, .5)); if (this.r() < .2) (d.win).b.utter('grunt') }
      d.pv += ((d.want - d.pv) * 5) * dt; d.tv += ((d.wt || 0) - d.tv) * 3 * dt; d.x += Math.cos(d.yaw) * d.pv * dt; d.z -= Math.sin(d.yaw) * d.pv * dt; d.yaw += d.tv * dt;
      for (const t of this.map.near(d.x, d.z, 2.6)) { const ex = d.x - t.x, ez = d.z - t.z, l = Math.hypot(ex, ez) || 1; d.x += ex / l * dt * .5; d.z += ez / l * dt * .5 }     // edge away from trunks
      if (d.t > d.last) { this.endDuel(d); d.win.live(won(d.win, d.lose, hard)); d.lose.live(lost(d.lose, d.win, hard)); return } }
    const k = d.stage === 'push' ? 1 : d.close * d.close * (3 - 2 * d.close), ra = reach(a), rb = reach(b), slack = (1 - k) * Math.max(0, d.gap - ra - rb) / 2, c = Math.cos(d.yaw), s = -Math.sin(d.yaw), top = hard ? .85 : .6;
    a.slide(d.x - c * (ra + slack), d.z - s * (ra + slack), d.yaw, 3, top); b.slide(d.x + c * (rb + slack), d.z + s * (rb + slack), d.yaw + Math.PI, 3, top);
    d.miss = Math.hypot(a.x + c * ra - (b.x - c * rb), a.z + s * ra - (b.z - s * rb));
  }

  // ---------- bucks and rank ----------
  rank(dt) {
    this.tick = (this.tick || 0) - dt; if (this.tick > 0) return; this.tick = .5; const S = this.season; if (!S || S.peace) return;
    for (const a of this.deer) { if (!a.buck || a.duel || a.fleeing > 0 || a.yielding > this.time || a.m.isDown) continue;
      for (const o of this.others(a, 15, o => o.buck && !o.duel && !(o.yielding > this.time) && o.strength > a.strength)) { const gap = o.strength - a.strength;
        if (S.fights && gap <= 1.6 && a.grown && !(a.fought > this.time) && !(o.fought > this.time) && !o.m.isDown) { a.fought = this.time + 90; o.fought = this.time + 60; this.startDuel(o, a, true); break }
        if (dist(a, o) < (o.tending ? 15 : 9)) { a.yielding = this.time + 12; a.live(giveWay(a, o)); if (!o.m.isDown && !o.b.script && (o.tending || o.r() < .5) && !(o.driving > this.time)) { o.driving = this.time + 10; const was = o.life; o.live(runOff(o, a)); } break } } }
  }
  update(dt, person = null) {
    this.time += dt; if (this.later) { this.later = this.later.filter(l => { if ((l.t -= dt) > 0) return true; l.f(); return false }) }
    this.watch(dt, person); this.rank(dt); for (const d of [...this.duels]) this.duelStep(d, dt);
    for (const a of this.deer) { a.lag = (a.lag || 0) + dt; if ((a.skip = (a.skip || 0) - 1) <= 0 || a.duel) { a.update(Math.min(.1, a.lag)); a.lag = 0; a.skip = a.every || 1 } }
    this.season?.tick?.(this, dt);
  }
  setSeason(id) { this.clear(); const S = SEASONS[id]; this.season = { ...S, id }; this.later = []; this.noise = 0; this.noiseAt = undefined; S.cast(this); for (const a of this.deer) { a.near = this.map.near(a.x, a.z, 4) } return this.season; }
}
function setLater(a, t, f) { (a.soc.later ||= []).push({ t, f: () => a.soc.deer.includes(a) && f() }) }

// ================= what deer do =================
function* idle(a) { for (;;) { yield* feed(a, a.rnd(15, 30)) } }
function* dueling(a) { a.say(a.duel?.hard ? 'Fighting a rival' : 'Sparring'); while (a.duel) yield .3 }
function* feed(a, secs) { const end = a.soc.time + secs; while (a.soc.time < end) { a.say('Feeding'); yield* a.act('graze', Math.min(end - a.soc.time, a.rnd(9, 18))); if (a.r() < .22) { a.say('Grooming'); yield* a.act('groom', 5) } else if (a.r() < .15) { a.say('Checking for danger'); yield* a.calm(); a.b.pose('wary', 9, { yaw: a.rnd(-.8, .8) }); yield a.rnd(1.5, 3.5) } } yield* a.calm(); }
function* rest(a, secs) { a.say('Bedded, chewing cud'); yield* a.act('bed', secs); yield* a.calm(); }
function* flee(a, from, flag) {
  a.say('Running from danger'); if (a.m.isDown) { a.b.haste = 1.9 } yield* a.calm(); if (a.r() < .7) a.b.utter('snort'); const base = Math.atan2(a.z - from.z, a.x - from.x); let best, q = -1e9; for (let i = 0; i < 9; i++) { const t = base + a.rnd(-.8, .8), l = a.rnd(55, 90), x = clamp(a.x + Math.cos(t) * l, -225, 225), z = clamp(a.z + Math.sin(t) * l, -225, 225), s = (a.soc.map.zoneAt(x, z) === 'bedding' ? 25 : /plot/.test(a.soc.map.zoneAt(x, z)) ? -40 : 0) + Math.hypot(x - from.x, z - from.z) - (a.soc.side(x, z) !== a.soc.side(a.x, a.z) ? 60 : 0); if (s > q) { q = s; best = [x, z] } }
  const L = a.leader && a.leader.fleeing > 0 && a.leader.away ? [a.leader.away[0] + a.rnd(-6, 6), a.leader.away[1] + a.rnd(-6, 6)] : best; a.away = L; const at = a.soc.time + a.rnd(1.2, 2.4); let hop = at; yield* (function* () { const g = a.go(L, { speed: a.rnd(8, 9.5) * (a.preg > .5 ? .8 : 1), near: 4, pose: flag ? 'flag' : 'clamp', max: 16, trails: false }); for (const w of g) { if (a.soc.time > hop && !a.m.plan && a.m.speed > 6) { hop = a.soc.time + a.rnd(1, 2.2); a.m.jump(a.rnd(.4, .75)) } yield Math.min(w, .15) } })();
  a.b.pose('wary', 5, { tail: .3 }); a.say('Looking back'); yield* a.face(from, .5); yield a.rnd(5, 9); }
function* startle(a, o) { a.say('Alert'); yield* a.calm(); yield* a.face(o, .5); a.b.pose('wary', 11, { tail: .3 }); yield a.rnd(3, 6) }
function* stare(a, who) { a.say('Has noticed something'); if (a.m.isDown) { yield 2; return } yield* a.calm(); yield* a.face(who, .4); a.b.pose('wary', 11, { tail: .25, n1: .30, hd: -.34 }); yield 1.5; if (a.r() < .6) { a.b.start('stomp'); yield 4.5 } else yield 2.5; yield* a.calm(); }

// ---- answering a hunter's call ----
// Who comes to each call, as a chance close by, for [fall, before the rut, rut]. big: the bucks at the top of the order. buck: grown ones below them. young: the fork and the spike. off: the chance it drives them away instead.
// far: metres it carries. noise: how much one use adds to "somebody is calling too much" (it fades in a minute or two). angers: a buck will leave his doe for it. calms: settles deer that are running.
// The order follows what hunters and the Texas rattling studies report: soft grunts any time, estrus bleats and hard rattling around the rut, the wheeze only for a buck that thinks he is in charge. The numbers are choices for the game.
export const CALLS = {
  contact: { far: 140, noise: .30, come: { big: [.25, .50, .50], buck: [.35, .60, .50], young: [.45, .50, .35], doe: [.08, .08, .05] }, off: {} },
  tending: { far: 150, noise: .50, hot: true, come: { big: [.05, .40, .80], buck: [.05, .40, .65], young: [.05, .25, .30], doe: [0, 0, 0] }, off: { doe: [.15, .20, .30], young: [.15, .10, .20], buck: [.10, 0, 0] } },
  roar: { far: 190, noise: .90, hot: true, angers: true, come: { big: [0, .15, .75], buck: [0, .05, .30], young: [0, 0, .05], doe: [0, 0, 0] }, off: { big: [.35, .30, 0], buck: [.55, .50, .35], young: [.70, .70, .65], doe: [.50, .50, .45] } },
  doe: { far: 130, noise: .25, come: { big: [.15, .45, .55], buck: [.25, .50, .60], young: [.30, .50, .55], doe: [.50, .45, .35] }, off: {} },
  fawn: { far: 130, noise: .30, come: { big: [0, 0, 0], buck: [.03, .03, .03], young: [.05, .05, .05], doe: [.70, .60, .45] }, off: {} },
  bleat: { far: 140, noise: .25, calms: true, come: { big: [.15, .45, .60], buck: [.25, .50, .65], young: [.30, .50, .55], doe: [.40, .35, .30] }, off: {} },
  estrus: { far: 170, noise: .50, come: { big: [.05, .55, .90], buck: [.05, .55, .85], young: [.10, .50, .60], doe: [.05, .05, .05] }, off: { doe: [.10, .05, .05], big: [.10, 0, 0] } },
  spar: { far: 200, noise: .50, come: { big: [.40, .45, .30], buck: [.55, .55, .35], young: [.60, .50, .30], doe: [.05, .05, 0] }, off: {} },
  fight: { far: 300, noise: .80, hot: true, angers: true, come: { big: [.05, .60, .85], buck: [.05, .60, .65], young: [.05, .35, .25], doe: [0, 0, 0] }, off: { big: [.25, 0, 0], buck: [.40, .05, .05], young: [.50, .20, .35], doe: [.35, .25, .25] } },
  threat: { far: 110, noise: .70, hot: true, angers: true, come: { big: [0, .35, .80], buck: [0, .10, .20], young: [0, 0, 0], doe: [0, 0, 0] }, off: { big: [.30, .10, 0], buck: [.50, .55, .55], young: [.80, .85, .85], doe: [.40, .40, .40] } },
  snort: { far: 150, noise: .40, calms: true, come: { big: [0, 0, 0], buck: [0, 0, 0], young: [0, 0, 0], doe: [0, 0, 0] }, off: { big: [.35, .35, .30], buck: [.40, .40, .35], young: [.50, .50, .45], doe: [.50, .50, .50] } },
};
function* listen(a, at) { a.say('Heard a call'); if (a.m.isDown) { yield a.rnd(2, 4); return } yield* a.calm(); yield* a.face(at, .5); a.b.pose('wary', 8, { tail: .1 }); yield a.rnd(3, 6) }
function* settled(a, at) { a.say('Stopped to listen'); yield* a.calm(); yield* a.face(at, .5); a.b.pose('wary', 8, { tail: .2 }); yield a.rnd(6, 10) }
function* leery(a, at) { a.say('Does not trust that call'); yield* a.calm(); yield* a.face(at, .5); a.b.pose('wary', 11, { tail: .3, n1: .28, hd: -.3 }); yield a.rnd(1.2, 2.4); if (a.r() < .4) { a.b.start('stomp'); yield 3; yield* a.calm() } const t = Math.atan2(a.z - at.z, a.x - at.x) + a.rnd(-.5, .5), l = a.rnd(35, 55); a.say('Slipping away'); yield* a.go(a.soc.spot(clamp(a.x + Math.cos(t) * l, -225, 225), clamp(a.z + Math.sin(t) * l, -225, 225), 5), { speed: a.rnd(2, 3), near: 3, pose: 'meek', max: 22, trails: false }); a.b.pose('wary', 5); yield a.rnd(3, 6) }
// Comes in with the wind in its nose when it can: aims for a spot short of the caller on the downwind side, stops to look, comes closer once, and leaves when it finds nobody there.
function* answer(a, at, C) {
  a.coming = at; const hot = C.hot && a.buck, S = a.soc, d0 = Math.hypot(a.x - at.x, a.z - at.z), wind = Math.atan2(at.wind[1], at.wind[0]); a.say(hot ? 'Coming to a rival' : 'Coming to a call'); yield* a.calm(); yield* a.face(at, .4); a.b.pose('wary', 8, { tail: .1 }); yield a.rnd(1, 3); if (a.buck && a.r() < .45) a.b.utter('grunt');
  const short = r => { const t = Math.atan2(a.z - at.z, a.x - at.x), u = t + clamp(wrap(wind - t), -1, 1) * .6; return S.spot(clamp(at.x + Math.cos(u) * r, -230, 230), clamp(at.z + Math.sin(u) * r, -230, 230), 3) }, look = function* (secs) { yield* a.calm(); yield* a.face(at, .3); a.b.pose(hot ? 'hard' : 'wary', 7); a.say('Looking for the caller'); yield secs };
  const speed = hot ? D => D > 25 ? 3 : 1.6 : D => D > 40 ? 1.9 : 1.2; if (d0 > 42) { yield* a.go(short(a.rnd(30, 40)), { speed, near: 2.5, pose: hot ? 'low' : 'walk', max: 110 }); yield* look(a.rnd(4, 8)); a.say(hot ? 'Coming to a rival' : 'Coming to a call') }
  if (Math.hypot(a.x - at.x, a.z - at.z) > 20) { yield* a.go(short(a.rnd(14, 20)), { speed: 1.05, near: 2, pose: hot ? 'hard' : 'walk', max: 40, trails: false }); if (a.buck && a.r() < .6) a.b.utter('grunt') } yield* look(a.rnd(6, 11)); a.fooled = S.time + 150; a.say('Nobody there, moving on'); a.b.pose('walk', 4); yield .6; const t = Math.atan2(a.z - at.z, a.x - at.x); yield* a.go(S.spot(clamp(a.x + Math.cos(t) * 30, -225, 225), clamp(a.z + Math.sin(t) * 30, -225, 225), 6), { speed: 1.2, near: 3, max: 30 }) }

// ---- does ----
const RESTING = { midday: 1 };
export function* matriarch(a) {            // the oldest doe decides when and where the family goes
  for (;;) { const S = a.soc, rests = S.clock === 'midday' && S.season.id !== 'rut'; yield* feed(a, a.rnd(35, 70)); if (rests || a.r() < .22) { a.say('Leading the family to bed'); yield* a.go(S.spot(a.home.x, a.home.z, a.home.r * .6), { speed: 1.05 }); yield* rest(a, a.rnd(50, 90)) } else { a.say('Leading the family'); a.b.pose('wary'); yield 1; yield* a.go(S.spot(a.home.x, a.home.z, a.home.r), { speed: 1.1 }) } } }
export function* kin(a) {                   // stay close to the leader, spread out while feeding, go when she goes
  const L = a.leader, S = a.soc; a.slot ||= [a.rnd(-6, -2), a.rnd(-5, 5)]; for (;;) { if (!L || !S.deer.includes(L)) { yield* feed(a, 20); continue }
    const d = dist(a, L), moving = !!L.nav && !L.b.script; if (d > 10 || moving && d > 3.5) { a.say(a.sex === 'buck' ? 'Moving with the group' : 'Following her family'); yield* a.go(() => { const c = Math.cos(L.yaw), s = -Math.sin(L.yaw), [f, n] = a.slot; return [L.x + c * f - s * n, L.z + s * f + c * n] }, { speed: D => D > 14 ? 2.6 : D > 6 ? 1.45 : Math.max(.7, L.m.speed || 1), near: 1.6, max: 25 }); a.slot = [a.rnd(-6, 3), a.rnd(-6, 6)]; if (!a.buck && a.r() < .2) a.b.utter('contact') }
    else if (L.m.isDown) { a.say('Bedded with the group'); yield* a.act('bed', 4); while (L.m.isDown && d < 14) yield 2; yield* a.calm() } else { a.say('Feeding'); yield* a.act('graze', a.rnd(5, 9)); if (a.r() < .12) { a.say('Grooming'); yield* a.act('groom', 5) } } } }
export function* youngster(a) {             // a fawn on its feet: beside its mother, nursing, and short crazy runs
  const M = a.leader, S = a.soc; a.slot = [a.rnd(-1.4, .2), (a.r() < .5 ? -1 : 1) * a.rnd(1.1, 1.8)]; for (;;) {
    if (dist(a, M) > 4.5) { a.say('Following its mother'); yield* a.go(() => { const c = Math.cos(M.yaw), s = -Math.sin(M.yaw), [f, n] = a.slot; return [M.x + c * f - s * n, M.z + s * f + c * n] }, { speed: D => D > 9 ? 3.4 : D > 3 ? 1.8 : 1.0, near: .8, max: 20 }) }
    const u = a.r(); if (a.milk && u < .3 && !(a.full > S.time) && !M.m.isDown && !M.nav && M.still) { yield* nurse(a, M); a.full = S.time + 35 } else if (a.play && u < .46 && !M.m.isDown) { a.say('Playing'); const n = 2 + Math.floor(a.r() * 3); for (let i = 0; i < n; i++) { yield* a.go(S.spot(M.x, M.z, 13), { speed: a.rnd(4.5, 6.5), near: 1.5, pose: 'flag', max: 6, trails: false }); if (a.r() < .5) a.m.jump(.4) } } else if (M.m.isDown) { a.say('Bedded by its mother'); yield* a.act('bed', 5); while (M.m.isDown) yield 2; yield* a.calm() } else { a.say('Nibbling'); yield* a.act('graze', a.rnd(5, 10)) } } }
function* nurse(a, M) {                     // stands along her side facing back, nose up to the udder, tail going
  const z = M.m.size, side = a.r() < .5 ? 1 : -1, reach = .44 * a.m.size / .5, spot = () => { const c = Math.cos(M.yaw), s = -Math.sin(M.yaw), P = (f, n) => [M.x + c * f * z - s * n * z, M.z + s * f * z + c * n * z], u = P(-.26, side * .06), out = P(-.26 + reach * .62 / z, side * (.06 + reach * .80 / z)); return [...out, Math.atan2(-(u[1] - out[1]), u[0] - out[0])] };
  a.say('Going to nurse'); yield* a.go(() => { const p = spot(); return [p[0], p[1]] }, { speed: 1.2, near: .6, max: 9 }); if (!M.still || dist(a, M) > 1.6) return; M.held = true; const was = M.life; M.live(standFor(M, a)); yield* a.settle(spot); a.say('Nursing'); a.b.pose('walk', 6, { busy: 1, n1: -.10, n2: .02, n3: .10, hd: .42, wave: 1, tail: .5, dropF: .02 });
  for (let i = 0; i < 14; i++) { if (!M.still || M.fleeing > 0) break; a.b.aim({ n1: i % 2 ? .02 : -.12, open: .2 }, 9); yield a.r() < .3 ? .35 : .75 } a.nursed = true; a.b.pose('walk', 5); yield .5; }
function* standFor(M, f) { M.held = false; M.say('Nursing her fawn'); yield* M.calm(); M.b.pose('walk', 4, { busy: 1, earB: .2 }); f.nursed = false; let t = 0; while (!f.nursed && t < 16) { if (t > 3 && Math.floor(t) % 6 === 0) { const s = Math.sign(wrap(Math.atan2(-(f.z - M.z), f.x - M.x) - M.yaw)) || 1; M.b.aim({ yaw: s * 2.2, n1: -.35, n2: -.2, hd: -.05 }, 4); M.b.mouth('groom') } yield 1; t += 1 } M.b.pose('walk', 4); yield .6; }
export function* hiddenFawn(a) { a.say('Hiding, lying still'); yield* a.act('bed', 3); while (!a.called) yield .5; a.called = false; yield* a.calm(); const M = a.leader; yield 1; for (let i = 0; i < 2; i++) if (dist(a, M) < 9) { yield* nurse(a, M); yield* a.act('graze', 3) } a.say('Going back to hide'); yield* a.calm(); yield* a.go([a.home.x, a.home.z], { speed: 1.2, near: .8, max: 10 }); yield* hiddenFawn(a); }
export function* newMother(a) {             // feeds a little way off, comes back to nurse, and lets no other deer near
  const F = a.fawns, S = a.soc; for (;;) { const f = F[0]; const bad = S.others(f, 26, o => o.family !== 'new' && o.fawn !== 'new' && !(o.fleeing > 0) && !(o.yielding > S.time))[0]; if (bad && dist(a, bad) < 40) { yield* sendOff(a, bad, 'Driving a deer away from her fawn'); continue }
    if (!a.fed || S.time - a.fed > 45) { a.say('Going back to her fawn'); yield* a.go([f.x + 1.2, f.z + .8], { near: 1.3 }); a.b.utter('contact'); a.say('Calling her fawn'); yield 1.5; for (const q of F) q.called = true; yield* wait(a, 34); a.fed = S.time } else { a.say('Feeding near her hidden fawn'); if (dist(a, f) < 12) { const p = S.spot(f.x, f.z, 24); yield* a.go(p, { speed: 1.1 }) } yield* a.act('graze', a.rnd(6, 10)) } } }
function* wait(a, t) { yield* a.calm(); const end = a.soc.time + t; while (a.soc.time < end) { yield 1; if (a.life && a.soc.time > end) break } }
export function* sendOff(a, o, text) {      // ears back, a rush, a strike with the front feet
  a.say(text); yield* a.go(() => [o.x, o.z], { speed: D => D > 7 ? 2.2 : 1.2, near: 3.2, pose: 'hard', max: 14 }); if (dist(a, o) > 9) return; yield* a.face(o, .3); a.b.pose('hard', 8); yield .7; o.yielding = a.soc.time + 25; o.live(giveWay(o, a, 30)); a.b.pose('low', 9, { earB: 1 }); yield* a.go(() => [o.x, o.z], { speed: 3.6, near: 2.4, pose: 'hard', max: 3.2 }); a.b.pose('hard', 6); if (a.still) { a.m.stomp('LF') } yield 1.6; a.b.pose('wary', 4); yield 2; }
export function* aloneDoe(a) { for (;;) { const o = a.soc.others(a, 13, o => !(o.yielding > a.soc.time) && !(o.fleeing > 0))[0]; if (o && a.preg > .8) { yield* sendOff(a, o, 'Heavy with fawns, wants to be alone'); continue } a.say(a.preg > .8 ? 'Close to fawning, off by herself' : 'Feeding'); yield* a.act('graze', a.rnd(8, 14)); if (a.r() < .3) { yield* a.calm(); a.say('Resting her heavy belly'); yield* a.act('bed', a.rnd(25, 45)); yield* a.calm() } else if (a.r() < .5) { yield* a.calm(); yield* a.go(a.soc.spot(a.home.x, a.home.z, 18), { speed: .85 }) } } }
export function* courted(a) {               // in heat: small moves inside a small place, up and down, the buck a few steps behind
  const S = a.soc; for (;;) { a.say('In heat, with her buck'); yield* a.act('graze', a.rnd(8, 14)); yield* a.calm(); if (a.r() < .35) { a.b.pose('walk', 4, { arch: .10, tail: .7, dropH: .06 }); yield 2.2; a.scent = S.time; a.b.pose('walk'); yield .6 } if (a.r() < .3) { yield* rest(a, a.rnd(18, 32)) } else { a.b.pose('wary', 6, { yaw: 2.2 }); yield 1.4; yield* a.go(S.spot(a.home.x, a.home.z, 17), { speed: a.rnd(1, 1.6), trails: false }) } } }
export function* dodging(a) {               // not ready yet: runs when he closes in, stops, looks back
  const S = a.soc; for (;;) { const o = S.others(a, 9, o => o.buck && o.after === a)[0]; if (o) { a.say('Running from a chasing buck'); const t = Math.atan2(a.z - o.z, a.x - o.x) + a.rnd(-.9, .9), l = a.rnd(22, 38); let x = a.x + Math.cos(t) * l, z = a.z + Math.sin(t) * l; if (Math.hypot(x - a.home.x, z - a.home.z) > a.home.r) { const h = Math.atan2(a.home.z - a.z, a.home.x - a.x) + a.rnd(-.8, .8); x = a.x + Math.cos(h) * l; z = a.z + Math.sin(h) * l } yield* a.go(S.spot(x, z, 4), { speed: a.rnd(5, 6.6), near: 2.5, pose: a.r() < .5 ? 'clamp' : 'walk', max: 9, trails: false }); a.b.pose('wary', 7, { yaw: a.r() < .5 ? 2.3 : -2.3, tail: .4 }); a.say('Looking back at him'); yield a.rnd(1.2, 2.6) } else { a.say('Feeding, watching for bucks'); yield* a.act('graze', 3); yield* a.calm() } } }

// ---- bucks ----
export function* bachelor(a) { yield* kin(a) }
export function* bachelorLead(a) { for (;;) { yield* feed(a, a.rnd(30, 55)); if (a.soc.clock === 'midday' || a.r() < .3) yield* rest(a, a.rnd(40, 70)); a.say('Leading the bachelor group'); yield* a.go(a.soc.spot(a.home.x, a.home.z, a.home.r), { speed: 1.1 }) } }
function* giveWay(a, o, far = 22) { a.say('Giving way to ' + (o.buck ? 'a bigger buck' : 'a doe')); yield* a.calm(); const t = Math.atan2(a.z - o.z, a.x - o.x) + a.rnd(-.5, .5), l = far + a.rnd(0, 8); yield* a.go(a.soc.spot(clamp(a.x + Math.cos(t) * l, -225, 225), clamp(a.z + Math.sin(t) * l, -225, 225), 4), { speed: a.rnd(2.6, 4.2), near: 3, pose: 'meek', max: 10, trails: false }); a.b.pose('wary', 5); yield* a.face(o, .5); yield a.rnd(3, 6) }
function* runOff(a, o) { a.say('Running a rival off'); yield* a.calm(); a.b.pose('hard', 8); if (a.r() < .6) a.b.utter('wheeze'); yield .5; yield* a.go(() => [o.x, o.z], { speed: 4.6, near: 3, pose: 'low', max: 3.4, trails: false }); a.b.pose('hard', 5); a.b.utter('grunt'); yield 2.2; a.b.pose('walk') }
function* won(a, o, hard) { a.say(hard ? 'Won the fight' : 'Done sparring'); if (hard) { yield* a.go(() => [o.x, o.z], { speed: 6, near: 3, pose: 'low', max: 4.5, trails: false }); a.b.utter('wheeze'); a.b.pose('hard', 5); yield 4 } else { a.b.pose('walk', 4); yield 2 } }
function* lost(a, o, hard) { a.yielding = a.soc.time + (hard ? 40 : 6); if (hard) { a.say('Lost the fight, running'); const t = Math.atan2(a.z - o.z, a.x - o.x), l = a.rnd(38, 55); yield* a.go(a.soc.spot(clamp(a.x + Math.cos(t) * l, -225, 225), clamp(a.z + Math.sin(t) * l, -225, 225), 5), { speed: 7, near: 4, pose: 'clamp', max: 12, trails: false }); a.b.pose('meek', 4, { open: .25 }); a.say('Catching his breath'); yield* a.face(o, .5); yield a.rnd(8, 14); } else { a.say('Backing off'); a.b.pose('meek', 5); yield .8; yield* a.go(a.soc.spot(a.x, a.z, 9), { speed: 1.3, near: 2, max: 8 }) } }
export function* tend(a) {                  // stays with one doe, a few steps behind; everything else waits
  const S = a.soc, D = a.doe; for (;;) { a.after = D; a.tending = true; if (!D || !S.deer.includes(D)) { a.tending = false; yield* feed(a, 20); continue }
    const d = dist(a, D); if (d > 5.5) { a.say('Staying with his doe'); yield* a.go(() => [D.x - Math.cos(D.yaw) * 2.6, D.z + Math.sin(D.yaw) * 2.6], { speed: q => q > 12 ? 4.5 : q > 4 ? 1.9 : Math.max(.8, D.m.speed), near: 1.4, pose: 'low', max: 14, trails: false }); if (a.r() < .7) a.b.utter('tending') }
    else if (D.scent && S.time - D.scent < 12 && !(a.smelled === D.scent)) { a.smelled = D.scent; a.say('Checking her scent'); yield* a.go([D.x - Math.cos(D.yaw) * 1.4, D.z + Math.sin(D.yaw) * 1.4], { near: .7, max: 6 }); yield* a.act('curl', 8); yield* a.calm() }
    else if (D.m.isDown && a.r() < .4) { a.say('Lying down by his doe'); yield* a.act('bed', a.rnd(8, 14)); yield* a.calm() }
    else { a.say('Guarding his doe'); const riv = S.others(a, 45, o => o.buck)[0]; if (riv) { yield* a.face(riv, .4); a.b.pose(dist(a, riv) < 26 ? 'hard' : 'wary', 5); yield a.rnd(2, 4) } else { a.b.pose('low', 4); a.b.utter('tending'); yield a.rnd(1.5, 3) } a.b.pose('walk'); yield .5 } } }
export function* hover(a) {                 // the buck that did not get her: hangs back, circles, tries his luck
  const S = a.soc, D = a.doe; for (;;) { if (!D) { yield* feed(a, 20); continue } const t = Math.atan2(a.z - D.z, a.x - D.x) + a.rnd(.3, .9) * (a.turnway ||= a.r() < .5 ? 1 : -1), R = a.rnd(24, 34); a.say('Hanging back from a bigger buck and his doe'); yield* a.go(S.spot(D.x + Math.cos(t) * R, D.z + Math.sin(t) * R, 2), { speed: 1.3, max: 22, trails: false }); yield* a.face(D, .4); a.b.pose('wary', 5); yield a.rnd(3, 7); if (a.r() < .35) { a.say('Trying to slip in'); yield* a.go(() => [D.x, D.z], { speed: 1.9, near: 11, pose: 'low', max: 9, trails: false }); yield 1 } else if (a.r() < .4) { a.say('Feeding'); yield* a.act('graze', 7); yield* a.calm() } } }
export function* chase(a) {                 // pushes a doe that is not ready, nose out, grunting
  const S = a.soc, D = a.doe; for (let n = 0; ; n++) { a.after = D; if (!D || !S.deer.includes(D)) { yield* feed(a, 20); continue } a.say('Chasing a doe'); if (a.r() < .75) a.b.utter('tending'); yield* a.go(() => [D.x, D.z], { speed: q => q > 9 ? 6.2 : q > 5 ? 3.4 : 1.6, near: 3.2, pose: 'low', max: 10, trails: false }); if (n % 5 === 4) { a.say('Winded, checking her track'); a.b.pose('trail', 4, { open: .3 }); yield 2; yield* a.act('curl', 7); yield* a.calm() } else yield a.rnd(.3, 1.2) } }
export function* seek(a) {                  // covers ground inside his range: does, scrapes and rubs, one after another
  const S = a.soc, M = S.map, inHome = p => Math.hypot(p.x - a.home.x, p.z - a.home.z) < a.home.r * 1.15; let i = 0; for (;;) { const u = i++ === 0 && a.first ? a.first : a.r(); const pick = L => { const q = L.filter(inHome).sort((p, q) => dist(a, p) - dist(a, q)); return q.find(p => p !== a.last.sign && dist(a, p) > 3) || q[0] };
    if (u < .36) { const s = pick(M.scrapes); if (s) { a.last.sign = s; a.say('Going to a scrape'); yield* a.go([s.x, s.z], { speed: 1.5, near: 1.25, pose: 'trail' }); yield* a.face(s, .2); a.say('Freshening his scrape'); yield* a.act('scrape', 17); yield* a.calm(); continue } }
    if (u < .62) { const t = pick(M.rubs); if (t) { a.last.sign = t; a.say('Going to a rub'); yield* a.go([t.x, t.z], { speed: 1.4, near: 1.35, pose: 'low' }); yield* rubTree(a, t); continue } }
    const does = S.others(a, 160, o => !o.buck && !o.fawn && !S.deer.some(b => b.buck && b.tending && b.doe === o)); const D = does[Math.floor(a.r() * Math.min(3, does.length))]; if (D && S.season.id !== 'fall') { a.say('Looking for does'); yield* a.go(() => [D.x, D.z], { speed: 1.7, near: 6, pose: 'trail', max: 60 }); a.say('Checking a doe'); yield* a.go(() => [D.x, D.z], { speed: 1.2, near: 2.6, pose: 'low', max: 6, trails: false }); a.b.utter('tending'); if (D.life && !D.nav && !D.m.isDown && !D.duel && !(D.fleeing > 0) && dist(a, D) < 6) D.live(shiftAway(D, a)); yield 1; a.say('Testing her scent'); yield* a.act('curl', 8); yield* a.calm() }
    else { a.say('On the move'); yield* a.go(S.spot(a.home.x, a.home.z, a.home.r), { speed: 1.6 }) } } }
function* shiftAway(a, o) { a.say('Moving off from a buck'); yield* a.calm(); const t = Math.atan2(a.z - o.z, a.x - o.x) + a.rnd(-.6, .6); yield* a.go(a.soc.spot(a.x + Math.cos(t) * 9, a.z + Math.sin(t) * 9, 2), { speed: 2.4, near: 1.5, max: 6, trails: false }); a.b.pose('wary', 6); yield 2 }
export function* rubTree(a, t) { const reach = () => .89 * a.m.size, y = Math.atan2(-(t.z - a.z), t.x - a.x); yield* a.face(t, .2); a.b.rubbing = t; yield* a.settle(() => { const q = Math.atan2(-(t.z - a.z), t.x - a.x); return [t.x - Math.cos(q) * reach(), t.z + Math.sin(q) * reach(), q] }, .06, 6); a.say('Rubbing a tree'); yield* a.act('rub', 15); yield* a.calm(); a.b.rubbing = null; yield* backOff(a, .5) }
function* backOff(a, d) { const x = a.x - Math.cos(a.yaw) * d, z = a.z + Math.sin(a.yaw) * d, y = a.yaw; yield* a.settle(() => [x, z, y], .08, 2.5) }
export function* roam(a) {                  // a young buck without a place: long legs of travel, stops, follows other deer, gets moved on
  const S = a.soc; for (;;) { const o = S.others(a, 90, o => o.grown && !(o.fleeing > 0) && (S.season.id === 'rut' || S.season.id === 'prerut' ? !o.buck : o.buck || S.season.joins))[0], u = a.r(); if (o && u < .5 && !(a.shy > S.time)) { a.say(o.buck ? 'Looking for bucks to join' : 'Trailing does he has found'); a.b.pose('walk'); yield* a.go(() => [o.x, o.z], { speed: 1.6, near: 9, pose: o.buck ? 'walk' : 'trail', max: 45 }); a.say('Hanging around the edge'); yield* a.act('graze', a.rnd(8, 14)); yield* a.calm(); a.shy = S.time + 25 } else { a.say('Wandering, looking for a new place'); const t = a.rnd(0, TAU), p = S.spot(clamp(a.x + Math.cos(t) * 90, -215, 215), clamp(a.z + Math.sin(t) * 90, -215, 215), 14); yield* a.go(p, { speed: a.rnd(1.3, 1.9), max: 60 }); a.b.pose('wary', 6, { yaw: a.rnd(-1, 1) }); yield a.rnd(2, 4); a.say('Feeding on the way'); yield* a.act('graze', a.rnd(7, 14)); yield* a.calm() } } }
export function* clingy(a) {                // last year's young that does not see why it has to go
  const M = a.leader, S = a.soc; for (;;) { if (a.yielding > S.time) { a.say('Run off by his mother'); yield* feed(a, 6); continue } a.say('Trying to stay with his mother'); yield* a.go(() => [M.x, M.z], { speed: 1.2, near: 5, max: 30 }); yield* a.act('graze', a.rnd(6, 10)); yield* a.calm() } }
export function* driver(a) {                // a doe about to fawn with a yearling that keeps coming back
  const S = a.soc; for (;;) { const y = S.others(a, 9.5, o => o.years < 2 && !o.fawn && !(o.yielding > S.time))[0]; if (y) { yield* a.calm(); yield* sendOff(a, y, 'Driving off last year’s young') } else { a.say('Close to fawning, wants to be alone'); yield* a.act('graze', 4) } } }

// ================= the year in Alabama =================
// Same deer all year. strength settles rank; range is where a buck spends most of his time, and the ranges overlap.
const DOES = { old: ['doe-old', 'Lead doe', 7.5], a: ['doe-adult', 'Her grown daughter', 3.5], young: ['doe-young', 'Young doe', 1.5], b: ['doe-adult', 'Second doe', 4.5], c: ['doe-record', 'Big doe', 6.5] };
const BUCKS = { mature: ['buck-mature', 'Heavy ten', 5.5, 9, 10, { x: -70, z: -10, r: 120 }], wide: ['buck-wide', 'Wide eight', 4.5, 8, 8, { x: 30, z: -40, r: 125 }], tall: ['buck-tall', 'Tall ten', 4.5, 7.2, 10, { x: 110, z: -20, r: 120 }], eight: ['buck-eight', 'Eight-point', 3.5, 5.5, 8, { x: -40, z: 70, r: 115 }], fork: ['buck-yearling', 'Young fork', 1.5, 2.5, 3, { x: 60, z: 40, r: 170 }], spike: ['buck-spike', 'Young spike', 1.5, 1.8, 2, { x: -20, z: -20, r: 190 }] };
const doe = (S, k, at, start, o = {}) => { const [model, name, years] = DOES[k]; return S.add({ key: k, model, name, years, sex: 'doe', strength: years, at, start, look: { belly: S.next.belly * (k === 'young' ? .0 : 1), red: S.next.red }, preg: S.next.belly * (k === 'young' ? 0 : 1), ...o }) };
const buck = (S, k, at, start, o = {}) => { const [model, name, years, strength, points, range] = BUCKS[k]; return S.add({ key: k, model, name, years, sex: 'buck', strength, points, home: range, range, at, start, look: { red: S.next.red, grow: S.next.grow, velvet: S.next.velvet, slim: S.next.slim, ...o.look }, ...o }) };
const fawn = (S, mother, i, at, start, o = {}) => { const g = S.next.fawn; return S.add({ key: 'fawn' + i + mother.key, model: 'doe-young', name: g < .2 ? 'New fawn' : 'Fawn', years: .3, sex: 'doe', strength: .5, leader: mother, family: mother.family, at, start, fawn: true, milk: g < .7, play: g < .8, look: { fawn: g, size: .47 + .40 * g, spots: S.next.spots, red: S.next.red }, ...o }) };
const S = (o, cast, watch) => ({ ...o, watch, cast(soc) { soc.next = o; cast(soc) } });
// tall broomsedge just outside a food plot, where a doe leaves her fawn
function hideout(s, x, z) { let b = [x, z], q = 1e9; for (let i = -14; i <= 14; i++) for (let j = -14; j <= 14; j++) { const X = x + i, Z = z + j, e = s.map.edgeOf(X, Z), k = Math.hypot(i, j) + (e > -1.2 || e < -3.6 ? 60 : 0) + (s.map.near(X, Z, 1).length ? 40 : 0); if (k < q) { q = k; b = [X, Z] } } return b }
const FIELD = [127, -66], BOW = [-52, 72];
export const SEASONS = {
  spring: S({ name: 'Spring', when: 'April', red: .15, grow: .0, velvet: 1, slim: 1, belly: .45, fawn: .9, spots: 0, green: .7, peace: true, joins: true, note: 'Bucks have dropped their antlers. The does were bred in January and are starting to show.' }, s => {
    const L = doe(s, 'old', [...FIELD, 1], matriarch, { family: 'A', home: { x: 127, z: -66, r: 30 } }); for (const [k, x, z] of [['a', 122, -60], ['young', 131, -72]]) doe(s, k, [x, z], kin, { family: 'A', leader: L }); for (let i = 0; i < 2; i++) fawn(s, L, i, [125 + i * 6, -56], kin, { name: 'Last year’s fawn' });
    const b = doe(s, 'b', [-52, 66], matriarch, { family: 'B', home: { x: -52, z: 72, r: 16 } }); doe(s, 'c', [-55, 80], kin, { family: 'B', leader: b });
    const m = buck(s, 'mature', [-6, -40], bachelorLead, { family: 'M', home: { x: 0, z: -50, r: 40 } }); for (const [k, x, z] of [['tall', 0, -36], ['wide', -10, -47], ['eight', 3, -45]]) buck(s, k, [x, z], bachelor, { family: 'M', leader: m }); buck(s, 'fork', [80, 10], roam); buck(s, 'spike', [-100, -30], roam);
  }, [['A', 'Doe family'], ['b', 'Pregnant does'], ['M', 'Bucks, no antlers'], ['fork', 'Young buck']]),
  summer: S({ name: 'Early summer', when: 'June', red: 1, grow: .62, velvet: 1, slim: 1, belly: .85, fawn: .95, spots: 0, green: 1, peace: true, joins: true, note: 'The does are heavy with fawns and start to split up. Bucks feed together while their antlers grow in velvet.' }, s => {
    const L = doe(s, 'old', [-50, 70, 1], aloneDoe, { family: 'A', home: { x: -52, z: 72, r: 18 } }); doe(s, 'a', [-38, -30], aloneDoe, { family: 'a', home: { x: -38, z: -30, r: 30 } }); doe(s, 'c', [70, 30], aloneDoe, { family: 'c', home: { x: 70, z: 30, r: 26 } });
    const b = doe(s, 'b', [112, -40], driver, { family: 'B', home: { x: 116, z: -42, r: 20 } }); buck(s, 'spike', [118, -34], clingy, { leader: b, family: 'B' }); doe(s, 'young', [-70, 20], matriarch, { home: { x: -70, z: 20, r: 30 } });
    const m = buck(s, 'mature', [130, -78], bachelorLead, { family: 'M', home: { x: 128, z: -76, r: 22 } }); for (const [k, x, z] of [['tall', 135, -74], ['wide', 126, -84], ['eight', 133, -88]]) buck(s, k, [x, z], bachelor, { family: 'M', leader: m }); buck(s, 'fork', [40, 0], roam);
  }, [['old', 'Pregnant doe'], ['M', 'Bucks in velvet'], ['spike', 'Son driven off'], ['fork', 'Young buck']]),
  fawning: S({ name: 'Fawning', when: 'Early August', red: 1, grow: 1, velvet: 1, slim: 1, belly: 1, fawn: .0, spots: 1, green: 1, peace: true, joins: true, note: 'Fawns are born from late July. Each doe hides hers alone and drives other deer away. Young bucks leave to find a new place.' }, s => {
    const M = doe(s, 'old', [-50, 78, 1], newMother, { family: 'new', preg: 0, look: { belly: .15, red: 1 }, home: { x: -52, z: 76, r: 18 } }); M.fawns = [[-53, 86], [-49, 92]].map(([x, z], i) => { const h = hideout(s, x, z); return fawn(s, M, i, h, hiddenFawn, { fawn: 'new', family: 'new', home: { x: h[0], z: h[1], r: 2 } }) });
    const a = doe(s, 'a', [-100, -20], aloneDoe, { family: 'a', home: { x: -100, z: -20, r: 20 } }); const b = doe(s, 'b', [64, 20], driver, { family: 'B', home: { x: 64, z: 20, r: 20 } }); buck(s, 'fork', [70, 26], clingy, { leader: b, family: 'B' });
    const c = doe(s, 'c', [112, -34], matriarch, { family: 'C', preg: 0, look: { belly: .1, red: 1 }, home: { x: 118, z: -40, r: 18 } }); for (let i = 0; i < 2; i++) fawn(s, c, i + 5, [114 + i * 2, -36], youngster, { name: 'Three-week fawn', look: { fawn: .12, size: .53, spots: 1, red: 1 } }); doe(s, 'young', [-20, -30], matriarch, { home: { x: -20, z: -40, r: 30 } });
    const m = buck(s, 'mature', [132, -88], bachelorLead, { family: 'M', home: { x: 130, z: -88, r: 14 } }); for (const [k, x, z] of [['tall', 137, -84], ['wide', 128, -94], ['eight', 135, -96]]) buck(s, k, [x, z], bachelor, { family: 'M', leader: m }); buck(s, 'spike', [20, -90], roam);
  }, [['old', 'Mother and new fawns'], ['C', 'Fawns playing'], ['a', 'Doe about to fawn'], ['M', 'Bucks in velvet'], ['spike', 'Young buck leaving']]),
  fall: S({ name: 'Fall', when: 'October', red: .0, grow: 1, velvet: 0, slim: .55, belly: 0, fawn: .42, spots: .4, green: .25, peace: true, joins: true, note: 'Antlers are hard. The bachelor bucks spar to learn who is stronger, then drift apart.' }, s => {
    const L = doe(s, 'old', [-54, 66, 1], matriarch, { family: 'A', home: { x: -52, z: 72, r: 17 } }); doe(s, 'a', [-50, 78], kin, { family: 'A', leader: L }); doe(s, 'young', [-57, 74], kin, { family: 'A', leader: L }); for (let i = 0; i < 2; i++) fawn(s, L, i, [-48 + i * 2, 64], youngster);
    const c = doe(s, 'c', [-20, -56], matriarch, { family: 'C', home: { x: -20, z: -60, r: 34 } }); fawn(s, c, 3, [-18, -54], youngster); doe(s, 'b', [-24, -52], kin, { family: 'C', leader: c });
    const m = buck(s, 'mature', [124, -62], bachelorLead, { family: 'M', home: { x: 126, z: -64, r: 24 } }); for (const [k, x, z] of [['tall', 130, -56], ['wide', 128, -70], ['eight', 121, -70]]) buck(s, k, [x, z], bachelor, { family: 'M', leader: m }); const f = buck(s, 'fork', [116, -36], bachelor, { family: 'M', leader: m }); buck(s, 'spike', [113, -33], bachelor, { family: 'M', leader: f });
  }, [['M', 'Bucks sparring'], ['A', 'Doe family'], ['C', 'Second family'], ['spike', 'Young spike']]),
  prerut: S({ name: 'Before the rut', when: 'December', red: 0, grow: 1, velvet: 0, slim: 0, belly: 0, fawn: .66, spots: 0, green: 0, fights: false, note: 'Bucks are on their own now, rubbing trees and pawing scrapes across ranges that overlap. The bigger buck gets the right of way.' }, s => {
    const L = doe(s, 'old', [126, -64, 1], matriarch, { family: 'A', home: { x: 127, z: -66, r: 26 } }); doe(s, 'a', [121, -58], kin, { family: 'A', leader: L }); doe(s, 'young', [131, -70], kin, { family: 'A', leader: L }); for (let i = 0; i < 2; i++) fawn(s, L, i, [128 + i * 2, -58], youngster, { milk: false });
    const c = doe(s, 'c', [-52, 70], matriarch, { family: 'C', home: { x: -52, z: 72, r: 17 } }); doe(s, 'b', [-55, 78], kin, { family: 'C', leader: c }); fawn(s, c, 3, [-50, 74], youngster, { milk: false });
    const at = i => { const q = s.map.scrapes[i]; return [q.x + 6, q.z + 4] }; buck(s, 'mature', at(1), seek, { family: 'mature', first: .1 }); { const t = s.map.rubs.map(t => [Math.hypot(t.x + 5, t.z + 5), t]).sort((a, b) => a[0] - b[0])[0][1]; buck(s, 'wide', [t.x + 6, t.z + 4], seek, { family: 'wide', first: .5 }) } buck(s, 'tall', [100, -10], seek, { first: .9 }); buck(s, 'eight', [-70, 90], seek, { first: .5 }); buck(s, 'fork', [40, -60], roam); buck(s, 'spike', [-90, 0], roam);
  }, [['mature', 'Buck at his scrape'], ['wide', 'Buck rubbing'], ['A', 'Doe family'], ['tall', 'Buck looking for does'], ['fork', 'Young buck roaming']]),
  rut: S({ name: 'Rut', when: 'Mid to late January', red: 0, grow: 1, velvet: 0, slim: 0, belly: 0, fawn: .74, spots: 0, green: 0, fights: true, note: 'Bucks chase does until one is ready, then stay with that doe about a day and fight off rivals. They do not keep a group of does.' }, s => {
    const D = doe(s, 'c', [-36, -34, 1], courted, { family: 'pair', heat: 2, home: { x: -36, z: -34, r: 18 } }); const m = buck(s, 'mature', [-40, -33], tend, { family: 'pair', doe: D, lost: true }); buck(s, 'eight', [-12, -28], hover, { doe: D, lost: true }); buck(s, 'spike', [-44, 2], hover, { doe: D, lost: true });
    const h = doe(s, 'b', [112, -34], dodging, { family: 'chase', heat: 1, home: { x: 110, z: -32, r: 48 } }); buck(s, 'tall', [104, -28], chase, { family: 'chase', doe: h, lost: true }); buck(s, 'fork', [96, -20], hover, { doe: h, lost: true });
    const w = buck(s, 'wide', [-68, -34], challenger, { family: 'wide', doe: D, foe: m, lost: true });
    const L = doe(s, 'old', [-54, 66, 1], matriarch, { family: 'A', home: { x: -52, z: 72, r: 17 } }); doe(s, 'a', [-50, 77], kin, { family: 'A', leader: L }); doe(s, 'young', [-57, 74], kin, { family: 'A', leader: L }); for (let i = 0; i < 2; i++) fawn(s, L, i, [-48 + i * 2, 64], youngster, { milk: false });
  }, [['mature', 'Buck with his doe'], ['wide', 'Rival comes to fight'], ['tall', 'Chase'], ['A', 'Doe family'], ['spike', 'Young buck']]),
  late: S({ name: 'Late winter', when: 'Early March', red: 0, grow: 1, velvet: 0, slim: .5, belly: .22, fawn: .82, spots: 0, green: .1, peace: true, joins: true, note: 'The rut is over and food is short, so does, worn-out bucks and young deer feed side by side. The first antlers are dropping.' }, s => {
    const L = doe(s, 'old', [126, -64, 1], matriarch, { family: 'A', home: { x: 127, z: -66, r: 26 } }); for (const [k, x, z] of [['a', 121, -58], ['young', 131, -70], ['b', 120, -72], ['c', 133, -58]]) doe(s, k, [x, z], kin, { family: 'A', leader: L }); for (let i = 0; i < 2; i++) fawn(s, L, i, [128 + i * 2, -58], kin);
    buck(s, 'mature', [118, -82], kin, { family: 'A', leader: L, look: { grow: 0, slim: .5 } }); buck(s, 'tall', [136, -80], kin, { family: 'A', leader: L }); buck(s, 'eight', [124, -88], kin, { family: 'A', leader: L }); const w = buck(s, 'wide', [-100, -26], bachelorLead, { family: 'W', home: { x: -104, z: -28, r: 30 } }); buck(s, 'spike', [-96, -20], bachelor, { family: 'W', leader: w }); buck(s, 'fork', [40, 10], roam);
  }, [['A', 'Big mixed group'], ['mature', 'Buck without antlers'], ['W', 'Worn-out bucks'], ['fork', 'Young buck']]),
};
export function* challenger(a) {            // a buck nearly as strong comes for the same doe
  const S = a.soc, o = a.foe; for (;;) { a.say('Coming for another buck’s doe'); yield* a.go(() => [o.x, o.z], { speed: 1.5, near: 12, pose: 'low', max: 40, trails: false }); yield* a.face(o, .3); a.b.pose('hard', 5); a.b.utter('grunt'); a.say('Sizing up the other buck'); yield 2.5; if (!o.duel && !o.m.isDown && dist(a, o) < 20) { a.fought = o.fought = S.time + 80; const d = S.startDuel(o, a, true); if (d) { yield 1; continue } } yield* feed(a, 8) } }
// bachelor bucks try each other out once antlers are hard
SEASONS.fall.tick = (s, dt) => { if (s.duels.length) return; s.spar = (s.spar ?? 4) - dt; if (s.spar > 0) return; s.spar = s.rnd(12, 26); const B = s.deer.filter(a => a.buck && !a.duel && !a.m.isDown && !(a.fleeing > 0) && !(a.yielding > s.time)); let best, q = 1e9; for (const a of B) for (const b of B) if (a !== b && dist(a, b) < 22 && Math.abs(a.strength - b.strength) < 3.5) { const c = dist(a, b) + s.rnd(0, 14); if (c < q) { q = c; best = [a, b] } } if (best) s.startDuel(...best, false) };
// a buck in the rut runs across the wide buck now and then even if nobody is watching
