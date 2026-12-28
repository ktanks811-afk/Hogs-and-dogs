// How wild hogs and coyotes live on a place: sounders led by an old sow, boars on their own, coyotes hunting mice. Deer on the same ground keep their own ways (deer-society.js).
//   const herd = new WildSociety({ map, groundAt, make, random, onevent });      the same calls as DeerSociety
//   wildBrain(brain, kind)       gives a deer brain the habits of a hog or a coyote
//   weigh(spec, random)          how big this one is: { model, size, weightLb, tuskIn, ... }        rateWild(facts)      0 to 100
// What it follows: hogs see badly but hear and smell well, root with the snout for acorns and waste corn, wallow, lie up in thick cover in the middle of the day, and run as a group.
// Coyotes hunt at the ends of the day, alone or in pairs, listen for mice and pounce, howl to keep in touch, and are the hardest animal here to fool. Numbers are choices for the game.
import { DeerSociety, POSE, matriarch, kin, seek } from './deer-society.js';

const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), D2 = (a, b) => Math.hypot(a.x - b.x, a.z - b.z), LIM = 225;
Object.assign(POSE, {
  look: { busy: .7, n1: .14, n2: .06, hd: -.10, earF: 1 }, dash: { busy: .6, n1: .02, tail: .25, earB: .4 }, limpneck: { busy: 1, n1: -.3 },
  stalk: { busy: 1, n1: -.20, n2: -.12, hd: -.04, earF: 1, dropF: .05, dropH: .03 }, sniff: { busy: 1, ground: 1, clear: .05, n1: -.42, n2: -.30, n3: -.18, hd: .10, dropF: .03 }, howl: { busy: 1, n1: .42, n2: .20, n3: .10, hd: .72, open: .55, earB: .7 },
});

// ---------- what single acts look like on a hog or a coyote: these take the place of the deer's own ----------
const ROOT = { busy: 1, ground: 1, n1: -.50, n2: -.36, n3: -.22, hd: .06, dropF: .05, dropH: 0 };
const stand = secs => function* () { this.says = 'alert'; this.rest(9); this.aim({ ...POSE.look, yaw: this.rnd(-.3, .3) }, 9); yield this.rnd(secs, secs + 1.5) };
const HOG = {
  *graze() {      // rooting: the snout goes in, shoves forward, tips up; a step, and again
    const m = this.m; this.says = 'graze'; this.aim(ROOT, 4); yield .9;
    for (let i = 0, n = 5 + this.r() * 6; i < n; i++) { const s = this.rnd(-.35, .35); this.aim({ yaw: s, hd: .14, n3: -.26 }, 8); if (this.r() < .4) this.utter('crop'); yield .28; this.aim({ hd: -.12, n3: -.12, yaw: s * .4 }, 9); yield this.rnd(.18, .4); if (this.r() < .22) this.say('contact', { gain: .7 }); if (this.r() < .45) { m.targetSpeed = .4; m.turn = this.rnd(-.7, .7); yield this.rnd(.6, 1.5); m.targetSpeed = 0; m.turn = 0; yield .3 } }
    if (this.r() < .45) { this.aim({ ...ROOT, ground: 0, n1: -.12, n2: -.06, n3: 0, hd: -.05, dropF: 0, chew: .8, yaw: this.rnd(-.6, .6), earF: .8 }, 5); yield this.rnd(1, 2.4) }
  },
  *groom() { this.says = 'groom'; for (let i = 0; i < 5; i++) { this.aim({ busy: 1, roll: (i % 2 ? 1 : -1) * .10, yaw: (i % 2 ? 1 : -1) * .3, earB: i % 2 }, 16); yield .13 } this.rest(6); yield 1.2 },      // a shake from the ears back
  stomp: stand(3), alert: stand(3),
};
const COYOTE = {
  *graze() { const m = this.m; this.says = 'graze'; this.aim(POSE.sniff, 5); yield .7; for (let i = 0, n = 3 + this.r() * 4; i < n; i++) { this.aim({ yaw: this.rnd(-.5, .5), hd: this.rnd(0, .16) }, 7); m.targetSpeed = this.rnd(.4, .8); m.turn = this.rnd(-.6, .6); yield this.rnd(.7, 1.6); m.targetSpeed = 0; m.turn = 0; yield this.rnd(.2, .6) } this.aim({ ...POSE.look, ground: 0, clear: 0, n3: 0, dropF: 0, yaw: this.rnd(-.8, .8) }, 8); yield this.rnd(1, 2.5) },
  *groom() { this.says = 'groom'; for (let i = 0; i < 6; i++) { this.aim({ busy: 1, roll: (i % 2 ? 1 : -1) * .12, yaw: (i % 2 ? 1 : -1) * .35 }, 18); yield .11 } this.rest(6); yield .8 }, stomp: stand(2.5), alert: stand(2.5),
};
export const wildBrain = (brain, kind) => Object.assign(brain, kind === 'hog' ? HOG : COYOTE);

