// Poses and moves a hunter holding the rifle. Works for the full bodies and for the first-person arms.
//   const h = new HunterMotion(gltf.scene, rifleScene);  h.targetSpeed = 1.3;  h.aim = true;  h.fire();  h.cycleAction();  h.update(dt);
//   h.setRifle(otherRifleScene) swaps guns. Each rifle file says how it is worked: 'bolt', 'lever' or 'semi' (loads itself).
// The hunter faces +Z, metres, Y up. Legs plant their feet; hands are placed on the rifle and the
// fingers close until they touch it, so any hunter's hands fit the same rifle.
import { Vector3, Quaternion, Matrix4, Euler, MathUtils } from 'three';
const V = (x, y, z) => new Vector3(x, y, z), { clamp, lerp } = MathUtils;
const smooth = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const m4 = new Matrix4(), up = V(0, 1, 0);
function basis(y, n) { // rotation whose Y runs along y, with Z near n
  const Y = y.clone().normalize(), X = new Vector3().crossVectors(Y, n).normalize(), Z = new Vector3().crossVectors(X, Y);
  return new Quaternion().setFromRotationMatrix(m4.makeBasis(X, Y, Z));
}
const euler = (x, y, z) => new Quaternion().setFromEuler(new Euler(x, y, z, 'YXZ'));
// A value on a spring: hit it with kick(), pull it with x, and it swings back to rest. f: swings a second, z: 1 = no overshoot.
export class Spring {
  constructor(f, z) { this.w = f * 2 * Math.PI; this.z = z; this.x = this.v = 0; }
  kick(peak) { this.v += peak * this.w * 1.75; } // peak: about how far it will go
  step(dt) { const n = Math.ceil(dt * 120) || 0, h = dt / n; for (let i = 0; i < n; i++) { this.v -= (this.w * this.w * this.x + 2 * this.z * this.w * this.v) * h; this.x += this.v * h; } return this.x; }
}
const NAMES = { bolt: 'Slide', trigger: 'Trigger', mag: 'Magazine' }; // what the pistols call these parts. Their Sights hang on the Slide and ride with it
export function rifleParts(rifle) { // the moving parts, and the rifle's own numbers
  const r = {}; for (const k of ['bolt', 'trigger', 'lever', 'hammer', 'pump', 'carrier', 'shell', 'barrels', 'extractor', 'shell1', 'shell2', 'toplever', 'trigger2', 'barrel', 'flex', 'arrow', 'release', 'rest', 'cam1', 'cam2', 'mag']) { const o = rifle.getObjectByName(k) || (NAMES[k] && rifle.getObjectByName(NAMES[k])); r[k === 'rest' ? 'fork' : k] = o; if (o) o.userData.home ||= o.position.clone(); }
  r.gun = { action: 'bolt', lift: 1.15, travel: .085, cycle: 1.35, hold: .205, kick: 1, ...(rifle.userData.stock ? rifle.userData : rifle.getObjectByName('rifle').userData) }; return r;
}
// Sets bolt, lever and hammer. c: 0..1 through the working of the action (1 = at rest); shot: seconds since the shot.
export function poseAction(r, c, shot, loaded) {
  const act = r.gun.action; let swing = 0; // how far the lever is open
  if (WORK[act]) return WORK[act](r, c, shot), 0;
  if (act === 'bolt') { // lift the handle, draw it back, push it home, turn it down
    const lift = smooth(.14, .26, c) * (1 - smooth(.72, .84, c)), back = smooth(.28, .46, c) * (1 - smooth(.52, .70, c)); r.bolt.rotation.z = c < 1 ? -lift * r.gun.lift : 0; r.bolt.position.z = c < 1 ? -back * r.gun.travel : 0;
  } else if (act === 'lever') { // the lever swings down and forward, drives the bolt back and cocks the hammer
    swing = c < 1 ? smooth(.10, .34, c) * (1 - smooth(.44, .63, c)) : 0; const back = smooth(.12, .92, swing); r.lever.rotation.x = -swing * r.gun.swing; r.bolt.position.z = -back * r.gun.travel;
    r.hammer.rotation.x = loaded || (c < 1 && c > .3) ? -.5 - .55 * smooth(0, .3, back) : -1.05 * smooth(0, .3, back);
  } else { const s = shot, held = r.locked || 0; r.bolt.position.z = -r.gun.travel * Math.max(smooth(.008, .040, s) * (1 - smooth(.055, .105, s) * (held ? 0 : 1)), held, r.racked || 0); } // gas drives it, too quick for the hand
  return swing;
}
// ---- shotguns, and how far each has got through its work. c as above
const H = (o) => o.userData.home, about = (o, hinge, x) => { o.position.copy(H(o)).sub(H(hinge)).applyAxisAngle(V(1, 0, 0), x).add(H(hinge)); o.rotation.x = x; };
export const pumped = (c) => c < 1 ? smooth(.10, .44, c) * (1 - smooth(.52, .82, c)) : 0; // fore-end: back, then forward
export const opened = (c) => c < 1 ? smooth(.09, .24, c) * (1 - smooth(.76, .87, c)) : 0; // barrels: dropped open, then shut
const WORK = {
  pump(r, c) { // the fore-end drags the bolt back, throws the hull, and lifts the next shell to the chamber
    const b = pumped(c), up1 = c < 1 ? smooth(.44, .56, c) * (1 - smooth(.80, .88, c)) : 0; r.pump.position.z = H(r.pump).z - b * r.gun.travel; r.bolt.position.z = -b * r.gun.travel * .96; r.carrier.rotation.x = -.16 * up1;
    const s = r.shell, k = c < 1 && c > .44 && c < .82 ? smooth(.44, .60, c) : 0; s.position.copy(H(s)); if (k) { s.position.y = lerp(H(s).y, r.gun.bore - .002, k); s.position.z += .035 * smooth(.56, .80, c); s.rotation.x = -.12 * Math.sin(Math.PI * k); } else s.rotation.x = 0; if (r.gun.cap) s.visible = c < .44 ? r.left > 0 : c < .82 ? r.left > 0 : r.left > 1;
  },
  break(r, c) { // top lever aside, barrels down, both hulls out, two fresh shells in, shut
    const o = opened(c), x = o * r.gun.tilt, lev = c < 1 ? smooth(.03, .09, c) * (1 - smooth(.84, .90, c)) : 0, out = c < 1 ? smooth(.20, .25, c) * (1 - smooth(.74, .80, c)) : 0; r.toplever.rotation.y = -.55 * lev; about(r.barrels, r.barrels, x);
    const ax = V(0, 0, 1).applyAxisAngle(V(1, 0, 0), x); about(r.extractor, r.barrels, x); r.extractor.position.addScaledVector(ax, -.008 * out);
    [r.shell1, r.shell2].forEach((s, i) => { about(s, r.barrels, x); s.visible = true; if (c >= 1) return;
      const gone = clamp((c - .235) / .15, 0, 1), inn = smooth(.50 + i * .09, .60 + i * .09, c); // the spent one leaps out and over the shoulder, then the new one is pushed home
      if (c < .42) { s.position.addScaledVector(ax, -.42 * gone); s.position.y += .16 * gone - .55 * gone * gone; s.rotation.x += 5 * gone; s.visible = gone < 1; } else { s.position.addScaledVector(ax, -.075 * (1 - inn)); s.visible = c > .47 + i * .09; } });
  },
  bow(r, c, shot) { const d = r.pull || 0, g = r.gun, k = r.flex.morphTargetInfluences ? r.flex : r.flex.children.find((m) => m.morphTargetInfluences); k.morphTargetInfluences[0] = d;
    const z = lerp(g.nock[0], g.nock[1], d); if (r.arrow.parent === r.rifleRoot || !r.rifleRoot) r.arrow.position.z = z; if (r.release) r.release.position.z = z; if (r.fork) r.fork.rotation.x = -1.35 * smooth(.002, .03, shot) * (c < 1 ? 1 - smooth(.42, .55, c) : 1 - smooth(1.2, 1.5, shot));
    if (g.axle) for (const [n, s] of [['cam1', 1], ['cam2', -1]]) { const m = r[n]; m.position.copy(H(m)); m.position.y += s * g.axle[2] * d; m.position.z += g.axle[3] * d; m.rotation.x = -s * g.turn * d; } },
};
export class HunterMotion {
  constructor(root, rifle, { firstPerson = false } = {}) {
    this.root = root; this.fp = firstPerson; this.b = {}; this.rest = {};
    root.updateMatrixWorld(true);
    const inv = root.matrixWorld.clone().invert();
    root.traverse((o) => {
      if (o.isBone || (o.name in BONES)) {
        const m = inv.clone().multiply(o.matrixWorld), p = V(), q = new Quaternion(); m.decompose(p, q, V());
        this.b[o.name] = o; this.rest[o.name] = { p, q, lp: o.position.clone(), lq: o.quaternion.clone() };
      }
      if (o.morphTargetDictionary && 'blink' in o.morphTargetDictionary) (this.blinkers ||= []).push(o);
    });
    this.info = {}; root.traverse((o) => { if (o.userData?.landmarks) this.info = o.userData; });
    this.t = Math.random() * 9; this.speed = 0; this.targetSpeed = 0; this.phase = 0; this.aim = false; this.a = 0; this.kick = 0; this.shot = 9; this.cyc = 9; this.look = { x: 0, y: 0 }; this.nextBlink = 2; this.loaded = true;
    this.arms = ['Left', 'Right'].map((s) => this.#arm(s)); this.legs = ['Left', 'Right'].map((s) => this.#leg(s));
    // first person: how the rifle trails the view (lag), is thrown by the shot (push, climb, side, roll) and comes up when drawn (raise)
    this.feel = { yaw: new Spring(2.1, .55), pitch: new Spring(2.3, .55), push: new Spring(2.7, .62), climb: new Spring(2.2, .60), side: new Spring(2.4, .5), roll: new Spring(2.2, .45), raise: new Spring(1.15, .80) }; this.calm = 1;
    this.eye = V(...(this.info.landmarks?.eye || [0.031, 1.69, 0.14]));
    this.setRifle(rifle);
  }
  setRifle(rifle) {
    if (this.rifle && this.rifle !== rifle) this.rifle.removeFromParent();
    this.rifle = rifle; Object.assign(this, rifleParts(rifle));
    this.root.add(rifle); this.shot = this.cyc = 9; this.kick = 0; this.loaded = true; this.rounds = this.gun.shots || 1; this.left = this.gun.cap || 0; this.re = null; this.eq = null; this.racked = 0; this.locked = 0; this.pull = 0; if (this.arrow) { this.arrow.visible = true; this.arrow.position.copy(H(this.arrow)); this.arrow.rotation.set(0, 0, 0); } this.#grips(); this.feel.raise.x = this.fp ? this.calm : 0; this.equip(true); this.update(0);
  }
  // what a pistol or shotgun is doing now: 'equip' | 'idle' | 'fire' | 'reload' | 'empty'. Read it, never set it: it follows from the count and the clocks, so the motion, the sounds and the ammo counter cannot disagree
  get state() { const work = this.gun.type === 'shotgun' && (this.cyc < this.gun.cycle || (this.gun.action === 'pump' && !this.loaded && this.shot < .5)); return this.eq ? 'equip' : this.re ? 'reload' : this.shot < .22 ? 'fire' : work ? this.gun.action === 'break' || this.shot > 1.6 ? 'reload' : 'fire' : (this.gun.cap ? this.left < 1 : this.gun.type === 'shotgun' && !this.loaded) ? 'empty' : 'idle'; }
  // up into the hands. With rack it is also made ready: the left hand works the pistol's slide or the pump's fore-end once, and the double comes up open with two shells in it and snaps shut
  equip(rack = false) { const { type, action, cycle } = this.gun; if (!this.fp || this.re) return;
    if (type === 'shotgun') { if (this.cyc < cycle) return; rack &&= this.gun.cap ? this.left > 0 : this.loaded; this.feel.raise.x = this.calm; this.feel.raise.v = 0; if (rack && action === 'break') this.cyc = cycle * SHUT; this.eq = { t: 0, work: rack && action, end: !rack ? .38 : action === 'break' ? OPEN + cycle * (1 - SHUT) : PUMP + cycle + .05 }; return; }
    if (type !== 'pistol') return; this.feel.raise.x = this.calm; this.feel.raise.v = 0; this.eq = { t: 0, rack: rack && this.left > 0, end: rack && this.left > 0 ? RACK.end : .38 }; }
  // the magazine is out of the grip
  get bare() { return !!this.re && this.gun.type === 'pistol' && this.re.t > .16 && this.re.t < 1.02; }
  #equip(dt) {
    const E = this.eq; this.racked = 0; if (!E) return; const was = E.t; E.t += dt; const at = (x) => was < x && E.t >= x;
    if (E.rack) { this.racked = smooth(RACK.back, RACK.held, E.t) * (1 - smooth(RACK.go, RACK.go + .05, E.t)); if (at(RACK.held)) { this.jolt(.008, .02); this.onpart?.('slide'); } if (at(RACK.go + .04)) this.jolt(-.012, -.03); }
    if (E.work === 'pump' && at(PUMP)) { this.cyc = 0; this.onpart?.('rack'); } if (E.work === 'break') { if (E.t < OPEN) this.cyc = this.gun.cycle * SHUT; if (at(OPEN + this.gun.cycle * (.84 - SHUT))) this.onpart?.('shut'); }
    if (E.t >= E.end) { this.eq = null; this.racked = 0; }
  }
  // ---- something other than the gun in a hand: h.take({ group, Left: { node, grip }, Right: { node, grip }, both }); h.drop(). grip as in #grips, in the node's own space.
  // The group rides in hunter space and moves itself; the hand stays on its node. The gun waits in the right hand, or goes away below when both hands (or a bow's left hand) are needed, or away is set
  take(T) { this.drop(true); for (const [i, s] of [[0, 'Left'], [1, 'Right']]) if (T[s]) T[s].g ||= this.#close(this.arms[i], T[s].grip); this.tool = T; T.gone = false; this.root.add(T.group); }
  drop(now) { const T = this.tool; if (!T) return; T.gone = true; if (now) { T.group.removeFromParent(); this.tool = null; this.tk = 0; } }
  #tool(dt) { const T = this.tool, on = T && !T.gone ? 1 : 0, low = this.away || (on && (T.both || this.gun.type === 'bow')) ? 1 : 0; this.tk = clamp((this.tk || 0) + (on ? dt / .42 : -dt / .24), 0, 1); this.st = !T && this.away ? 1 : clamp((this.st || 0) + (low ? dt / .28 : -dt / .30), 0, 1); if (T && T.gone && !this.tk) this.drop(true); }
  // the view turned by this much (radians): the rifle follows late, and a heavy one later
  turnBy(yaw, pitch) { const f = this.feel, k = .55 * (this.gun.heft || 1) * this.calm; f.yaw.x = clamp(f.yaw.x - yaw * k, -.16, .16); f.pitch.x = clamp(f.pitch.x + pitch * k, -.12, .12); }
  jolt(push, roll) { const f = this.feel, c = this.calm; f.push.kick(push * c); f.roll.kick(roll * c); }
  // ---- anatomy measured from the rest pose
  #arm(s) {
    const r = this.rest, S = r[s + 'Arm'].p, E = r[s + 'ForeArm'].p, H = r[s + 'Hand'].p, d0 = E.clone().sub(S), d1 = H.clone().sub(E), n = d0.clone().cross(d1).normalize();
    const f = (k) => r[s + 'Hand' + k].p, mid = f('Middle1').clone().add(f('Ring1')).multiplyScalar(0.5), D = mid.clone().sub(H).normalize();
    let N = f('Index1').clone().sub(H).cross(f('Pinky1').clone().sub(H)).normalize(); const tip = f('Middle3').clone().sub(f('Middle1')); if (N.dot(tip) < 0) N.negate(); // N leaves the palm
    N.addScaledVector(D, -N.dot(D)).normalize();
    const palm = H.clone().lerp(mid, 0.86).addScaledVector(N, 0.016), q = basis(D, N), hq = r[s + 'Hand'].q;
    const fingers = ['Index', 'Middle', 'Ring', 'Pinky', 'Thumb'].map((k) => {
      const j = [1, 2, 3].map((i) => r[s + 'Hand' + k + i]), y3 = up.clone().applyQuaternion(j[2].q), end = j[2].p.clone().addScaledVector(y3, k === 'Thumb' ? 0.026 : 0.021);
      const dir = j[1].p.clone().sub(j[0].p).normalize(), ax = k === 'Thumb' ? dir.clone().cross(N.clone().multiplyScalar(.45).add(f('Index1').clone().sub(f('Thumb2')).normalize())).normalize() : dir.clone().cross(N).normalize();
      return { k, j, end, ax, r: k === 'Thumb' ? 0.0100 : k === 'Pinky' ? 0.0072 : 0.0085, names: [1, 2, 3].map((i) => s + 'Hand' + k + i) };
    });
    return { D, N, s, sgn: s === 'Left' ? 1 : -1, l0: d0.length(), l1: d1.length(), u: basis(d0, n).invert().multiply(r[s + 'Arm'].q), f: basis(d1, n).invert().multiply(r[s + 'ForeArm'].q), H, q, hand: q.clone().invert().multiply(hq), palm: palm.sub(H).applyQuaternion(q.clone().invert()), hq, fingers };
  }
  #leg(s) {
    const r = this.rest, S = r[s + 'UpLeg'].p, E = r[s + 'Leg'].p, H = r[s + 'Foot'].p, d0 = E.clone().sub(S), d1 = H.clone().sub(E), fwd = V(0, 0, 1);
    return { s, sgn: s === 'Left' ? 1 : -1, l0: d0.length(), l1: d1.length(), u: basis(d0, fwd).invert().multiply(r[s + 'UpLeg'].q), f: basis(d1, fwd).invert().multiply(r[s + 'Leg'].q), foot: H };
  }
  // ---- how each hand sits on the rifle (rifle space: +Z muzzle, +Y up, +X the shooter's left)
  #grips() {
    this.fit = {}; const kind = this.gun.type; if (kind === 'pistol' || kind === 'bow') return this[kind === 'bow' ? 'bowGrips' : 'pistolGrips']((a, g) => this.#close(this.arms[a], g));
    const right = { D: V(0.30, -0.42, 0.86), N: V(0.93, 0.05, -0.30), at: V(-0.025, -0.032, -0.074), pre: {}, reach: { Index: V(-0.007, -0.027, this.trigger.position.z - .006) } };
    const left = { D: V(-0.62, 0.12, 0.77), N: V(0.10, 0.99, -0.06), at: V(0.016, this.#under(this.gun.hold) - .0025, this.gun.hold), pre: {} };
    if (kind === 'shotgun') { right.at.add(V(-.001, -.008, -.006)); right.pre.Thumb = [2, 10, 10]; } // the thumb lies along the side, clear of the sights
    if (kind === 'shotgun') Object.assign(left, this.gun.action === 'pump' ? { D: V(-.80, .02, .60), N: V(.02, 1, -.02) } : { D: V(-.76, .02, .65), N: V(.02, 1, -.02) }, { at: V(this.gun.action === 'pump' ? -.010 : -.012, this.#under(this.gun.hold) - .0015, this.gun.hold), via: { Thumb: [V(this.#side(this.gun.hold) + .010, this.#under(this.gun.hold) + .016, this.gun.hold + .030), V(this.#side(this.gun.hold) + .009, this.#under(this.gun.hold) + .034, this.gun.hold + .066)] } });
    this.palm = right.at;
    const knob = { D: V(0.42, -0.30, 0.86), N: V(0.55, 0.55, 0.35), at: V(0, 0, 0), pre: { Index: [42, 52, 30], Middle: [55, 66, 40], Ring: [66, 78, 45], Pinky: [70, 80, 45], Thumb: [22, 20, 22] }, set: true };
    this.grip = { Left: this.#close(this.arms[0], left), Right: this.#close(this.arms[1], right), Knob: this.#close(this.arms[1], knob) }; if (this.gun.action === 'pump') this.grip.Feed = this.#close(this.arms[0], { D: V(-.42, .52, .74), N: V(-.35, .80, -.48), at: V(0, 0, 0), pre: { Index: [30, 38, 20], Middle: [36, 44, 24], Ring: [50, 60, 30], Pinky: [58, 66, 34], Thumb: [14, 18, 14] }, set: true });
  }
  pistolGrips(close) { // both hands round one grip: the right holds it, the left fills the bare side and folds over the right hand's fingers
    const g = this.gun.grip, at = (t, f, x) => V(x, g.o[0] + g.d[0] * t + g.f[0] * f, g.o[1] + g.d[1] * t + g.f[1] * f), row = (t, k) => { const u = clamp((t - g.rows[0][0]) / (g.rows.at(-1)[0] - g.rows[0][0]) * (g.rows.length - 1), 0, g.rows.length - 1.001), i = u | 0; return lerp(g.rows[i][k], g.rows[i + 1][k], u - i); };
    const solid = (over) => (p) => { const y = p.y - g.o[0], z = p.z - g.o[1], t = y * g.d[0] + z * g.d[1], f = y * g.f[0] + z * g.f[1], a = row(t, 1), b = row(t, 2), m = (a + b) / 2, h = (a - b) / 2, wx = row(t, 3), more = over ? over * smooth(-.012, .008, f - p.x * .6) : 0, r = Math.pow(Math.pow(Math.abs(p.x) / (wx + more), 2.6) + Math.pow(Math.abs(f - m) / (h + more), 2.6), 1 / 2.6) || 1e-6, d = Math.hypot(p.x, f - m) * (1 - 1 / r), cut = Math.max(t - .104, 0), body = Math.max(Math.abs(p.x) - .0148, .010 - p.y, p.y - .034, p.z - .15, -.058 - p.z), slide = Math.max(Math.abs(p.x) - .0146, .033 - p.y, p.y - .064), web = Math.max(Math.abs(p.x) - .0145, -.012 - p.y, p.y - .012, (p.z - .006 - 1.35 * (p.y + .002)) / 1.68, -.045 - p.z); return Math.min(Math.hypot(Math.max(d, 0), cut) + Math.min(d, 0), body, slide, web); };
    const T = this.trigger.position, right = { D: V(.20, -.30, .93), N: V(.90, .02, -.30), at: at(.048, -.016, -.0225), pre: {}, solid: solid(0), reach: { Index: V(-.006, T.y - .022, T.z - .010) }, via: { Thumb: [V(.030, .010, -.066), V(.038, .006, .05)] } };
    const left = { D: V(-.30, -.42, .86), N: V(-.90, -.05, -.30), at: at(.036, .006, .0290), pre: {}, via: { Thumb: [V(.026, .022, .09)] }, solid: solid(.0165) };
    this.palm = right.at; this.grip = { Right: close(1, right), Left: close(0, left) }; this.grip.Knob = this.grip.Right;
    this.grip.Feed = close(0, { D: V(-.62, .20, .76), N: V(-g.d[0] * 0 - .10, -g.d[0], -g.d[1]), at: V(0, 0, 0), pre: { Index: [8, 30, 18], Middle: [10, 32, 20], Ring: [14, 34, 20], Pinky: [18, 36, 22], Thumb: [6, 12, 10] }, set: true }); // under a fresh magazine
    this.rackAt = this.gun.sight === 'dot' ? .085 : .060; this.grip.Rack = close(0, { D: V(-.42, .62, .66), N: V(-.86, -.48, -.10), at: V(0, 0, 0), pre: { Index: [40, 46, 26], Middle: [42, 48, 28], Ring: [46, 50, 30], Pinky: [50, 54, 32], Thumb: [10, 14, 12] }, set: true }); // on the front of the slide from the left, so the arm stays out of the picture
  }
  bowGrips(close) { // the left hand pushes the handle, the right holds the string (or the release) behind the arrow
    const s = this.gun.handle, solid = (p) => { const u = clamp((p.y - s[0][0]) / (s.at(-1)[0] - s[0][0]) * (s.length - 1), 0, s.length - 1.001), i = u | 0, k = (c) => lerp(s[i][c], s[i + 1][c], u - i), m = (k(1) + k(2)) / 2, h = (k(1) - k(2)) / 2, z = p.z - m, r = Math.pow(Math.pow(Math.abs(p.x) / k(3), 2.4) + Math.pow(Math.abs(z) / h, 2.4), 1 / 2.4) || 1e-6; return Math.hypot(p.x, z) * (1 - 1 / r); };
    const left = { D: V(-.30, .10, .95), N: V(-.93, -.02, -.30), at: V(.0215, -.021, .0080), pre: {}, solid }; const rel = !!this.release;
    const right = { D: V(.34, .06, .93), N: V(.92, -.06, -.34), at: rel ? V(-.020, -.014, -.075) : V(-.016, -.012, -.078), pre: rel ? { Index: [48, 74, 38], Middle: [52, 78, 40], Ring: [56, 80, 40], Pinky: [60, 82, 42], Thumb: [16, 22, 14] } : { Index: [14, 72, 34], Middle: [18, 74, 36], Ring: [24, 76, 38], Pinky: [62, 80, 45], Thumb: [26, 30, 34] }, set: true };
    this.palm = right.at; this.grip = { Left: close(0, left), Right: close(1, right) }; this.grip.Knob = this.grip.Right; this.rifleRoot = this.arrow.parent;
  }
  #under(z) { const s = this.gun.fore && z > this.gun.fore[0][0] ? this.gun.fore : this.gun.stock, u = clamp((z - s[0][0]) / (s.at(-1)[0] - s[0][0]) * (s.length - 1), 0, s.length - 1.001), i = u | 0; return lerp(s[i][2], s[i + 1][2], u - i); }
  #side(z) { const s = this.gun.fore && z > this.gun.fore[0][0] ? this.gun.fore : this.gun.stock, u = clamp((z - s[0][0]) / (s.at(-1)[0] - s[0][0]) * (s.length - 1), 0, s.length - 1.001), i = u | 0; return lerp(s[i][3], s[i + 1][3], u - i); }
  stockDistance(p) { // rough distance to the stock, or to the barrel and action above it
    const s = this.gun.fore && p.z > this.gun.fore[0][0] - .02 ? this.gun.fore : this.gun.stock, n = s.length, u = clamp((p.z - s[0][0]) / (s[n - 1][0] - s[0][0]) * (n - 1), 0, n - 1.001), i = u | 0, f = u - i, k = (c) => lerp(s[i][c], s[i + 1][c], f), h = (k(1) - k(2)) / 2, y = p.y - (k(1) + k(2)) / 2, w = k(3), e = this.gun.exp;
    const rho = Math.pow(Math.pow(Math.abs(p.x) / w, e) + Math.pow(Math.abs(y) / h, e), 1 / e) || 1e-6, d = Math.hypot(p.x, y) * (1 - 1 / rho), act = p.z > -0.06 ? Math.hypot(Math.max(0, Math.abs(p.x) - (this.gun.twin || 0)), p.y - this.gun.bore) - 0.0155 : 9;
    return Math.min(rho < 0.02 ? -h : d, act);
  }
  solidOf = (p) => this.stockDistance(p);
  #close(arm, g) {
    const q = basis(g.D, g.N.clone().normalize()), wrist = g.at.clone().sub(arm.palm.clone().applyQuaternion(q)), R = q.clone().multiply(arm.q.clone().invert()); // rest space -> rifle space
    const T = (p) => p.clone().sub(arm.H).applyQuaternion(R).add(wrist), rot = {};
    for (const f of arm.fingers) {
      if (g.via?.[f.k]) { // a thumb laid along a surface: the first joint points at one spot, the outer two at the next
        const back = R.clone().invert(), at = T(f.j[0].p), was = new Quaternion(); [...f.j.map((j) => j.p), f.end].slice(1).forEach((p, i) => { const d0 = p.clone().sub(f.j[i].p), len = d0.length(), to = g.via[f.k][Math.min(i, g.via[f.k].length - 1)].clone().sub(at).normalize(), c = new Quaternion().setFromUnitVectors(d0.normalize(), to.clone().applyQuaternion(back)), w = was.clone().invert().multiply(c), r = this.rest[f.names[i]].q; at.addScaledVector(to, len); was.copy(c); rot[f.names[i]] = this.rest[f.names[i]].lq.clone().multiply(r.clone().invert().multiply(w).multiply(r)); }); continue;
      }
      const P0 = f.j[0].p, d1 = f.j[1].p.clone().sub(P0).normalize(), spread = f.k === 'Thumb' ? new Quaternion() : new Quaternion().setFromUnitVectors(d1, d1.clone().lerp(arm.D.clone().addScaledVector(arm.N, d1.dot(arm.N)), .75).normalize());
      const P = [...f.j.map((j) => j.p), f.end].map((p) => p.clone().sub(P0).applyQuaternion(spread).add(P0)); let ax = f.ax.clone().applyQuaternion(spread);
      if (f.k === 'Thumb' && !g.set) { const c = T(P[2]), y = clamp(c.y, -.03, .02), to = V(-c.x, y - c.y, 0).applyQuaternion(R.clone().invert()); ax = P[2].clone().sub(P[0]).cross(to).normalize(); } // the thumb closes towards the wood
      const ang = [0, 0, 0], lim = f.k === 'Thumb' ? [38, 46, 50] : [82, 100, 62], pre = g.pre[f.k];
      const pose = () => { const o = [P[0].clone()], c = new Quaternion(); for (let i = 0; i < 3; i++) { c.multiply(new Quaternion().setFromAxisAngle(ax, ang[i] * Math.PI / 180)); o.push(P[i + 1].clone().sub(P[i]).applyQuaternion(c).add(o[i])); } return o; };
      const hits = (from) => { const o = pose(); for (let i = from; i < 3; i++) for (const u of [0.35, 0.7, 1]) if ((g.solid || this.solidOf)(T(o[i].clone().lerp(o[i + 1], u))) < f.r * .85) return true; return false; };
      if (g.reach?.[f.k]) { // trigger finger: find the joint angles that reach the trigger while staying outside the wood
        const side = new Quaternion(), ax0 = ax.clone(), base = P.map((p) => p.clone()), goal = g.reach[f.k], x = [0, 0, 0, 0], lo = [-28, -25, 0, 0], hi = [28, 80, 90, 55];
        const cost = () => { side.setFromAxisAngle(arm.N, x[0] * Math.PI / 180); ax.copy(ax0).applyQuaternion(side); base.forEach((p, i) => P[i].copy(p).sub(P0).applyQuaternion(side).add(P0)); ang[0] = x[1]; ang[1] = x[2]; ang[2] = x[3]; const o = pose(); let c = T(o[3].clone()).distanceTo(goal) * 1e3; for (let i = 0; i < 3; i++) for (const u of [.2, .4, .6, .8, 1]) c += Math.max(0, f.r * .9 - (g.solid || this.solidOf)(T(o[i].clone().lerp(o[i + 1], u)))) * .9e3; return c + Math.abs(x[3] - x[2] * .6) * .03; };
        let win = 1e9, keep; for (const s0 of [-22, 0, 22]) for (const a0 of [-22, 10, 40]) { x[0] = s0; x[1] = a0; x[2] = 15; x[3] = 9; let best = cost(); for (let st = 16; st > .5; st *= .6) for (let n = 0; n < 6; n++) for (let i = 0; i < 4; i++) for (const s of [-st, st]) { const old = x[i]; x[i] = clamp(old + s, lo[i], hi[i]); const c = cost(); if (c < best) best = c; else x[i] = old; }
          if (best < win) { win = best; keep = [...x]; } }
        keep.forEach((v, i) => { x[i] = v; }); (this.fit ||= {})[f.k] = win;
        cost(); spread.premultiply(side);
      } else if (pre) pre.forEach((a, i) => { ang[i] = a; });
      else if (!g.set) { // curl the whole finger until it touches the wood, then settle the outer joints onto it
        while (ang[0] > -30 && hits(1)) ang[0] -= 2;
        const a0 = ang[0]; let c = 0; for (; c < 1; c += .02) { lim.forEach((l, i) => { ang[i] = (i ? 0 : a0) + (l - (i ? 0 : a0)) * c; }); if (hits(1)) break; }
        c = Math.max(0, c - .02); lim.forEach((l, i) => { ang[i] = (i ? 0 : a0) + (l - (i ? 0 : a0)) * c; });
        for (const i of [1, 2]) while (ang[i] < lim[i]) { ang[i] += 2; if (hits(i)) { ang[i] -= 2; break; } }
      }
      f.names.forEach((n, i) => { const r = this.rest[n].q, w = new Quaternion().setFromAxisAngle(ax, ang[i] * Math.PI / 180); if (!i) w.multiply(spread); else w.premultiply(spread.clone().invert()).multiply(spread);
        rot[n] = this.rest[n].lq.clone().multiply(r.clone().invert().multiply(w).multiply(r)); });
    }
    return { q, wrist, rot };
  }
  // ---- helpers that set a bone from a pose in hunter space
  #world(n) { const b = this.b[n]; const p = V(), q = new Quaternion(); m4.copy(this.inv).multiply(b.matrixWorld).decompose(p, q, V()); return { p, q }; }
  #world2(o) { const p = V(), q = new Quaternion(); m4.copy(this.inv).multiply(o.matrixWorld).decompose(p, q, V()); return { p, q }; }
  #turn(n, q) { const r = this.rest[n]; this.b[n].quaternion.copy(r.lq).multiply(r.q.clone().invert().multiply(q).multiply(r.q)); }
  #setQ(n, q) { const pq = this.#world(this.b[n].parent.name).q; this.b[n].quaternion.copy(pq.invert().multiply(q)); this.b[n].updateMatrixWorld(true); }
  #limb(A, S, H, pole) { // two bones: where the elbow or knee goes
    const d = H.clone().sub(S), L = clamp(d.length(), 0.05, (A.l0 + A.l1) * 0.999), x = d.normalize(), a = (A.l0 * A.l0 + L * L - A.l1 * A.l1) / (2 * L), h = Math.sqrt(Math.max(0, A.l0 * A.l0 - a * a)), y = pole.clone().addScaledVector(x, -pole.dot(x)).normalize();
    return { E: S.clone().addScaledVector(x, a).addScaledVector(y, h), end: S.clone().addScaledVector(x, L), y, x };
  }
  fire() { if (this.re && this.left > 0 && this.gun.action === 'pump') this.re.stop = true; if (this.shot < (this.gun.gap ?? 0.5) || this.busy || !this.loaded || (this.gun.action === 'bow' && this.pull < .97)) return false; this.shot = 0; this.loaded = --this.rounds > 0; if (this.gun.cap) this.left = Math.max(0, this.left - 1); this.kick = this.gun.kick;
    const f = this.feel, g = this.gun.kick * this.calm, r = () => Math.random() * 2 - 1; const [P, C, S, R] = KICK[this.gun.type] || KICK.rifle; f.push.kick(P * g); f.climb.kick(C * g); f.side.kick(S * g * (r() - .35)); f.roll.kick(R * g * (r() * .6 - .5)); return true; }
  // ---- filling it again: shells pushed one by one into the pump, or a whole new magazine for a pistol. reload() starts it; pulling the trigger stops the pump early
  get full() { return !this.gun.cap || this.left >= this.gun.cap; }
  reload() { if (this.full || this.re || this.cyc < this.gun.cycle || this.shot < .2) return false; this.re = { t: 0, empty: this.left < 1, need: this.gun.cap - this.left, done: 0 }; return true; }
  #reload(dt) {
    const R = this.re; if (!R) return; const was = R.t, at = (x) => was < x && R.t >= x; R.t += dt;
    if (this.gun.action === 'pump') {
      if (!R.out && R.t >= FEED[0] + (R.done + .78) * FEED[1]) { R.done++; this.left++; this.jolt(.004, -.012); this.onpart?.('shell'); if (R.done >= R.need || R.stop) R.out = FEED[0] + R.done * FEED[1]; }
      if (R.out && R.t > R.out + .30) { this.re = null; if (R.empty) { this.cyc = 0; this.onpart?.('rack'); } } return;
    }
    if (at(.16)) this.onpart?.('drop'); if (at(1.02)) { this.left = this.gun.cap; this.jolt(-.006, .016); this.feel.climb.kick(.016 * this.calm); this.onpart?.('seat'); } if (R.empty && at(1.30)) { this.jolt(-.012, -.02); this.onpart?.('slide'); } if (R.t > 1.62) this.re = null;
  }

  cycleAction() { if (this.busy || this.gun.action === 'semi') return false; this.cyc = 0; return true; }
  get busy() { return this.cyc < this.gun.cycle || !!this.re || !!this.eq || !!this.tool; }
  update(dt) {
    dt = this.dt = Math.min(dt, 0.05); this.t += dt; this.shot += dt; const pc = this.cyc; this.cyc += dt; const cl = this.gun.cycle; if (this.gun.action === 'semi' ? this.shot > .12 : pc < cl * .6 && this.cyc >= cl * .6) { this.loaded = !this.gun.cap || this.left > 0; this.rounds = this.gun.shots || 1; }
    this.#equip(dt); this.#reload(dt); this.locked = this.gun.cap && this.gun.action === 'semi' && (this.re ? this.re.empty && this.re.t < 1.30 : this.left < 1 && this.shot > .03) ? 1 : 0;
    if (this.fp) { // the action itself knocks the rifle about: drawn back against the stop, then slammed home
      const act = this.gun.action, lev = act === 'lever', hit = (c) => pc < cl * c && this.cyc >= cl * c; if (act === 'pump') { if (hit(.42)) this.jolt(.020, .030); if (hit(.81)) this.jolt(-.024, -.030); } else if (act === 'break') { if (hit(.23)) this.jolt(.006, .030); if (hit(.86)) this.jolt(.014, -.045); } else if (act !== 'semi' && act !== 'bow') { if (hit(lev ? .32 : .45)) this.jolt(.010, .030); if (hit(lev ? .61 : .69)) this.jolt(-.014, -.035); }
      for (const k in this.feel) this.feel[k].step(dt);
      if (this.w > .3) { const p = (this.phase * 2 + .1) % 1, q = this.step0 ?? p; if (p < q) { this.feel.climb.kick(-.007 * this.w * this.calm); this.feel.roll.kick((this.phase < .5 ? .010 : -.010) * this.w * this.calm); } this.step0 = p; }
    }
    this.speed = damp(this.speed, this.targetSpeed, 4, dt); this.a = damp(this.a, this.aim && !(this.fp && this.busy) ? 1 : 0, this.fp ? 11 : 7, dt); this.kick = damp(this.kick, 0, 9, dt);
    if (this.gun.action === 'bow') { // drawing: slow through the hard middle, easy at the end; let go: the string is home in a hundredth of a second and hums
      if (this.shot < .6) { this.pull = Math.max(0, 1 - this.shot / .014) + (this.shot > .014 ? Math.sin(this.shot * 190) * .022 * Math.exp(-this.shot * 9) : 0); this.drawn = 0; } else { const go = this.aim && !this.busy && this.loaded && this.a > .35; this.drawn = clamp((this.drawn || 0) + dt / (go ? .95 : -.45), 0, 1); this.pull = smooth(0, 1, this.drawn); }
    }
    const t = this.t, w = smooth(0.05, 0.9, this.speed), T = lerp(1.25, 1.02, smooth(0.4, 1.6, this.speed)); this.phase = (this.phase + dt / T * (this.speed > .04 ? 1 : 0)) % 1;
    this.root.updateMatrixWorld(true); this.inv = this.root.matrixWorld.clone().invert(); this.w = w; this.T = T;
    const a = smooth(0, 1, this.a), br = Math.sin(t * 1.55), ph = this.phase * 2 * Math.PI, k = this.kick * smooth(0, .05, this.shot);
    if (!this.fp) this.#body(a, br, ph, w, k);
    else this.b.Hips.position.copy(this.rest.Hips.lp).add(this.gun.type === 'bow' ? V(-.03 * a, -.05 + .03 * a, .27 + .02 * a) : this.gun.type === 'pistol' ? V(.02 - .04 * a, -.05 + .05 * a, .20 + .03 * a) : this.gun.action === 'pump' ? V(-.02, -.05 + .05 * a, .33 - .15 * a) : V(.02, -.05 + .05 * a, .27 - .13 * a)); // out of view, so the arms can sit where they look best
    if (this.fp) { this.#tool(dt); if (this.tk) this.b.Hips.position.lerp(V(0, -.03, .17).add(this.rest.Hips.lp), smooth(0, 1, this.tk) * (this.tool?.both || this.st > .5 ? 1 : .45)); }
    this.root.updateMatrixWorld(true);
    this.#hold(a, br, ph, w, k);
    this.#blink(dt);
  }
  #body(a, br, ph, w, k) {
    const { b, rest } = this, sway = Math.sin(this.t * .42) * (1 - w) * (1 - a * .7), hip = b.Hips;
    hip.position.copy(rest.Hips.lp).add(V(sway * .012 + Math.sin(ph) * .016 * w, -.022 - .012 * a - w * (.012 + .018 * Math.cos(2 * ph)), -.01 * a - .022 * k));
    const yaw = -.62 * a; // aiming: feet and hips turn side on, the chest less
    this.#turn('Hips', euler(.02 * w, yaw + Math.sin(ph) * .07 * w, Math.sin(ph) * .035 * w + sway * .012));
    this.#turn('Spine', euler(.05 + .03 * a + .03 * w, -Math.sin(ph) * .06 * w + .02 * a, -sway * .015 - .02 * a));
    this.#turn('Spine1', euler(.03 + .012 * br + .04 * a, -Math.sin(ph) * .05 * w + .05 * a, 0));
    this.#turn('Spine2', euler(.02 + .014 * br + .03 * a - .085 * k, .05 * a - .09 * k, 0));
    const lx = lerp(this.look.x + Math.sin(this.t * .31) * .16 * (1 - w), 0, a), ly = lerp(this.look.y, 0, a);
    this.#turn('Neck', euler(lerp(-.05 + ly * .4, .16, a), lerp(lx * .4, .24, a), lerp(0, .10, a)));
    this.#turn('Head', euler(lerp(-.05 + ly * .6, .04, a), lerp(lx * .6, .20, a), lerp(0, .16, a)));
    this.#turn('LeftShoulder', euler(0, -.12 * a, .06 * a)); this.#turn('RightShoulder', euler(0, -.10 * a, -.18 * a));
    this.root.updateMatrixWorld(true);
    for (const L of this.legs) { // feet: planted while they carry weight, then swung to the next step
      const p = (this.phase + (L.sgn > 0 ? 0 : .5)) % 1, st = .62, stride = this.speed * this.T, sx = L.sgn * lerp(lerp(.125, .150, a), .085, w), lead = L.sgn > 0 ? lerp(.09, .13, a) : lerp(-.07, -.12, a);
      let z, y = 0, pitch = 0;
      if (p < st) { const u = p / st; z = lerp(.5, -.5, u) * stride * st; pitch = u < .16 ? lerp(-.30, 0, u / .16) : u > .62 ? lerp(0, .62, (u - .62) / .38) ** 1.15 : 0; }
      else { const u = (p - st) / (1 - st), e = smooth(0, 1, u); z = lerp(-.5, .5, e) * stride * st; y = Math.sin(Math.PI * u) * .055; pitch = u < .5 ? lerp(.62, .1, u * 2) : lerp(.1, -.30, u * 2 - 1); }
      z *= 1; pitch *= w; const toe = L.sgn * .20 * (1 - w) - .62 * a * .8 + L.sgn * .06 * w, H = V(sx, L.foot.y, 0);
      // roll over the toe or the heel, so the sole stays on the ground
      const len = pitch > 0 ? .13 : -.055, lift = L.foot.y * Math.cos(pitch) + Math.sin(pitch) * len - (pitch > 0 ? .004 : 0);
      H.y = lerp(L.foot.y, lift + y, w); H.z = lerp(lead, z + (len - len * Math.cos(pitch)) - .01, w);
      if (a) { const x = H.x, zz = H.z; H.x = lerp(x, x * Math.cos(yaw) + zz * Math.sin(yaw), a); H.z = lerp(zz, -x * Math.sin(yaw) + zz * Math.cos(yaw), a); }
      const S = this.#world(L.s + 'UpLeg').p, pole = V(Math.sin(toe) * 1.0 + L.sgn * .10, 0, 1), g = this.#limb(L, S, H, pole);
      this.#setQ(L.s + 'UpLeg', basis(g.E.clone().sub(S), pole).multiply(L.u)); this.#setQ(L.s + 'Leg', basis(g.end.clone().sub(g.E), pole).multiply(L.f));
      this.#setQ(L.s + 'Foot', euler(pitch, toe, 0).multiply(this.rest[L.s + 'Foot'].q)); b[L.s + 'ToeBase'].quaternion.copy(this.rest[L.s + 'ToeBase'].lq).multiply(new Quaternion().setFromAxisAngle(V(1, 0, 0), -Math.max(0, pitch) * .55));
    }
    this.root.updateMatrixWorld(true);
  }
  eyes() { const h = this.#world('Head'), r = this.rest.Head, q = h.q.clone().multiply(r.q.clone().invert()), f = (s) => V(this.eye.x * s, this.eye.y, this.eye.z).sub(r.p).applyQuaternion(q).add(h.p); return { right: f(-1), mid: f(0), q }; }
  #hold(a, br, ph, w, k) {
    const c = clamp(this.cyc / this.gun.cycle, 0, 1), act = this.gun.action, work = c < 1 ? smooth(0, .12, c) * (1 - smooth(.88, 1, c)) : 0, eye = this.eyes(), E = this.gun.eyepiece, sc = this.gun.scope, R = this.rifle; let p, q, pa, qa;
    if (this.fp) {
      // carried low on the right; aimed: the scope comes up to the eye
      const t0 = this.t, o = this.eye, F = this.feel, lag = 1 - .80 * a, rise = F.raise.x; p = V(-.092, o.y - .190, .545).add(V(Math.sin(ph) * .013 * w, -Math.abs(Math.sin(ph)) * .014 * w + br * .0024, Math.sin(2 * ph) * .006 * w)); q = euler(-.055 + br * .003, .150 + Math.sin(ph) * .022 * w, .06 + Math.sin(ph) * .020 * w);
      if (this.gun.type === 'pistol') { p.add(V(.030, .045, -.095)); q = euler(-.10 + br * .003, .16 + Math.sin(ph) * .022 * w, .04 + Math.sin(ph) * .020 * w);
        const still = (1 - w) * this.calm, tip = this.empty = damp(this.empty || 0, this.state === 'empty' ? 1 : 0, 14, this.dt || 0); // idle: the wrists are never quite still. Empty: the hands turn it to show the open slide
        if (this.gun.level) q = euler(-.012 + br * .002, .010 + Math.sin(ph) * .014 * w, .03 + Math.sin(ph) * .014 * w); // with a laser or a light it is held level, so they point where you look
        q.multiply(euler(Math.sin(t0 * .83) * .010 * still - .10 * tip, Math.sin(t0 * .57 + 1) * .014 * still + .06 * tip, Math.sin(t0 * .69 + 2) * .016 * still + .22 * tip)); p.add(V(Math.sin(t0 * .57) * .0022 * still, Math.sin(t0 * .83 + .6) * .0020 * still + .018 * tip, 0)); }
      else if (this.gun.type === 'shotgun') { const still = (1 - w) * this.calm, tip = this.empty = damp(this.empty || 0, this.state === 'empty' ? 1 : 0, 9, this.dt || 0); q.multiply(euler(Math.sin(t0 * .61) * .006 * still - .05 * tip, Math.sin(t0 * .43 + 1) * .008 * still + .04 * tip, Math.sin(t0 * .52 + 2) * .009 * still + .20 * tip)); p.add(V(Math.sin(t0 * .43) * .0016 * still, Math.sin(t0 * .61 + .6) * .0018 * still + .014 * tip, 0)); } // a long gun moves less and slower
      else if (this.gun.type === 'bow') { p.add(V(.120, .000, .060)); q = euler(-.02 + br * .003, -.04 + Math.sin(ph) * .015 * w, .72 + Math.sin(ph) * .020 * w); } // the bow is canted, so the woods stay in view
      const cant = this.gun.cant || 0; pa = V(o.x + sc * Math.sin(cant), o.y - sc * Math.cos(cant), o.z + .085 - (this.gun.fpEye ?? E)); qa = euler(br * .0015, 0, cant); // a bow without a peep is tipped, so its handle leaves the target in view
      p.lerp(pa, a); q.slerp(qa, a);
      p.add(V(F.yaw.x * .16 * lag + F.side.x * .25, -F.pitch.x * .14 * lag + F.climb.x * .09 - .30 * rise, -F.push.x)); // it turns about the shoulder, so it shifts as well as swings
      q.multiply(euler((F.pitch.x * .55 * lag) - F.climb.x * (1 - .45 * a) + .85 * rise, F.yaw.x * .75 * lag + F.side.x, F.yaw.x * -.55 * lag + F.roll.x * (1 - .5 * a) - .35 * rise));
      if (this.eq?.rack) { const e = smooth(.10, .32, this.eq.t) * (1 - smooth(RACK.go + .06, RACK.end, this.eq.t)); p.add(V(.020 * e, .060 * e, .050 * e)); q.multiply(euler(-.10 * e, .10 * e, -.30 * e)); }
      if (this.re) { const R = this.re, e = act === 'pump' ? smooth(0, .30, R.t) * (R.out ? 1 - smooth(R.out, R.out + .30, R.t) : 1) : smooth(0, .22, R.t) * (1 - smooth(1.32, 1.60, R.t)); if (act === 'pump') { p.add(V(.050 * e, .055 * e, .020 * e)); q.multiply(euler(-.14 * e, .10 * e, 1.05 * e)); } else { p.add(V(.055 * e, .125 * e, .010 * e)); q.multiply(euler(-.34 * e, .22 * e, .50 * e)); } }
      if (this.gun.type === 'bow' && this.pull > .5) { const k = (this.pull - .5) * .0016 * this.calm; p.add(V(Math.sin(t0 * 23) * k * .5, Math.sin(t0 * 31 + 1) * k * .5, 0)); }      // the string hand and the bow arm pull against each other
      if (work && act === 'break') { const o = opened(c); p.add(V(.010 * work, .030 * work, -.03 * work)); q.multiply(euler(-.34 * o, -.16 * work, .10 * work)); } else if (work && act === 'pump') { p.add(V(.012 * work, .010 * work, -.012 * work)); q.multiply(euler(-.09 * work, -.05 * work, .16 * work)); } else if (work && act === 'bow') { q.multiply(euler(0, 0, .10 * work)); } else if (work) { const tip = act === 'lever' ? 1.7 : 1; p.add(V(.030 * work, .012 * work * tip, -.02 * work)); q.multiply(euler(-.10 * work, -.10 * work * tip, .30 * work * tip)); }
    } else {
      const ch = this.#world('Spine2'), cr = this.rest.Spine2, d = ch.q.clone().multiply(cr.q.clone().invert()), at = (v) => v.sub(cr.p).applyQuaternion(d).add(ch.p), sh = this.rest.RightArm.p;
      // carried across the body, muzzle up to the left
      p = at(V(sh.x * .52, sh.y - .315, .235)); q = d.clone().multiply(euler(-.62, .95, -.10 + .02 * br));
      if (this.gun.type === 'bow') { p = at(V(-sh.x * 1.45, sh.y - .470, .150)); q = d.clone().multiply(euler(.16 + .01 * br, -.10, -.16)); } else if (this.gun.type === 'pistol') { p = at(V(sh.x * .25, sh.y - .300, .330)); q = d.clone().multiply(euler(.52 + .01 * br, .12, 0)); } // a bow hangs at the side, a pistol points at the ground ahead
      qa = euler(-.0 - .085 * k + br * .002, .0, .0); pa = eye.right.clone().add(V(0, -sc, .080 - E)); pa.z -= .034 * k;
      p.lerp(pa, a); q.slerp(qa, a); if (work) { p.y -= .015 * work; q.multiply(euler(-.05 * work, 0, .16 * work)); }
    }
    const tk = this.fp ? smooth(0, 1, this.tk || 0) : 0, st = this.fp ? smooth(0, 1, this.st || 0) : 0; if (tk) { p.add(V(-.035 * tk, -.030 * tk, 0)); q.multiply(euler(.05 * tk, -.10 * tk, 0)); } if (st) { p.add(V(-.04 * st, -.46 * st, -.10 * st)); q.multiply(euler(.55 * st, 0, 0)); } if (this.fp) R.visible = st < .98;
    R.position.copy(p); R.quaternion.copy(q);
    const swing = poseAction(this, c, this.shot, this.loaded);
    if (this.trigger) this.trigger.rotation.x = 0; const pull = this.trigger ? smooth(0, .04, this.shot) * (1 - smooth(.12, .3, this.shot)) : 0; if (this.trigger && this.gun.type) (this.trigger2 && this.rounds === 1 ? this.trigger2 : this.trigger).rotation.x = (this.gun.type === 'pistol' ? .26 : .16) * pull;
    if (this.barrel) { const k = smooth(.008, .025, this.shot) * (1 - smooth(.06, .11, this.shot)); this.barrel.position.z = H(this.barrel).z - .004 * k; this.barrel.rotation.x = -.035 * k; }
    for (const A of this.arms) {
      const g = this.grip[A.s]; let hq = q.clone().multiply(g.q), hp = g.wrist.clone().applyQuaternion(q).add(p), kn = 0;
      if (A.s === 'Left' && this.re && this.grip.Feed) kn = this.#feed(A, q, p, hq, hp); // off to the belt and back
      if (A.s === 'Left' && this.eq?.rack) kn = this.#rack(A, q, p, hq, hp);
      if (A.s === 'Left' && act === 'pump') hp.add(V(0, 0, -pumped(c) * this.gun.travel).applyQuaternion(q)); // it rides the fore-end
      if (A.s === 'Left' && act === 'break') { const x = opened(c) * this.gun.tilt, X = V(1, 0, 0), h = H(this.barrels); hp = g.wrist.clone().sub(h).applyAxisAngle(X, x).add(h).applyQuaternion(q).add(p); hq = q.clone().multiply(new Quaternion().setFromAxisAngle(X, x)).multiply(g.q); }
      if (A.s === 'Right' && act === 'break' && c < 1) { // thumb the lever over, then down to the pocket, two shells in, back to the grip
        const at = (o) => o.position.clone().add(V(-.012, .010, -.045)), pocket = V(-.09, -.26, -.10), lever = V(-.004, .066, -.018), k = [[0, null], [.05, lever], [.11, lever], [.22, pocket], [.40, pocket], [.52, at(this.shell1)], [.60, at(this.shell1)], [.63, at(this.shell2)], [.70, at(this.shell2)], [.80, null], [1, null]], home = this.palm; let i = 0; while (i < k.length - 2 && c > k[i + 1][0]) i++; const u = smooth(k[i][0], k[i + 1][0], c), a0 = k[i][1], a1 = k[i + 1][1];
        kn = a0 && a1 ? 1 : a0 ? 1 - u : a1 ? u : 0; if (kn) { const n = this.grip.Knob, tip = (a0 || a1).clone().lerp(a1 || a0, u), nq = q.clone().multiply(n.q); hq.slerp(nq, kn); hp.lerp(tip.applyQuaternion(q).add(p).add(this.knobOffset(A, nq)), kn); }
      }
      if (A.s === 'Right' && act === 'bow') { // the string hand: back with the string, off it at the shot, down for the next arrow
        const n = V(0, this.gun.bore, lerp(this.gun.nock[0], this.gun.nock[1], this.pull)), W = g.wrist.clone(), quiver = V(-.20, -.42, -.22); let at = n.clone().add(W), free = 0;
        if (this.shot < .55 && this.shot > 0 && !(c < 1)) { const f = smooth(0, .10, this.shot); at = V(0, this.gun.bore, this.gun.nock[1]).add(W).add(V(-.035, -.01, -.10).multiplyScalar(f)); this.off = at.clone(); }
        else if (c < 1) { const from = this.off || at, down = smooth(0, .30, c), back = smooth(.40, .82, c); at = from.clone().lerp(quiver.clone().add(W), down).lerp(n.clone().add(W), back); at.x -= .10 * Math.sin(Math.PI * back); free = back; const o = this.arrow; o.visible = c > .33; const e = 1 - smooth(.40, .82, c); o.position.copy(at).sub(W); o.rotation.set(-.75 * e, -.25 * e, 0); } else if (this.loaded) { this.off = null; this.arrow.rotation.set(0, 0, 0); this.arrow.position.copy(n); }
        if (this.shot < .55 && c >= 1) this.arrow.visible = false; else if (c >= 1 && this.loaded) this.arrow.visible = true; if (this.release) this.release.position.copy(at).sub(W);
        hp = at.applyQuaternion(q).add(p); if (!this.fp && a < 1 && c >= 1) { const sh = this.#world('RightArm').p; hq = hq.slerp(basis(V(-.05, -1, .18), V(1, 0, .1)), 1 - a); hp.lerp(sh.add(V(-.05, -(A.l0 + A.l1) * .96, .06)), 1 - a); }
      }
      if (A.s === 'Right' && swing) { // fingers stay in the loop and ride the lever round
        const th = this.lever.rotation.x, X = V(1, 0, 0), at = this.palm.clone().sub(this.lever.position).applyAxisAngle(X, th * .94).add(this.lever.position), gq = new Quaternion().setFromAxisAngle(X, th * .62).multiply(g.q);
        hp = at.sub(A.palm.clone().applyQuaternion(gq)).applyQuaternion(q).add(p); hq = q.clone().multiply(gq);
      }
      if (A.s === 'Right' && c < 1 && act === 'bolt') {
        kn = smooth(0, .13, c) * (1 - smooth(.86, 1, c)); const n = this.grip.Knob, ba = this.bolt.rotation.z, tip = V(-.050, -.028, -.024).applyAxisAngle(V(0, 0, 1), ba).add(V(0, this.gun.bore, this.bolt.position.z)), nq = q.clone().multiply(new Quaternion().setFromAxisAngle(V(0, 0, 1), ba * .55)).multiply(n.q);
        const kp = tip.applyQuaternion(q).add(p).add(this.knobOffset(A, nq)); hq.slerp(nq, kn); hp.lerp(kp, kn); hp.add(V(-.03, -.01, 0).applyQuaternion(q).multiplyScalar(Math.sin(Math.PI * kn) * (kn < 1 ? 1 : 0)));
      }
      const held = tk && this.tool?.[A.s]; if (held) { const hold = this.#world2(held.node), nq = hold.q.clone().multiply(held.g.q); hq.slerp(nq, tk); hp.lerp(held.g.wrist.clone().applyQuaternion(hold.q).add(hold.p), tk); }
      const S = this.#world(A.s + 'Arm').p, pole = held ? V(A.sgn * .55, -1, -.25) : this.gun.type === 'bow' ? (A.sgn > 0 ? V(.75, -.8, 0) : V(-1, lerp(-.8, .25, this.pull), -.5)) : V(A.sgn * (A.sgn > 0 ? (this.gun.type === 'pistol' ? .7 : .30) : lerp(.65, .95, a)), -1, A.sgn > 0 ? .05 : -.35), l = this.#limb(A, S, hp, pole), n = l.E.clone().sub(S).cross(l.end.clone().sub(l.E)).normalize();
      this.#setQ(A.s + 'Arm', basis(l.E.clone().sub(S), n).multiply(A.u));
      const fq = basis(l.end.clone().sub(l.E), n).multiply(A.f), hw = hq.multiply(A.hand); // share the wrist's roll with the forearm
      const y = l.end.clone().sub(l.E).normalize(), straight = fq.clone().multiply(this.rest[A.s + 'Hand'].lq), dq = hw.clone().multiply(straight.invert()); let tw = 2 * Math.atan2(dq.x * y.x + dq.y * y.y + dq.z * y.z, dq.w); if (tw > Math.PI) tw -= 2 * Math.PI; if (tw < -Math.PI) tw += 2 * Math.PI;
      fq.premultiply(new Quaternion().setFromAxisAngle(y, tw * .55)); this.#setQ(A.s + 'ForeArm', fq); this.#setQ(A.s + 'Hand', hw);
      for (const f in g.rot) { const bq = this.b[f].quaternion.copy(g.rot[f]); if (act === 'bow' && A.s === 'Right' && !this.release && this.shot < .5) bq.slerp(this.rest[f].lq, smooth(0, .02, this.shot) * .7); if (kn) bq.slerp((A.s === 'Left' ? (this.eq ? this.grip.Rack : this.grip.Feed) : this.grip.Knob).rot[f], kn); if (held) bq.slerp(held.g.rot[f], tk); if (pull && f.includes('RightHandIndex') && !kn) bq.multiply(new Quaternion().setFromAxisAngle(this.fingerAxis(f), pull * .22)); }
    }
  }
  // the left hand's trip while reloading, in the gun's own space: it lets go, fetches a shell or a magazine from the belt and puts it in. Returns how far it has left its usual place
  #feed(A, q, p, hq, hp) {
    const R = this.re, F = this.grip.Feed, g = this.gun, X = V(0, 0, 0); let kn;
    if (g.action === 'pump') {
      const s = this.shell, h = H(s), u = (R.t - FEED[0]) / FEED[1], c = u < 0 ? 0 : R.out && R.t > R.out ? 1 : u % 1, belt = V(.055, -.30, -.02), mouth = V(0, h.y - .052, h.z - .055), inn = V(0, h.y - .004, h.z - .046), away = inn.clone().add(V(.004, -.030, -.010)); kn = smooth(.04, .30, R.t) * (R.out ? 1 - smooth(R.out, R.out + .26, R.t) : 1);
      X.copy(u >= 1 ? away : belt).lerp(belt, smooth(0, .22, c)).lerp(mouth, smooth(.24, .50, c)).lerp(inn, smooth(.52, .66, c)); X.z += .046 * smooth(.64, .80, c) * (1 - smooth(.86, 1, c)); X.lerp(away, smooth(.86, 1, c));
      const carried = u >= 0 && c < .80; if (carried) { s.position.copy(X); s.rotation.set(-.55 * (1 - smooth(.42, .64, c)), 0, 0); s.visible = c > .16; } else { s.position.copy(h); s.rotation.set(0, 0, 0); s.visible = this.left > 0; }
      X.add(V(.030, -.062, -.088));
    } else {
      const m = this.mag, h = H(m), d = V(0, g.magdir[0], g.magdir[1]), belt = V(.10, -.26, -.06), t = R.t; kn = smooth(.10, .30, t) * (1 - smooth(1.12, 1.42, t)); const low = h.clone().addScaledVector(d, .125); low.x += .012;
      X.copy(h).addScaledVector(d, .02).lerp(belt, smooth(.14, .42, t)).lerp(low, smooth(.50, .80, t)).lerp(h, smooth(.84, 1.02, t));
      if (t < .52) { const f = Math.max(0, t - .16); m.position.copy(h).addScaledVector(d, 3.2 * f * f + .55 * f); m.rotation.set(-1.2 * f, 0, .6 * f); m.visible = f < .36; } else { m.visible = true; m.position.copy(X); const e = 1 - smooth(.62, .84, t); m.rotation.set(.35 * e, 0, -.4 * e); }
      X.addScaledVector(d, .016);
    }
    const nq = q.clone().multiply(F.q), at = X.applyQuaternion(q).add(p).sub(A.palm.clone().applyQuaternion(nq)); hq.slerp(nq, kn); hp.lerp(at, kn); return kn;
  }
  // the left hand on the side of the slide: takes hold, draws it back, lets it go. Returns how far it has left the grip
  #rack(A, q, p, hq, hp) {
    const F = this.grip.Rack, t = this.eq.t, kn = smooth(.12, RACK.back, t) * (1 - smooth(RACK.go + .02, RACK.end, t)), let_go = smooth(RACK.go, RACK.go + .10, t), X = V(.022 + .03 * let_go, .052, this.rackAt - this.gun.travel * Math.max(this.racked, let_go));
    const nq = q.clone().multiply(F.q), at = X.applyQuaternion(q).add(p).sub(A.palm.clone().applyQuaternion(nq)); hq.slerp(nq, kn); hp.lerp(at, kn); return kn;
  }
  fingerAxis(n) { const f = this.arms[1].fingers[0]; return f.ax.clone().applyQuaternion(this.rest[n].q.clone().invert()); }
  knobOffset(A, q) { // the knob sits between the bent index finger and the thumb
    const o = V(0, .088, .034); return o.applyQuaternion(q).negate();
  }
  #blink(dt) { if (!this.blinkers) return; this.nextBlink -= dt; if (this.nextBlink < -.16) this.nextBlink = 1.8 + Math.random() * 4; const v = this.nextBlink < 0 ? Math.sin(-this.nextBlink / .16 * Math.PI) : 0; for (const m of this.blinkers) m.morphTargetInfluences[m.morphTargetDictionary.blink] = v; }
}
const RACK = { back: .36, held: .48, go: .54, end: .84 }; // drawing a pistol: seconds until the slide starts back, is all the way back, is let go, and the hand is home
const PUMP = .40, SHUT = .71, OPEN = .34; // drawing a shotgun: when the pump is worked; how far through its work the double already is, and how long it stays open
const FEED = [.30, .70]; // pump: seconds before the first shell, and for each one
// how each kind jumps: back, up, aside, and round its own length
const KICK = { rifle: [.060, .135, .030, .055], shotgun: [.074, .165, .036, .075], pistol: [.046, .250, .050, .110], bow: [-.090, -.300, .040, .300] };
const BONES = Object.fromEntries(['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head', 'ToeBase'].map((k) => [k, 1]));
