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
export function rifleParts(rifle) { // the moving parts, and the rifle's own numbers
  const r = {}; for (const k of ['bolt', 'trigger', 'lever', 'hammer']) r[k] = rifle.getObjectByName(k);
  r.gun = { action: 'bolt', lift: 1.15, travel: .085, cycle: 1.35, hold: .205, kick: 1, ...(rifle.userData.stock ? rifle.userData : rifle.getObjectByName('rifle').userData) }; return r;
}
// Sets bolt, lever and hammer. c: 0..1 through the working of the action (1 = at rest); shot: seconds since the shot.
export function poseAction(r, c, shot, loaded) {
  const act = r.gun.action; let swing = 0; // how far the lever is open
  if (act === 'bolt') { // lift the handle, draw it back, push it home, turn it down
    const lift = smooth(.14, .26, c) * (1 - smooth(.72, .84, c)), back = smooth(.28, .46, c) * (1 - smooth(.52, .70, c)); r.bolt.rotation.z = c < 1 ? -lift * r.gun.lift : 0; r.bolt.position.z = c < 1 ? -back * r.gun.travel : 0;
  } else if (act === 'lever') { // the lever swings down and forward, drives the bolt back and cocks the hammer
    swing = c < 1 ? smooth(.10, .34, c) * (1 - smooth(.44, .63, c)) : 0; const back = smooth(.12, .92, swing); r.lever.rotation.x = -swing * r.gun.swing; r.bolt.position.z = -back * r.gun.travel;
    r.hammer.rotation.x = loaded || (c < 1 && c > .3) ? -.5 - .55 * smooth(0, .3, back) : -1.05 * smooth(0, .3, back);
  } else { const s = shot; r.bolt.position.z = -r.gun.travel * smooth(.008, .040, s) * (1 - smooth(.055, .105, s)); } // gas drives it, too quick for the hand
  return swing;
}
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
    this.root.add(rifle); this.shot = this.cyc = 9; this.kick = 0; this.loaded = true; this.#grips(); this.feel.raise.x = this.fp ? this.calm : 0; this.update(0);
  }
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
    const right = { D: V(0.30, -0.42, 0.86), N: V(0.93, 0.05, -0.30), at: V(-0.025, -0.032, -0.074), pre: {}, reach: { Index: V(-0.007, -0.027, this.trigger.position.z - .006) } };
    const left = { D: V(-0.62, 0.12, 0.77), N: V(0.10, 0.99, -0.06), at: V(0.016, this.#under(this.gun.hold) - .0025, this.gun.hold), pre: {} };
    this.palm = right.at;
    const knob = { D: V(0.42, -0.30, 0.86), N: V(0.55, 0.55, 0.35), at: V(0, 0, 0), pre: { Index: [42, 52, 30], Middle: [55, 66, 40], Ring: [66, 78, 45], Pinky: [70, 80, 45], Thumb: [22, 20, 22] }, set: true };
    this.grip = { Left: this.#close(this.arms[0], left), Right: this.#close(this.arms[1], right), Knob: this.#close(this.arms[1], knob) };
  }
  #under(z) { const s = this.gun.stock, u = clamp((z - s[0][0]) / (s.at(-1)[0] - s[0][0]) * (s.length - 1), 0, s.length - 1.001), i = u | 0; return lerp(s[i][2], s[i + 1][2], u - i); }
  stockDistance(p) { // rough distance to the stock, or to the barrel and action above it
    const s = this.gun.stock, n = s.length, u = clamp((p.z - s[0][0]) / (s[n - 1][0] - s[0][0]) * (n - 1), 0, n - 1.001), i = u | 0, f = u - i, k = (c) => lerp(s[i][c], s[i + 1][c], f), h = (k(1) - k(2)) / 2, y = p.y - (k(1) + k(2)) / 2, w = k(3), e = this.gun.exp;
    const rho = Math.pow(Math.pow(Math.abs(p.x) / w, e) + Math.pow(Math.abs(y) / h, e), 1 / e) || 1e-6, d = Math.hypot(p.x, y) * (1 - 1 / rho), act = p.z > -0.06 ? Math.hypot(p.x, p.y - this.gun.bore) - 0.0155 : 9;
    return Math.min(rho < 0.02 ? -h : d, act);
  }
  #close(arm, g) {
    const q = basis(g.D, g.N.clone().normalize()), wrist = g.at.clone().sub(arm.palm.clone().applyQuaternion(q)), R = q.clone().multiply(arm.q.clone().invert()); // rest space -> rifle space
    const T = (p) => p.clone().sub(arm.H).applyQuaternion(R).add(wrist), rot = {};
    for (const f of arm.fingers) {
      const P0 = f.j[0].p, d1 = f.j[1].p.clone().sub(P0).normalize(), spread = f.k === 'Thumb' ? new Quaternion() : new Quaternion().setFromUnitVectors(d1, d1.clone().lerp(arm.D.clone().addScaledVector(arm.N, d1.dot(arm.N)), .75).normalize());
      const P = [...f.j.map((j) => j.p), f.end].map((p) => p.clone().sub(P0).applyQuaternion(spread).add(P0)); let ax = f.ax.clone().applyQuaternion(spread);
      if (f.k === 'Thumb' && !g.set) { const c = T(P[2]), y = clamp(c.y, -.03, .02), to = V(-c.x, y - c.y, 0).applyQuaternion(R.clone().invert()); ax = P[2].clone().sub(P[0]).cross(to).normalize(); } // the thumb closes towards the wood
      const ang = [0, 0, 0], lim = f.k === 'Thumb' ? [38, 46, 50] : [82, 100, 62], pre = g.pre[f.k];
      const pose = () => { const o = [P[0].clone()], c = new Quaternion(); for (let i = 0; i < 3; i++) { c.multiply(new Quaternion().setFromAxisAngle(ax, ang[i] * Math.PI / 180)); o.push(P[i + 1].clone().sub(P[i]).applyQuaternion(c).add(o[i])); } return o; };
      const hits = (from) => { const o = pose(); for (let i = from; i < 3; i++) for (const u of [0.35, 0.7, 1]) if (this.stockDistance(T(o[i].clone().lerp(o[i + 1], u))) < f.r * .85) return true; return false; };
      if (g.reach?.[f.k]) { // trigger finger: find the joint angles that reach the trigger while staying outside the wood
        const side = new Quaternion(), ax0 = ax.clone(), base = P.map((p) => p.clone()), goal = g.reach[f.k], x = [0, 0, 0, 0], lo = [-28, -25, 0, 0], hi = [28, 80, 90, 55];
        const cost = () => { side.setFromAxisAngle(arm.N, x[0] * Math.PI / 180); ax.copy(ax0).applyQuaternion(side); base.forEach((p, i) => P[i].copy(p).sub(P0).applyQuaternion(side).add(P0)); ang[0] = x[1]; ang[1] = x[2]; ang[2] = x[3]; const o = pose(); let c = T(o[3].clone()).distanceTo(goal) * 1e3; for (let i = 0; i < 3; i++) for (const u of [.2, .4, .6, .8, 1]) c += Math.max(0, f.r * .9 - this.stockDistance(T(o[i].clone().lerp(o[i + 1], u)))) * .9e3; return c + Math.abs(x[3] - x[2] * .6) * .03; };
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
  #turn(n, q) { const r = this.rest[n]; this.b[n].quaternion.copy(r.lq).multiply(r.q.clone().invert().multiply(q).multiply(r.q)); }
  #setQ(n, q) { const pq = this.#world(this.b[n].parent.name).q; this.b[n].quaternion.copy(pq.invert().multiply(q)); this.b[n].updateMatrixWorld(true); }
  #limb(A, S, H, pole) { // two bones: where the elbow or knee goes
    const d = H.clone().sub(S), L = clamp(d.length(), 0.05, (A.l0 + A.l1) * 0.999), x = d.normalize(), a = (A.l0 * A.l0 + L * L - A.l1 * A.l1) / (2 * L), h = Math.sqrt(Math.max(0, A.l0 * A.l0 - a * a)), y = pole.clone().addScaledVector(x, -pole.dot(x)).normalize();
    return { E: S.clone().addScaledVector(x, a).addScaledVector(y, h), end: S.clone().addScaledVector(x, L), y, x };
  }
  fire() { if (this.shot < 0.5 || this.busy || !this.loaded) return false; this.shot = 0; this.loaded = false; this.kick = this.gun.kick;
    const f = this.feel, g = this.gun.kick * this.calm, r = () => Math.random() * 2 - 1; f.push.kick(.060 * g); f.climb.kick(.135 * g); f.side.kick(.030 * g * (r() - .35)); f.roll.kick(.055 * g * (r() * .6 - .5)); return true; }
  cycleAction() { if (this.busy || this.gun.action === 'semi') return false; this.cyc = 0; return true; }
  get busy() { return this.cyc < this.gun.cycle; }
  update(dt) {
    dt = Math.min(dt, 0.05); this.t += dt; this.shot += dt; const pc = this.cyc; this.cyc += dt; const cl = this.gun.cycle; if (this.gun.action === 'semi' ? this.shot > .12 : pc < cl * .6 && this.cyc >= cl * .6) this.loaded = true;
    if (this.fp) { // the action itself knocks the rifle about: drawn back against the stop, then slammed home
      const lev = this.gun.action === 'lever', hit = (c) => pc < cl * c && this.cyc >= cl * c; if (this.gun.action !== 'semi') { if (hit(lev ? .32 : .45)) this.jolt(.010, .030); if (hit(lev ? .61 : .69)) this.jolt(-.014, -.035); }
      for (const k in this.feel) this.feel[k].step(dt);
      if (this.w > .3) { const p = (this.phase * 2 + .1) % 1, q = this.step0 ?? p; if (p < q) { this.feel.climb.kick(-.007 * this.w * this.calm); this.feel.roll.kick((this.phase < .5 ? .010 : -.010) * this.w * this.calm); } this.step0 = p; }
    }
    this.speed = damp(this.speed, this.targetSpeed, 4, dt); this.a = damp(this.a, this.aim && !(this.fp && this.busy) ? 1 : 0, this.fp ? 11 : 7, dt); this.kick = damp(this.kick, 0, 9, dt);
    const t = this.t, w = smooth(0.05, 0.9, this.speed), T = lerp(1.25, 1.02, smooth(0.4, 1.6, this.speed)); this.phase = (this.phase + dt / T * (this.speed > .04 ? 1 : 0)) % 1;
    this.root.updateMatrixWorld(true); this.inv = this.root.matrixWorld.clone().invert(); this.w = w; this.T = T;
    const a = smooth(0, 1, this.a), br = Math.sin(t * 1.55), ph = this.phase * 2 * Math.PI, k = this.kick * smooth(0, .05, this.shot);
    if (!this.fp) this.#body(a, br, ph, w, k);
    else this.b.Hips.position.copy(this.rest.Hips.lp).add(V(.02, -.05 + .05 * a, .27 - .13 * a)); // out of view, so the arms can sit where they look best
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
      const o = this.eye, F = this.feel, lag = 1 - .80 * a, rise = F.raise.x; p = V(-.092, o.y - .190, .545).add(V(Math.sin(ph) * .013 * w, -Math.abs(Math.sin(ph)) * .014 * w + br * .0024, Math.sin(2 * ph) * .006 * w)); q = euler(-.055 + br * .003, .150 + Math.sin(ph) * .022 * w, .06 + Math.sin(ph) * .020 * w);
      pa = V(o.x, o.y - sc, o.z + .085 - (this.gun.fpEye ?? E)); qa = euler(br * .0015, 0, 0); p.lerp(pa, a); q.slerp(qa, a);
      p.add(V(F.yaw.x * .16 * lag + F.side.x * .25, -F.pitch.x * .14 * lag + F.climb.x * .09 - .30 * rise, -F.push.x)); // it turns about the shoulder, so it shifts as well as swings
      q.multiply(euler((F.pitch.x * .55 * lag) - F.climb.x * (1 - .45 * a) + .85 * rise, F.yaw.x * .75 * lag + F.side.x, F.yaw.x * -.55 * lag + F.roll.x * (1 - .5 * a) - .35 * rise));
      if (work) { const tip = act === 'lever' ? 1.7 : 1; p.add(V(.030 * work, .012 * work * tip, -.02 * work)); q.multiply(euler(-.10 * work, -.10 * work * tip, .30 * work * tip)); }
    } else {
      const ch = this.#world('Spine2'), cr = this.rest.Spine2, d = ch.q.clone().multiply(cr.q.clone().invert()), at = (v) => v.sub(cr.p).applyQuaternion(d).add(ch.p), sh = this.rest.RightArm.p;
      // carried across the body, muzzle up to the left
      p = at(V(sh.x * .52, sh.y - .315, .235)); q = d.clone().multiply(euler(-.62, .95, -.10 + .02 * br));
      qa = euler(-.0 - .085 * k + br * .002, .0, .0); pa = eye.right.clone().add(V(0, -sc, .080 - E)); pa.z -= .034 * k;
      p.lerp(pa, a); q.slerp(qa, a); if (work) { p.y -= .015 * work; q.multiply(euler(-.05 * work, 0, .16 * work)); }
    }
    R.position.copy(p); R.quaternion.copy(q);
    const swing = poseAction(this, c, this.shot, this.loaded);
    this.trigger.rotation.x = 0; const pull = smooth(0, .04, this.shot) * (1 - smooth(.12, .3, this.shot));
    for (const A of this.arms) {
      const g = this.grip[A.s]; let hq = q.clone().multiply(g.q), hp = g.wrist.clone().applyQuaternion(q).add(p), kn = 0;
      if (A.s === 'Right' && swing) { // fingers stay in the loop and ride the lever round
        const th = this.lever.rotation.x, X = V(1, 0, 0), at = this.palm.clone().sub(this.lever.position).applyAxisAngle(X, th * .94).add(this.lever.position), gq = new Quaternion().setFromAxisAngle(X, th * .62).multiply(g.q);
        hp = at.sub(A.palm.clone().applyQuaternion(gq)).applyQuaternion(q).add(p); hq = q.clone().multiply(gq);
      }
      if (A.s === 'Right' && c < 1 && act === 'bolt') {
        kn = smooth(0, .13, c) * (1 - smooth(.86, 1, c)); const n = this.grip.Knob, ba = this.bolt.rotation.z, tip = V(-.050, -.028, -.024).applyAxisAngle(V(0, 0, 1), ba).add(V(0, this.gun.bore, this.bolt.position.z)), nq = q.clone().multiply(new Quaternion().setFromAxisAngle(V(0, 0, 1), ba * .55)).multiply(n.q);
        const kp = tip.applyQuaternion(q).add(p).add(this.knobOffset(A, nq)); hq.slerp(nq, kn); hp.lerp(kp, kn); hp.add(V(-.03, -.01, 0).applyQuaternion(q).multiplyScalar(Math.sin(Math.PI * kn) * (kn < 1 ? 1 : 0)));
      }
      const S = this.#world(A.s + 'Arm').p, pole = V(A.sgn * (A.sgn > 0 ? .30 : lerp(.65, .95, a)), -1, A.sgn > 0 ? .05 : -.35), l = this.#limb(A, S, hp, pole), n = l.E.clone().sub(S).cross(l.end.clone().sub(l.E)).normalize();
      this.#setQ(A.s + 'Arm', basis(l.E.clone().sub(S), n).multiply(A.u));
      const fq = basis(l.end.clone().sub(l.E), n).multiply(A.f), hw = hq.multiply(A.hand); // share the wrist's roll with the forearm
      const y = l.end.clone().sub(l.E).normalize(), straight = fq.clone().multiply(this.rest[A.s + 'Hand'].lq), dq = hw.clone().multiply(straight.invert()); let tw = 2 * Math.atan2(dq.x * y.x + dq.y * y.y + dq.z * y.z, dq.w); if (tw > Math.PI) tw -= 2 * Math.PI; if (tw < -Math.PI) tw += 2 * Math.PI;
      fq.premultiply(new Quaternion().setFromAxisAngle(y, tw * .55)); this.#setQ(A.s + 'ForeArm', fq); this.#setQ(A.s + 'Hand', hw);
      for (const f in g.rot) { const bq = this.b[f].quaternion.copy(g.rot[f]); if (kn) bq.slerp(this.grip.Knob.rot[f], kn); if (pull && f.includes('RightHandIndex') && !kn) bq.multiply(new Quaternion().setFromAxisAngle(this.fingerAxis(f), pull * .22)); }
    }
  }
  fingerAxis(n) { const f = this.arms[1].fingers[0]; return f.ax.clone().applyQuaternion(this.rest[n].q.clone().invert()); }
  knobOffset(A, q) { // the knob sits between the bent index finger and the thumb
    const o = V(0, .088, .034); return o.applyQuaternion(q).negate();
  }
  #blink(dt) { if (!this.blinkers) return; this.nextBlink -= dt; if (this.nextBlink < -.16) this.nextBlink = 1.8 + Math.random() * 4; const v = this.nextBlink < 0 ? Math.sin(-this.nextBlink / .16 * Math.PI) : 0; for (const m of this.blinkers) m.morphTargetInfluences[m.morphTargetDictionary.blink] = v; }
}
const BONES = Object.fromEntries(['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head', 'ToeBase'].map((k) => [k, 1]));