// ---------- days ----------
function* until(a, name, secs) { yield* a.act(name, secs); yield* a.calm() }
const dry = (S, p) => S.map.waterAt(p[0], p[1]) === null;
const pickSpot = (a, L, far) => { const S = a.soc, q = L.filter(p => S.side(p[0], p[1]) === S.side(a.x, a.z) && Math.hypot(p[0] - a.home.x, p[1] - a.home.z) < far && Math.hypot(p[0] - a.x, p[1] - a.z) > 14 && p !== a.last.root); return q[Math.floor(a.r() * q.length)] };
function* wallow(a) { const S = a.soc, w = (S.map.wallows || []).filter(p => S.side(p.x, p.z) === S.side(a.x, a.z)).sort((p, q) => D2(a, p) - D2(a, q))[0]; if (!w || D2(a, w) > 130) return; a.doing = 'Going to the wallow'; yield* a.go([w.x, w.z], { speed: 1.3, near: 1.1, max: 100 }); if (D2(a, w) > 4) return; a.doing = 'Rolling in the mud'; a.b.start('bed'); yield 6; a.b.utter('contact'); yield a.rnd(18, 40); yield* a.calm(); yield* until(a, 'groom', 1.5) }
function* sounder(a) {      // the old sow decides; the rest follow with kin()
  const S = a.soc; for (;;) {
    a.doing = 'Rooting for food'; const end = S.time + a.rnd(35, 75); while (S.time < end) { yield* a.act('graze', a.rnd(8, 14)); if (a.r() < .15) { yield* a.calm(); a.doing = 'Checking the wind'; a.b.pose('look', 7, { yaw: a.rnd(-.7, .7) }); yield a.rnd(1.5, 3); a.doing = 'Rooting for food' } } yield* a.calm();
    if (S.clock === 'midday' && a.r() < .65) { const b = pickSpot(a, S.map.sign.bed, 200) || [a.home.x, a.home.z]; a.doing = 'Leading the sounder to bed'; yield* a.go(S.spot(b[0], b[1], 8), { speed: 1.2, max: 150 }); a.doing = 'Asleep in the shade'; yield* until(a, 'bed', a.rnd(70, 140)) }
    else if (a.r() < .22) yield* wallow(a); const p = pickSpot(a, S.map.sign.root, a.home.r * 1.6); if (p) a.last.root = p; a.b.utter('contact'); a.doing = 'Leading the sounder'; yield* a.go(S.spot(...(p || [a.home.x, a.home.z]), 7), { speed: a.rnd(1.1, 1.5), max: 130 }) } }
function* boar(a) { const S = a.soc; for (let i = 0; ; i++) {
  if (i % 3 === 2 || a.first === 'wallow' && !i) yield* wallow(a); a.doing = 'Rooting for food'; yield* until(a, 'graze', a.rnd(25, 55)); if (S.clock === 'midday' && a.r() < .6) { a.doing = 'Lying up in cover'; const b = pickSpot(a, S.map.sign.bed, 220); if (b) yield* a.go(S.spot(b[0], b[1], 9), { speed: 1.2, max: 140 }); yield* until(a, 'bed', a.rnd(60, 120)) }
  const sow = S.others(a, 130, o => o.sex === 'sow' && !(o.fleeing > 0))[0]; if (sow && a.r() < .25) { a.doing = 'Following a sow'; yield* a.go(() => [sow.x, sow.z], { speed: 1.5, near: 4, pose: 'sniff', max: 50 }); a.b.utter('contact'); yield 2; continue } const p = pickSpot(a, S.map.sign.root, a.home.r * 1.7); if (p) { a.last.root = p; a.doing = 'On the move'; yield* a.go(S.spot(...p, 6), { speed: a.rnd(1.3, 2), max: 140 }) } } }
function* pounce(a) { a.doing = 'Listening for a mouse'; yield* a.calm(); a.b.pose('stalk', 6); yield a.rnd(1.5, 3); for (const y of [.35, -.35, .1]) { a.b.aim({ tilt: y, yaw: y * .4 }, 9); yield .45 } if (a.fleeing > 0) return; a.doing = 'Pouncing'; a.b.pose('stalk', 9, { hd: .1 }); a.held = false; a.nav = null; a.m.targetSpeed = 1.3; yield .5; a.m.jump(.55, 1.5); yield .25; a.b.aim({ n1: -.45, n2: -.3, hd: .2 }, 9); yield .7; a.m.targetSpeed = 0; a.b.pose('sniff', 9); yield a.rnd(1.2, 2.5); if (a.r() < .4) { a.doing = 'Eating a mouse'; a.b.pose('look', 6, { chew: .9 }); yield a.rnd(2, 4) } }
const singing = S => /dawn|sunrise|evening|dusk|night/.test(S.clock || '');
function* howl(a, back) { yield* a.calm(); a.doing = 'Howling'; a.b.pose('howl', 5); yield .8; a.b.say('howl', { gain: 1 }); a.soc.onevent('howl', a); yield 3.2; a.b.pose('look', 5); yield 2; if (!back) for (const o of a.soc.others(a, 400, o => o.wild === 'coyote' && !(o.fleeing > 0) && !o.struck)) o.soc.after(a.rnd(.5, 4), () => o.life && !(o.fleeing > 0) && !o.struck && o.live(howl(o, true))) }
function* hunter(a) { const S = a.soc; for (let i = 0; ; i++) {
  if (singing(S) && (a.r() < .10 || i === 1 && a.r() < .5)) yield* howl(a); if (S.clock === 'midday' && a.r() < .5) { a.doing = 'Resting out of sight'; const b = pickSpot(a, S.map.sign.bed, 260); if (b) yield* a.go(S.spot(b[0], b[1], 10), { speed: 1.8, max: 140 }); yield* until(a, 'bed', a.rnd(50, 90)) }
  a.doing = 'Sniffing about'; yield* until(a, 'graze', a.rnd(5, 11)); if (a.r() < .6) yield* pounce(a); const L = [...S.map.sign.root, ...S.map.sign.graze], p = pickSpot(a, L, a.home.r * 1.8); a.doing = 'Trotting on'; yield* a.go(S.spot(...(p || [a.home.x, a.home.z]), 9), { speed: a.rnd(1.9, 2.6), max: 120 }); yield* a.calm(); a.b.pose('look', 8, { yaw: a.rnd(-.9, .9) }); yield a.rnd(1.5, 4) } }

// ---------- danger ----------
function* bolt(a, from) {
  const S = a.soc, hog = a.wild === 'hog'; a.doing = 'Running from danger'; if (a.m.isDown) a.b.haste = 1.9; yield* a.calm(); if (hog) a.b.say(a.r() < .35 ? 'squeal' : 'snort', { gain: a.r() * .4 + .6 }); else if (a.r() < .3) a.b.say('bark');
  const L = a.leader?.away && a.leader.fleeing > 0 ? a.leader.away.map(v => v + a.rnd(-5, 5)) : S.away(a, from, hog ? [60, 105] : [90, 140]); a.away = L; yield* a.go(L, { speed: hog ? a.rnd(6.6, 8) : a.rnd(10, 12), near: 5, pose: 'dash', max: hog ? 17 : 15, trails: false });
  if (!hog || a.r() < .6) { yield* a.calm(); a.doing = 'Looking back'; yield* a.face(from, .5); a.b.pose('look', 8); yield a.rnd(3, 7) } a.away = null; a.home = { x: L[0], z: L[1], r: a.home.r } }
function* wonder(a, who) { a.doing = 'Has noticed something'; if (a.m.isDown) { yield 2; return } yield* a.calm(); yield* a.face(who, .4); a.b.pose('look', 10); if (a.wild === 'hog' && a.r() < .6) a.b.say('snort', { gain: .7 }); yield a.rnd(2.5, 5) }
function* lured(a, at) { const S = a.soc; a.coming = at; a.doing = 'Coming to a fawn in trouble'; yield* a.calm(); yield* a.face(at, .4); a.b.pose('look', 8); yield a.rnd(1, 3); for (const [r, v] of [[45, 3.4], [22, 1.8]]) { const t = Math.atan2(a.z - at.z, a.x - at.x) + a.rnd(-.4, .4); if (D2(a, at) > r) yield* a.go(S.spot(clamp(at.x + Math.cos(t) * r, -LIM, LIM), clamp(at.z + Math.sin(t) * r, -LIM, LIM), 3), { speed: v, near: 3, pose: 'stalk', max: 70, trails: false }); yield* a.calm(); yield* a.face(at, .3); a.doing = 'Looking for the fawn'; a.b.pose('look', 8); yield a.rnd(5, 10) } a.coming = null; a.fooled = S.time + 200 }

const SIGHT = { hog: [5, 12, 21, 38], coyote: [13, 27, 42, 66] };      // metres at which it notices a person who stands still, sneaks, walks, runs
export class WildSociety extends DeerSociety {
  side(x, z) { return this.map.id === 'farm' ? true : super.side(x, z) }
  after(t, f) { (this.later ||= []).push({ t, f }) }
  away(a, from, [near, far]) { const base = Math.atan2(a.z - from.z, a.x - from.x), M = this.map; let best = [a.x, a.z], q = -1e9; for (let i = 0; i < 16; i++) { const t = base + a.rnd(-1.1, 1.1), l = a.rnd(near, far), x = clamp(a.x + Math.cos(t) * l, -LIM, LIM), z = clamp(a.z + Math.sin(t) * l, -LIM, LIM), zone = M.zoneAt(x, z), s = Math.hypot(x - from.x, z - from.z) + (zone === 'bedding' || M.beddingAt(x, z) > 0 ? 35 : /plot|corn|pasture/.test(zone) ? -35 : 0) - (this.side(x, z) !== this.side(a.x, a.z) ? 200 : 0) - (dry(this, [x, z]) ? 0 : 200) - (M.campD(x, z) < 14 ? 80 : 0); if (s > q) { q = s; best = [x, z] } } return best }
  // deep water, walls and bales are in the way of every animal here
  shut(x, z) { const M = this.map, w = M.waterAt(x, z); if (w !== null && w - M.heightAt(x, z) > .42) return true; for (const b of M.blocks || []) { const dx = x - b.x, dz = z - b.z, c = Math.cos(b.a), s = Math.sin(b.a); if (Math.abs(dx * c - dz * s) < b.w + .5 && Math.abs(dx * s + dz * c) < b.d + .5) return true } return false }
  clearWay(a, want, L) { const o = super.clearWay(a, want, L), far = Math.min(L, a.m.speed > 3 ? 7 : 3.2), bad = y => [.4, .75, 1].some(k => this.shut(a.x + Math.cos(y) * far * k, a.z - Math.sin(y) * far * k)); if (!bad(want + o)) return o; const s = Math.sign(a.bias || o) || (this.r() < .5 ? 1 : -1); for (const k of [.4, .8, 1.2, 1.6, 2.1, 2.7]) for (const q of [s, -s]) if (!bad(want + q * k)) return q * k; return o }
  alarm(a, from, why) {
    if (!a.wild) return super.alarm(a, from, why); if (a.fleeing > 0) return; a.fleeing = 13; a.coming = null; a.live(bolt(a, from));
    for (const o of this.others(a, a.wild === 'hog' ? 45 : 30, o => o.family === a.family || !o.wild)) this.after(this.rnd(.15, .8), () => { if (!this.deer.includes(o) || o.fleeing > 0 || o.struck || o.down) return; this.alarm(o, from) }); this.onevent('alarm', a);
  }
  watch(dt, who) {
    const all = this.deer; this.deer = all.filter(a => !a.wild); super.watch(dt, who); const added = this.deer.filter(a => !all.includes(a)); this.deer = all.concat(added);
    for (const a of all) { if (!a.wild) continue; a.fleeing = Math.max(0, (a.fleeing || 0) - dt); if (!who || a.fleeing > 0) continue; const d = D2(a, who), v = who.speed, seen = SIGHT[a.wild][v > 3 ? 3 : v > 1.2 ? 2 : v > .3 ? 1 : 0] * (who.high ? .4 : 1) * (who.soft ?? 1) * (a.m.isDown ? .6 : a.b.name === 'graze' ? .8 : 1);
      a.wary = clamp(a.wary + (d < seen ? dt * (1 + 2 * (1 - d / seen)) * (a.wild === 'coyote' ? .7 : .4) : -dt * .12), 0, 1.2); if (d < seen * .3 || a.wary >= 1) { a.wary = .3; this.alarm(a, who) } else if (a.wary > .42 && !(a.eyed > this.time)) { a.eyed = this.time + 9; a.live(wonder(a, who)) } }
  }
  // deer calls work on the deer here. A fawn in trouble also brings a coyote.
  called(what, onanswer = () => {}) {
    const all = this.deer; this.deer = all.filter(a => !a.wild); let r; try { r = super.called(what, onanswer) } finally { this.deer = all } if (!/fawn|bleat/.test(what.id)) return r;
    for (const a of all) { if (a.wild !== 'coyote' || a.fleeing > 0 || a.struck || a.fooled > this.time || a.coming) continue; const d = Math.hypot(a.x - what.x, a.z - what.z); if (d > 170) continue; r.near++; if (this.r() < (what.id === 'fawn' ? .75 : .35) * (1 - d / 340)) this.after((what.secs || 1) + this.rnd(.6, 3), () => { if (!this.deer.includes(a) || a.fleeing > 0 || a.struck) return; a.live(lured(a, { x: what.x, z: what.z })); onanswer(a, 'come') }) } return r;
  }
  setSeason(id) {
    this.clear(); this.season = { id, peace: true }; this.later = []; this.noise = 0; this.noiseAt = undefined; (this.map.id === 'farm' ? farm : swamp)(this); for (const a of this.deer) a.near = this.map.near(a.x, a.z, 4); return this.season;
  }
}

// ---------- who lives where ----------
const HOGNAME = { sow: 'Sow', boar: 'Boar', young: 'Young hog' };
function hog(S, key, sex, at, home, o = {}) { return S.add({ key, wild: 'hog', noun: HOGNAME[sex], model: 'hog-' + (sex === 'young' ? 'young' : sex), sex, years: sex === 'young' ? .7 : sex === 'boar' ? 5 : 3, strength: sex === 'boar' ? 5 : 2, at, home, ...o }) }
function group(S, name, [x, z], sows, young, r = 75) { const home = { x, z, r }, at = () => [x + S.rnd(-6, 6), z + S.rnd(-6, 6)], lead = hog(S, name + '-lead', 'sow', at(), home, { start: sounder, family: name }); for (let i = 1; i < sows; i++) hog(S, name + '-sow' + i, 'sow', at(), home, { start: kin, leader: lead, family: name }); for (let i = 0; i < young; i++) hog(S, name + '-young' + i, 'young', at(), home, { start: kin, leader: lead, family: name }); return lead }
function coyote(S, key, [x, z], o = {}) { return S.add({ key, wild: 'coyote', noun: 'Coyote', model: 'coyote', sex: S.r() < .5 ? 'male' : 'female', years: 3, strength: 1, at: [x, z], home: { x, z, r: 95 }, start: hunter, ...o }) }
const some = (S, L) => L[Math.floor(S.r() * L.length)];
function swamp(S) {
  group(S, 'river', some(S, [[-112, -26], [-140, -60], [-90, 40]]), 2, 3 + (S.r() < .5)); group(S, 'east', some(S, [[66, 46], [54, 110], [82, -44]]), 2, 2); hog(S, 'boar-west', 'boar', some(S, [[-150, 84], [-90, 118], [-118, 20]]), { x: -120, z: 40, r: 110 }, { start: boar }); hog(S, 'boar-east', 'boar', some(S, [[110, 48], [70, -90]]), { x: 90, z: 0, r: 110 }, { start: boar, first: 'wallow' });
  coyote(S, 'coyote-1', some(S, [[-180, -110], [120, -150], [60, 160]]));
}
function farm(S) {
  group(S, 'ditch', some(S, [[-96, -60], [-104, 20], [-88, -120]]), 2, 4, 85); hog(S, 'boar-farm', 'boar', some(S, [[-60, 112], [-120, 60], [-150, 170]]), { x: -90, z: 60, r: 120 }, { start: boar });
  const one = coyote(S, 'coyote-1', some(S, [[96, 96], [60, 150], [90, -20]])); coyote(S, 'coyote-2', [one.x + 4, one.z + 3], { start: kin, leader: one, family: 'pair' }); one.family = 'pair'; coyote(S, 'coyote-3', some(S, [[-180, 60], [-60, -170], [140, -190]]));
  const doe = S.add({ key: 'doe-farm', model: 'doe-adult', name: 'doe', years: 4, sex: 'doe', strength: 2, at: [110, -120], home: { x: 100, z: -110, r: 55 }, start: matriarch, family: 'farm' }); S.add({ key: 'doe-farm2', model: 'doe-young', name: 'doe', years: 1.5, sex: 'doe', strength: 1, at: [114, -116], home: { x: 100, z: -110, r: 55 }, start: kin, leader: doe, family: 'farm' }); S.add({ key: 'buck-farm', model: 'buck-eight', name: 'buck', years: 3.5, sex: 'buck', strength: 6, at: [40, -170], home: { x: 60, z: -160, r: 90 }, start: seek });
}

// ---------- size, tusks, color and rating ----------
const TONES = [[1.12, 1.12, 1.18, 'Black'], [1.2, 1.16, 1.14, 'Black'], [1.3, 1.24, 1.2, 'Black'], [1.7, 1.62, 1.52, 'Gray'], [1.75, 1.3, 1.05, 'Red-brown'], [1.4, 1.28, 1.2, 'Dark brown']], COY = [[1, 1, 1, 'Gray'], [1.12, 1.0, .88, 'Buff'], [.86, .86, .88, 'Dark gray']];
export function weigh(spec, random) {
  const u = random(), big = random(), rec = random() < .03; let lb, tusk = 0; if (spec.wild === 'coyote') lb = spec.sex === 'male' ? 28 + 16 * big ** 1.3 + (rec ? 8 : 0) : 24 + 13 * big ** 1.3; else if (spec.sex === 'boar') { lb = rec ? 370 + 80 * big : 150 + 185 * big ** 1.5; tusk = clamp(1.4 + (lb - 130) / 130 + (u - .5) * 1.3 + (rec ? .5 : 0), 1.2, 5.2) } else lb = spec.sex === 'sow' ? 100 + 120 * big ** 1.6 + (rec ? 60 : 0) : 35 + 50 * big;
  const base = { boar: [235, .66], sow: [145, .56], young: [62, .42] }[spec.sex] || [36, .58], T = spec.wild === 'coyote' ? COY : TONES; return { weightLb: Math.round(lb), tuskIn: tusk ? +tusk.toFixed(1) : undefined, size: base[1] * (lb / base[0]) ** (1 / 3), tone: T[Math.floor(random() * T.length)].map(v => spec.sex === 'young' && v > 1 ? 1 + (v - 1) * .35 : v) };
}
export function rateWild(f) {
  const k = (v, a, b) => clamp((v - a) / (b - a), 0, 1), r = f.animal === 'coyote' ? 22 + 74 * k(f.weightLb, 24, 50) : f.sex === 'boar' ? 8 + 58 * k(f.weightLb, 120, 420) + 34 * k(f.tuskIn, 1, 5) : f.sex === 'sow' ? 14 + 76 * k(f.weightLb, 90, 270) : 5 + 20 * k(f.weightLb, 30, 90), rating = Math.round(clamp(r, 1, 100)); return { rating, tier: rating >= 85 ? 'Record' : rating >= 60 ? 'Trophy' : rating >= 40 ? 'Good' : 'Common' };
}
export const factsOf = a => { const w = a.spec.sized, f = { id: a.spec.model, animal: a.wild, sex: a.sex, noun: a.noun, name: a.sex === 'boar' && w.weightLb >= 280 ? 'Big boar' : a.noun, age: a.sex === 'young' ? 'Under 1 year' : 'Grown', coat: 'natural', coatName: w.tone[3], weightLb: w.weightLb, ...(w.tuskIn ? { tuskIn: w.tuskIn } : {}) }; return Object.assign(f, rateWild(f)) };
// what a call is called in the sound list, and how high it sounds
export function wildVoice(v, a) { const hog = a.wild === 'hog', KEY = hog ? { snort: 'woof', contact: 'hoggrunt', grunt: 'hoggrunt', squeal: 'squeal' } : { snort: 'bark', bark: 'bark', howl: 'howl' }, say = v.say.bind(v); v.pitch = hog ? clamp((.6 / a.m.size) ** .8, .72, 1.4) : a.sex === 'male' ? .97 : 1.05; v.say = (k, o) => { if (k === 'howl' && a.r() < .35) return say('yip', o); const q = KEY[k] || (/^(stomp|crop|rub)$/.test(k) ? k : null); return q ? say(q, o) : 0 }; if (!hog) { const up = v.update.bind(v); v.update = () => a.m.speed > 2.5 && up() } return v }
