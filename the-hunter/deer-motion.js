// Whitetail movement: one system moves the body through the world AND poses the skeleton, so the two cannot drift apart.
//   const m = new DeerMotion(group, bones, rest, heightAt)
//   Options as a sixth argument: { size: 1.1, antlers: 0..1 }. Speeds, heights and positions you pass or read (speed, wx, wz, hoofAt, plan.mark) are real metres.
//   m.targetSpeed = 3.2;  m.turn = -1..1;  m.jump(obstacleHeight);  m.update(dt);
//   m.lame = { LF: 1 } breaks a leg: it is carried off the ground and the deer hops on the other three, slower and with a deep nod.
//   m.pose holds what the head, ears, tail and trunk do on top of the gait. deer-behavior.js drives it (grazing, bedding, rut and so on).
// x is forward, y up, z to the doe's right, in metres. `group` carries position and heading; the bones hang under it.
// Hooves are planted in world space. Legs are solved to reach them after the trunk has moved.
import * as THREE from 'three';

const TAU = Math.PI * 2, LIMP = 6.4;      // the most a deer on three legs manages, metres a second
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), mix = (a, b, t) => a + (b - a) * t, frac = x => x - Math.floor(x);
const ss = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const herm = (a, ma, b, mb, t) => { const t2 = t * t, t3 = t2 * t; return a * (2 * t3 - 3 * t2 + 1) + ma * (t3 - 2 * t2 + t) + b * (3 * t2 - 2 * t3) + mb * (t3 - t2); };
const ease = (dt, tau) => 1 - Math.exp(-dt / tau), around = a => Math.atan2(Math.sin(a), Math.cos(a));
const bump = (t, w) => t < 0 || t > w ? 0 : Math.sin(t / w * Math.PI) ** 2;

// Touchdown time of each hoof, as a fraction of the stride.
// walk: hind then fore on one side, then the other, the fore a little late: deer keep more diagonal support than cattle do. trot: diagonal pairs.
// gallop: hinds, long stretched flight, fores, short gathered flight (whitetails favour the stretched one).
const ORDER = ['LF', 'RF', 'LH', 'RH'];
const FOOTFALL = [{ LF: .80, RF: .30, LH: .5, RH: 0 }, { LF: 1, RF: .5, LH: .5, RH: 0 }, { LF: .55, RF: .65, LH: .09, RH: 0 }];
const STRIDE = [v => .42 + .40 * v, v => .55 + .38 * v, v => .95 + .29 * v];
const DUTY = [v => clamp(.78 - .13 * v, .58, .78), v => clamp(.56 - .06 * v, .30, .46), v => clamp(.36 - .017 * v, .15, .30)];
export const SPEED = { idle: 0, walk: 1.2, trot: 3.2, run: 9 };
export const GAIT = ['Walk', 'Trot', 'Run'];

export class DeerMotion {
  constructor(group, bones, rest, heightAt, random = Math.random, { size = 1, antlers = 0, lie = [.505, .525], tips = [.343, -.355], muzzle = [.225, -.10], nod = -.62, under = .264, eyes = 1.35 } = {}) {
    // The solver works in the doe's own scale. A bigger deer sees a smaller world and weaker gravity, so timing, stride and jumps stay physically right.
    const land = heightAt; if (size !== 1) heightAt = (x, z) => land(x * size, z * size) / size; this.size = size; this.antlers = antlers; this.g = 9.81 / size;
    this.under = under; this.muzzle = new THREE.Vector3(...muzzle, 0); this.nodDown = nod; this.eyes = eyes;      // where a front hoof stands under the shoulder; where the nose is on the head bone; how steep the face hangs when it feeds
    Object.assign(this, { group, b: bones, rest, heightAt, random, lie, reach: 0, agile: 1, shove: null, lame: {}, limp: 0 });   // agile: how tight it turns. shove: { x, z, yaw } metres a second while standing, for bucks pushing head to head
    this.pose = { n1: 0, n2: 0, n3: 0, hd: 0, yaw: 0, tilt: 0, busy: 0, ground: 0, clear: 0, dropH: 0, dropF: 0, roll: 0, arch: 0, sway: 0, earF: 0, earB: 0, tail: 0, wave: 0, flare: 0, tuck: 0, chew: 0, open: 0, tongue: 0, lick: 0, lip: 0, shut: 0, stiff: 0 };
    group.rotation.order = 'YXZ';
    Object.assign(this, { x: 0, z: 0, yaw: 0, v: 0, acc: 0, omega: 0, targetSpeed: 0, turn: 0, phase: .82, gait: 0, w: [1, 0, 0], moving: false, time: 0,
      off: 0, offV: 0, pitch: 0, pitchV: 0, lean: 0, effort: 0, tail: 0, ears: 0, settle: 1, stanceIn: 0, state: 'ground', hold: 0, strideScale: 1, plan: null, bend: 0, low: 0, sagH: 0, sagF: 0, sH: 0, sF: 0 });
    this.life = { yaw: 0, pitch: 0, ty: 0, tp: 0, look: 2, blink: 1.5, earL: 1, earR: 3, tail: 4, chew: 6, shut: 0 };
    this.legs = {};
    for (const k of ORDER) {
      const front = k[1] === 'F', sd = k[0], n = p => (front ? 'fore_' : 'hind_') + p + sd, P = p => new THREE.Vector2(rest[n(p)][0], rest[n(p)][1]);
      const j = front ? ['upper', 'arm', 'cannon', 'foot', 'hoof'] : ['thigh', 'shin', 'cannon', 'foot', 'hoof'], q = j.map(P), seg = [0, 1, 2].map(i => q[i + 1].clone().sub(q[i]));
      const tipX = tips[front ? 0 : 1], L = { k, front, side: sd === 'L' ? -1 : 1, bones: j.map(p => bones[n(p)]), scap: front ? bones['scapula' + sd] : null, root: rest[n(j[0])], seg,
        zed: rest[n('hoof')][2], tipX, toe: [q[4].x - tipX, q[4].y], past: [q[4].x - q[3].x, q[4].y - q[3].y],   // toe tip to hoof joint; fetlock to hoof joint
        fold: 0, stand: 0, home: tipX + ({ LF: -.05, RF: .03, LH: .06, RH: -.05 })[k], planted: true, u: 0, offset: FOOTFALL[0][k], a: 0, extra: 0, tip: new THREE.Vector3(), lx: 0, ly: 0, lz: 0, vx: 0, slip: 0, flex: 0 };
      if (front) { L.top = [rest['scapula' + sd][0], rest['scapula' + sd][1]]; L.max = seg[0].length() + seg[1].clone().add(seg[2]).length(); }
      else { L.table = []; for (let i = 0; i <= 80; i++) { const d = -.42 + i / 80 * 2.35, c = this.hind(L, d); L.table.push([Math.hypot(c.x, c.y), d]); } L.max = L.table[0][0]; }
      this.legs[k] = L;
    }
    this.place(0, 0, 0);
  }
  // real metres, whatever the size of the deer
  get goalV() { return this.isDown ? 0 : Math.min(this.targetSpeed, this.limp ? LIMP : 99) / this.size; }
  get isDown() { return this.pose.dropH > .2 || Object.values(this.legs).some(L => L.fold > .01); }
  get speed() { return this.v * this.size; }
  get wx() { return this.x * this.size; }
  get wz() { return this.z * this.size; }
  hoofAt(k, out) { return out.copy(this.legs[k].tip).multiplyScalar(this.size); }
  // put her somewhere, standing square
  place(x, z, yaw) { x /= this.size; z /= this.size; Object.assign(this, { x, z, yaw, v: 0, acc: 0, omega: 0, off: 0, offV: 0, moving: false, state: 'ground', plan: null, w: [1, 0, 0], gait: 0 });
    for (const L of Object.values(this.legs)) { L.planted = true; L.u = .3; L.free = 0; [L.px, L.pz] = this.world(L.home, L.zed); L.pyaw = yaw; } this.update(0); }
  world(lx, lz) { const c = Math.cos(this.yaw), s = Math.sin(this.yaw); return [this.x + c * lx + s * lz, this.z - s * lx + c * lz]; }
  local(wx, wz) { const c = Math.cos(this.yaw), s = Math.sin(this.yaw), a = wx - this.x, b = wz - this.z; return [c * a - s * b, s * a + c * b]; }
  // hind chain: stifle and hock always open and close together, as the tendons of a real hind leg make them
  hind(L, d) { const r = (v, a) => new THREE.Vector2(v.x * Math.cos(a) - v.y * Math.sin(a), v.x * Math.sin(a) + v.y * Math.cos(a)); return L.seg[0].clone().add(r(L.seg[1], -d)).add(r(L.seg[2], -d + d * .95)); }

  // ---------- jumping ----------
  // Works out rise, launch speed and air time for an obstacle, and returns where that obstacle belongs (metres ahead).
  jump(height = .5, at = null) {
    if (this.plan || this.state !== 'ground' || this.isDown) return null;
    height /= this.size; if (at !== null) at /= this.size;
    const arc = dh => { const rise = Math.max(.26, height - .07 + dh), vy = Math.sqrt(2 * this.g * rise); return { vy, T: 2 * vy / this.g }; }, { vy, T } = arc(0), run = Math.max(this.v, this.goalV) > 2.2;
    const p = this.plan = { height, arc, vy, T, run, stage: 'approach', t: 0 };
    if (run) { p.v = Math.max(this.v, Math.min(this.goalV, 9), 2.2 / T, 4.6); p.push = clamp(.75 / p.v, .085, .16);
      const reach = p.v * (p.push + T / 2); let D = at === null ? null : at - reach;
      const L = STRIDE[2](p.v), togo = 1 - frac(this.phase); if (D === null || D < L * .8) D = (togo + (togo < .55 ? 2 : 1)) * L * (this.gait === 2 ? 1 : 1.12); p.D = D; p.at = D + reach; }
    else { p.push = .21; p.v = Math.max(2.15 / T, 2.6); const stop = this.v * this.v / 4.6 + (this.v > .15 ? .25 : 0); p.at = stop + p.v * (T / 2 + p.push / 2); if (at !== null && at > p.at) p.at = at; p.D = stop; }
    p.end = this.world(p.at, 0); p.mark = p.end.map(a => a * this.size); return p.at * this.size;
  }
  // choose stride length so a hind hoof lands on the take-off mark
  approach(dt) {
    const p = this.plan, dist = this.local(...p.end)[0]; p.dist = dist; p.t += dt;
    if (p.run) { const D = dist - p.v * (p.push + p.T / 2), L = STRIDE[2](this.v); let c = 1 - frac(this.phase); if (this.gait === 2) while (D / (L * (c + 1)) > .84) c++; p.left = this.gait === 2 ? c : 9; this.strideScale = this.gait === 2 ? clamp(D / (L * c), .72, 1.35) : 1; return clamp(p.v, 0, 13); }
    if (!this.moving) { p.stage = 'gather'; p.t = 0; for (const [k, t] of [['RH', .02], ['LH', .13]]) { const L = this.legs[k]; L.step = { wait: t, T: .19, x: L.tipX + (k === 'RH' ? .10 : .14) }; } }
    return 0;
  }
  takeoff() { const p = this.plan; p.stage = 'push'; p.t = 0; p.v0 = this.v; p.off0 = this.off; p.offV0 = this.offV; this.state = 'push'; p.dist = this.local(...p.end)[0];
    const [ex, ez] = p.end, g = this.heightAt(ex, ez), y0 = this.heightAt(...this.world(this.v * p.push, 0)); Object.assign(p, p.arc(Math.max(-.2, g - y0)));   // the arc is aimed at the log's own ground, uphill or down
    p.v = p.run ? clamp(p.dist / (p.push + p.T / 2), this.v * .8, this.v * 1.25) : p.dist / (p.push / 2 + p.T / 2);
    for (const k of ['LF', 'RF']) this.release(this.legs[k]); for (const k of ['LH', 'RH']) { const L = this.legs[k]; L.step = null; if (!L.planted && !p.run) this.plant(L); } }
  release(L) { L.planted = false; L.air = true; }

  // ---------- single-leg actions while standing ----------
  // lift slowly, hold, slam it down
  stomp(k = 'LF', hard = 1) { const L = this.legs[k]; if (!this.free(k)) return false; const home = L.home + L.stand, up = .44, go = .86;
    L.step = { hard: true, wait: 0, T: .95, x: home, path: s => mix(L.x0, home, ss(.5, 1, s)) + .07 * bump(s, 1), hgt: s => (.17 + .09 * hard) * (s < go ? ss(0, up, s) : 1 - ((s - go) / (1 - go)) ** 2), bend: s => s < go ? ss(0, up, s) : 1 - (s - go) / (1 - go), then: () => { this.offV -= .12 * hard; } }; return true; }
  // reach forward, dig in, rake the ground back
  paw(k = 'RF') { const L = this.legs[k]; if (!this.free(k)) return false; const h = L.home + L.stand;
    L.step = { wait: 0, T: .78, x: h - .06, path: s => s < .42 ? mix(L.x0, h + .20, ss(0, .42, s)) : mix(h + .20, h - .06, ss(.42, .95, s)), hgt: s => s < .42 ? .15 * Math.sin(Math.PI * s / .42) ** .8 + .004 : .004, bend: s => .8 * bump(s, .42), rake: s => s > .44 && s < .9 }; return true; }
  // move a standing hoof to a new spot, x from where it normally rests
  foot(k, x, T = .34, wait = 0) { const L = this.legs[k]; L.stand = x; if (this.free(k)) L.step = { wait, T, x: L.home + x }; }
  free(k) { return this.state === 'ground' && !this.moving && !this.plan && this.legs[k].planted && !this.legs[k].step && this.legs[k].fold < .01; }

  // ---------- hooves ----------
  plant(L) { const p = this.world(L.lx, L.lz); L.px = p[0]; L.pz = p[1]; L.pyaw = this.yaw; L.planted = true; L.air = false; L.step = null; L.since = 0; }
  lift(L, s0 = 0) { L.planted = false; L.air = false; L.s0 = s0; L.x0 = L.lx; L.z0 = L.lz; L.y0 = Math.max(0, L.ly); L.a0 = L.aNow || 0; L.m0 = L.vx; }

  update(dt) {
    this.group.scale.setScalar(1);
    const B = this.b, P = this.plan; this.time += dt; const t = this.time;
    // ---- speed and heading ----
    let want = this.goalV; if (P && P.stage === 'approach') want = this.approach(dt); const airborne = this.state !== 'ground';
    if (P && P.stage === 'gather') { want = 0; P.t += dt; if (P.t > .42) this.takeoff(); }
    if (this.state === 'push') { const p = P; p.t += dt; const k = clamp(p.t / p.push, 0, 1); this.v = mix(p.v0, p.v, k); this.acc = 0; }
    else if (this.state === 'ground') { const hard = this.v > 4.6, a = clamp((want - this.v) * 3.2, hard ? -5.5 : -2.6, this.v < 1.6 && want < 2 ? 1.8 : 4.8); this.acc += (a - this.acc) * ease(dt, .13); this.v = Math.max(0, this.v + this.acc * dt); if (want === 0 && this.v < .05) { this.v = 0; this.acc = Math.max(0, this.acc); } }
    const slow = clamp(this.v / .6, .55, 1), wmax = mix(.95, .5, ss(2, 8, this.v)) * slow * this.agile, steer = P || airborne ? 0 : this.turn; this.omega += (steer * wmax - this.omega) * ease(dt, airborne ? 1 : .30);
    if (airborne) this.omega *= 1 - ease(dt, .1);
    if (this.shove && this.state === 'ground' && !this.moving) { this.x += this.shove.x / this.size * dt; this.z += this.shove.z / this.size * dt; this.yaw += this.shove.yaw * dt; }
    this.yaw += this.omega * dt; this.x += Math.cos(this.yaw) * this.v * dt; this.z -= Math.sin(this.yaw) * this.v * dt;
    // ---- which gait: walk under ~1.8 m/s, trot to ~4.5, then gallop, with a dead band so she never flickers between two ----
    if (this.state === 'ground' && (this.hold -= this.v / STRIDE[2](this.v) * dt) <= 0) { const v = this.v; if (this.gait === 0 && v > 1.9) this.gait = 1; else if (this.gait === 1) this.gait = v > 4.5 ? 2 : v < 1.6 ? 0 : 1; else if (this.gait === 2 && v < 3.9) this.gait = 1; if (P && P.run && this.v > 3.4) this.gait = 2; }
    for (let i = 0; i < 3; i++) this.w[i] += clamp((this.gait === i ? 1 : 0) - this.w[i], -dt / .38, dt / .38); const sum = this.w[0] + this.w[1] + this.w[2], w = this.w.map(a => a / sum), v = this.v;
    const blend = F => F[0](Math.min(v, 2.4)) * w[0] + F[1](clamp(v, 1.2, 5)) * w[1] + F[2](Math.max(v, 2.5)) * w[2], duty = blend(DUTY), stride = blend(STRIDE) * this.strideScale, f = v / stride;
    if (!P) this.strideScale += (1 - this.strideScale) * ease(dt, .3);
    // ---- stride clock ----
    const go = want > .05 || v > .16; if (this.state === 'ground' && !(P && P.stage === 'gather')) {
      if (go && !this.moving) { this.moving = true; this.phase = .815; for (const L of Object.values(this.legs)) { L.offset = FOOTFALL[0][L.k]; L.step = null; } } else if (!go) this.moving = false; }
    const run = this.moving && this.state === 'ground'; let wrapped = false; const dp = run ? f * dt : 0, before = this.phase; this.phase += dp; wrapped = Math.floor(this.phase) > Math.floor(before);
    const Tst = duty / Math.max(f, .25), Tsw = (1 - duty) / Math.max(f, .25), arc = this.omega * Math.min(Tst, .9) / 2; this.duty = duty; this.stride = stride;
    if (run && P && P.run && P.stage === 'approach' && wrapped && this.gait === 2 && P.left < .3) { this.legs.LH.offset = frac(this.legs.LH.offset); this.takeoff(); }
    // ---- vertical: spring on the ground, plain ballistics in the air ----
    const g0 = this.heightAt(this.x, this.z);
    if (this.state === 'push') { const p = P, k = clamp(p.t / p.push, 0, 1); this.off = herm(p.off0, p.offV0 * p.push, .06, p.vy * p.push, k); this.offV = p.vy * k; if (k >= 1) { this.state = 'air'; p.stage = 'air'; p.abs = g0 + this.off; p.vyNow = p.vy; p.from = this.phase;
        let n = p.vy / this.g; for (; n < 2; n += .01) { const q = this.world(this.v * n, 0); if (p.abs + p.vy * n - this.g * n * n / 2 < this.heightAt(...q) + .03) break; } p.air = n; p.flown = 0;   // when the ground will come up to meet her
      for (const L of Object.values(this.legs)) if (!L.air) this.release(L); } }
    else if (this.state === 'air') { const p = P; p.flown += dt; p.abs += p.vyNow * dt - this.g * dt * dt / 2; p.vyNow -= this.g * dt; this.off = p.abs - g0; this.offV = p.vyNow; }
    else { const squat = P && P.stage === 'gather' ? -.085 * ss(0, .3, P.t) : 0, n = Math.max(1, Math.ceil(dt / .008)); for (let i = 0; i < n; i++) { this.offV += ((squat - this.off) * 210 - this.offV * 21) * dt / n; this.off += this.offV * dt / n; } }
    const prog = this.state === 'air' ? clamp(P.flown / P.air, 0, 1.3) : 0;
    // ---- trunk ----
    this.settle += ((run ? 1 : 0) - this.settle) * ease(dt, run ? .22 : .16); this.stanceIn += ((this.state === 'ground' ? 1 : 0) - this.stanceIn) * ease(dt, .14);
    this.limp = Math.max(0, ...Object.values(this.lame)); const amp = this.settle * this.stanceIn, ph = this.phase, c1 = a => Math.cos(TAU * (ph - a)), c2 = a => Math.cos(2 * TAU * (ph - a)), pace = clamp(v / 9, .45, 1.15);
    const slope = x => { const q = this.world(x, 0); return this.heightAt(...q) - g0; }, kS = dt === 0 ? 1 : airborne || P ? ease(dt, .10) : ease(dt, .03); this.sH += (slope(-.38) - this.sH) * kS; this.sF += (slope(.30) - this.sF) * kS; const sH = this.sH, sF = this.sF;
    let yH = amp * (w[0] * (.007 * c2(.31) - .010) + w[1] * (-.022 * c2(.18) - .022) + w[2] * (-.050 * pace * c1(.13) - .012 * c2(.13) - .050)), yF = amp * (w[0] * (.009 * c2(.56) - .020) + w[1] * (-.022 * c2(.18) - .030) + w[2] * (-.050 * pace * c1(.71) - .012 * c2(.71) - .056));
    // on three legs: that end drops onto the one good leg, then is thrown up again
    if (this.limp) for (const [k, on] of Object.entries(this.lame)) { if (!on || this.legs[k].fold > .01) continue; const L = this.legs[k], mate = this.legs[(k[0] === 'L' ? 'R' : 'L') + k[1]], u = frac(ph - mate.offset), dip = on * (-.018 - amp * (.052 * bump(u, .62) - .020 * bump(u - .5, .5))); if (L.front) yF += dip; else yH += dip; this.hop = (L.front ? 1 : -.45) * (dip + .03 * on) * 4.2 }
    let flex = amp * (w[1] * .02 * c2(.18) + w[2] * (.235 * pace * c1(.96) + .02));
    if (this.state === 'push') flex += mix(.10, -.16, ss(0, 1, P.t / P.push)); else if (this.state === 'air') flex += -.16 * (1 - ss(.1, .4, prog)) + .16 * bump(prog - .22, .62) - .08 * ss(.8, 1, prog); this.flexS = (this.flexS || 0) + (flex - (this.flexS || 0)) * ease(dt, airborne ? .035 : .02); flex = this.flexS + this.pose.arch;
    // pitch: leans back into acceleration, dips under braking, follows the arc of a jump, then settles
    let goal = clamp(this.acc * .011, -.07, .05), stiff = 95, damp = 10; if (P && P.stage === 'gather') goal = .10 * ss(.15, .42, P.t); if (this.state === 'push') { goal = .72 * Math.atan2(P.vy * ss(0, 1, P.t / P.push * 1.2), Math.max(v, 3.2)); stiff = 700; damp = 40; } else if (this.state === 'air') { goal = .72 * Math.atan2(P.vyNow, Math.max(v, 3.2)); goal *= goal < 0 ? .8 : 1; stiff = 380; damp = 36; }
    { const n = Math.max(1, Math.ceil(dt / .008)); for (let i = 0; i < n; i++) { this.pitchV += ((goal - this.pitch) * stiff - this.pitchV * damp) * dt / n; this.pitch += this.pitchV * dt / n; } }
    this.low += ((this.state === 'ground' ? clamp(-this.acc * .006, 0, .035) : 0) - this.low) * ease(dt, .12);
    const pitchFree = this.pitch - .27 * flex, yaw1 = amp * w[0] * .045 * c1(0), roll = amp * (w[0] * .028 * c1(.81) + w[1] * .012 * c1(.3)), shift = amp * w[0] * .008 * c1(.40);
    this.lean += (-clamp(Math.atan(v * this.omega / this.g) * .75, -.30, .30) - this.lean) * ease(dt, .22); this.bend += (clamp(this.omega * .30, -.26, .26) - this.bend) * ease(dt, .2); const bend = this.bend;
    this.group.position.set(this.x, g0, this.z); this.group.rotation.set(this.lean, this.yaw, 0);
    const R = this.rest; let pitch = 0;
    const trunk = () => { const h = sH + yH - this.sagH - this.pose.dropH, f = sF + yF - this.sagF - this.pose.dropF; pitch = Math.atan2(f - h, .68) + pitchFree;   // rotates about mid-body, not the rump
      B.hips.position.set(R.hips[0] + (1 - Math.cos(pitch)) * .35, R.hips[1] + (h + f) / 2 - Math.sin(pitch) * .35 + this.off - this.low, shift + this.pose.sway); B.hips.rotation.set(roll + this.pose.roll, yaw1 - bend * .25, pitch + flex); };
    this.sagH *= 1 - ease(dt, .16); this.sagF *= 1 - ease(dt, .16); trunk();
    const chestYaw = amp * w[0] * .035 * c1(.25), sp = (chestYaw - yaw1 + bend * .55) / 3; B.spine.rotation.set(-roll * .7, sp, -flex * .6); B.spine2.rotation.set(-roll * .7, sp, -flex * .7); B.chest.rotation.set(-this.pose.roll * .55 + amp * w[0] * .022 * c1(.06), sp, -flex * .5);
    this.head(dt, t, v, w, amp, pitch - flex * .8, prog);
    this.group.updateMatrixWorld(true);
    // ---- legs ----
    if (this.state === 'push' && P.t > P.push * .6) for (const k of ['LH', 'RH']) { const L = this.legs[k]; if (L.planted && this.local(L.px, L.pz)[0] < L.tipX - .57) this.release(L); }   // fully stretched: the hoof leaves the ground
    for (const L of Object.values(this.legs)) { L.last = dt > 0 && L.angles; L.turnMax = (this.time - (this.landed ?? -9) < .25 || this.state === 'air' && this.plan.flown > this.plan.air * .7 ? 200 : 34) * dt; }
    for (const k of ORDER) this.leg(this.legs[k], dt, { f, dp, w, duty, Tst, Tsw, arc, run, g0, pitch, prog, v });
    const airNow = this.state === 'air';
    if (airNow && prog > .45) { const L = ['LF', 'RF'].map(k => this.legs[k]).find(L => L.tip.y <= this.heightAt(L.tip.x, L.tip.z) + .004); if (L) { this.land(L); L.tip.y = this.heightAt(L.tip.x, L.tip.z); L.need = 1; L.args = [0, .05, 0, 0, 0]; this.solve(L, ...L.args); } }
    // a hoof that cannot quite reach its ground pulls that end of the body down (downhill steps, hard stops), as a real leg would
    for (let n = 0; n < 7 && (this.state === 'ground' || this.state === 'push'); n++) { let h = 0, q = 0; for (const L of Object.values(this.legs)) { const o = L.over * L.need; if (L.front) q = Math.max(q, o); else h = Math.max(h, o); }
      if (h < 2e-4 && q < 2e-4) break; this.sagH = Math.min(.20, this.sagH + h * 1.25); this.sagF = Math.min(.20, this.sagF + q * 1.25); trunk(); this.group.updateMatrixWorld(true); for (const L of Object.values(this.legs)) this.solve(L, ...L.args); }
    // grazing and trailing: let the neck out or in until the nose is just off the grass
    { this.group.updateMatrixWorld(true); const h = this.b.head.localToWorld(V1.copy(this.muzzle)), e = h.y - this.heightAt(h.x, h.z) - .040 - this.pose.clear; this.noseUp = e; this.reach = this.pose.ground > .02 ? clamp(this.reach - clamp(e, -.12, .12) * this.pose.ground * dt * (e < 0 ? 26 : 9), -1.1, .75) : this.reach * (1 - ease(dt, .25)); }
    this.effort += (clamp(v / 9, 0, 1) - this.effort) * ease(dt, v > 4 ? 3 : 9);
    if (this.size !== 1) { this.group.position.multiplyScalar(this.size); this.group.scale.setScalar(this.size); this.group.updateMatrixWorld(true); }
  }
  // real contact: the first fore hoof to reach the terrain ends the flight, and the stride clock picks up at that beat of the gallop
  land(L) {
    this.state = 'ground'; this.plan = null; this.moving = true; this.gait = 2; this.w = [0, 0, 1]; this.hold = .75; const o = FOOTFALL[2], other = L.k === 'LF' ? 'RF' : 'LF'; this.landed = this.time;
    this.phase = Math.floor(this.phase) + .56; const off = { ...o, [L.k]: .55, [other]: .64 }; for (const M of Object.values(this.legs)) { M.offset = off[M.k]; M.u = frac(this.phase - M.offset); M.air = false; }
    this.plant(L); for (const k of [other, 'LH', 'RH']) { const M = this.legs[k], d = DUTY[2](Math.max(this.v, 2.5)); this.lift(M, clamp((M.u - d) / (1 - d), 0, .9)); }
  }

  leg(L, dt, S) {
    const hurt = this.lame[L.k] && L.fold < .01 && this.lame[L.k];
    if (hurt) {      // a broken leg hangs folded, swinging a little behind the body
      const u = TAU * (this.phase - L.offset), swing = this.settle * (.055 * S.w[0] + .075 * S.w[1] + .095 * S.w[2]), F = L.front, X = L.tipX + (F ? -.10 : .02) + swing * Math.sin(u + .8), Y = (F ? .235 : .20) + swing * .35 * Math.cos(u + 1.9) + clamp(this.off, -.05, .3), k = dt ? ease(dt, .085) : 1;
      if (!L.hung) { L.hung = true; L.ly = Math.max(0, L.ly || 0); if (L.planted) [L.lx, L.lz] = this.local(L.px, L.pz); } L.step = null; L.air = false; L.lx += (X - L.lx) * k; L.ly += (Y - L.ly) * k; L.lz += (L.zed * .72 - L.lz) * k; L.flex += (.85 - L.flex) * k; L.u = frac(this.phase - L.offset);
      const q = this.world(L.lx, L.lz); L.tip.set(q[0], this.heightAt(...q) + L.ly, q[1]); L.px = q[0]; L.pz = q[1]; L.pyaw = this.yaw; L.planted = true; L.since = 0; L.aNow = L.a0 = 0; L.vx = 0; L.need = 0; L.args = [-.25, 0, F ? 1.35 * L.flex : 0, L.flex, .55]; this.solve(L, ...L.args); return;
    } else if (L.hung) { L.hung = false; L.planted = false; L.lift = 0; }
    const { w, duty, run } = S, front = L.front, lx0 = L.lx; let y, aim = 0, sink = 0, curl = 0, win = 0, kap = 0;
    const homeX = run || this.state !== 'ground' ? L.tipX + (front ? w[0] * -.035 + w[1] * -.045 + w[2] * -.01 : w[2] * -.03 + w[1] * .01) : L.home, homeZ = L.zed * (1 - .22 * w[2]);
    if (run) { let target = 0; for (let i = 0; i < 3; i++) target += this.gait === i ? FOOTFALL[i][L.k] : 0; let e = target - L.offset; e -= Math.round(e) * (Math.abs(e) > .75 ? 1 : 0); L.offset += clamp(e, -S.dp * .42, S.dp * .42); }
    const prev = L.u; if (run) L.u = frac(this.phase - L.offset);
    if (run && L.planted) { L.since += dt; const [lx] = this.local(L.px, L.pz), far = (L.tipX - lx > .50 || L.over > .004 && lx < L.tipX - .2) && S.v > .1; if (L.u >= duty && L.u < .97 || far) { if (far && L.u < duty) { L.offset = this.phase - duty; L.u = duty; } this.lift(L, clamp((L.u - duty) / (1 - duty), 0, .9)); L.vx = L.m0 = -S.v; } }
    else if (run && !L.planted && !L.air && L.u < prev - .4) { L.lx = L.ex; L.lz = L.ez; this.plant(L); }
    // standing: finish the step in progress, then square up one hoof at a time
    if (!run && this.state === 'ground') {
      if (!L.planted && !L.step) L.step = { wait: 0, T: .30, x: L.home + L.stand, on: 0 };
      if (this.shove && L.planted && !L.step && !this.isDown) { const S = this.shove, c = Math.cos(this.yaw), n = Math.sin(this.yaw), T = .20, lead = clamp((c * S.x - n * S.z) / this.size * T * 1.1, -.16, .16), [lx, lz] = this.local(L.px, L.pz), x = L.home + L.stand, mate = k => k !== L.k && (k[1] === L.k[1] || k[0] === L.k[0]);   // stepping back or forward in a pushing match: diagonal pairs may lift together
        if (Math.hypot(lx - x + lead * 1.2, (lz - L.zed) * 1.2) > .06 && (ORDER.every(k => !mate(k) || this.legs[k].planted && !this.legs[k].step) || Math.abs(lx - x) > .24)) L.step = { wait: 0, T, x: x + lead }; }
      else if (L.planted && !L.step && !this.plan && !this.isDown) { const [lx, lz] = this.local(L.px, L.pz); if (Math.hypot(lx - L.home - L.stand, (lz - L.zed) * 1.3) > .075 && ORDER.every(k => this.legs[k].planted && !this.legs[k].step) || L.planted && !L.step && !this.plan && L.over > .001) L.step = { wait: L.over > .001 ? 0 : .08, T: .34, x: L.home + L.stand }; }
      if (L.step) { const p = L.step; if (p.on === undefined) { p.wait -= dt; if (p.wait <= 0) { p.on = 0; this.lift(L); L.m0 = 0; } } else { if (!p.set) { p.set = 1; { L.s0 = 0; L.x0 = L.lx; L.z0 = L.lz; L.y0 = L.ly; } } p.on += dt / p.T; if (p.on >= 1) { L.lx = p.x; L.lz = L.zed; this.plant(L); if (p.then) p.then(); } } }
    }
    const st = 1 + 1.7 * this.pose.stiff, H = front ? .066 * st * w[0] + .15 * w[1] + .25 * w[2] : .052 * st * w[0] + .12 * w[1] + .21 * w[2];
    if (L.planted) {
      const [lx, lz] = this.local(L.px, L.pz); L.lx = lx; L.lz = lz; L.ly = 0; const s = run ? clamp(L.u / duty, 0, 1) : this.state === 'push' ? .55 + .45 * clamp(this.plan.t / this.plan.push, 0, 1) : .3;
      const heel = .42 * w[0] + .60 * w[1] + .85 * w[2]; aim = run ? -heel * ss(.62, 1, s) : this.state === 'push' ? -.8 * ss(.7, 1, s) : 0; const load = run ? Math.sin(Math.PI * Math.min(1, s * 1.15)) : .25; sink = Math.max(0, load) * (.12 * w[0] + .26 * w[1] + .42 * w[2]) + clamp(-this.off * 2.2, 0, .3);
      L.tip.set(L.px, this.heightAt(L.px, L.pz), L.pz); L.flex *= 1 - ease(dt, .04); L.air = false;
    } else if (L.air) {
      // in the air during a jump: hold pose targets relative to the body
      const p = S.prog, pre = this.state === 'push' ? this.plan.t / this.plan.push : 1; let X, Y; const lead = L.k === 'LF' ? 0 : L.k === 'RF' ? 1 : L.k === 'RH' ? 0 : 1;
      if (front) { const r = ss(.46, .86, p); X = mix(.47 - .03 * lead, .60 - .07 * lead, r); Y = mix(.36 - .03 * lead, .015 + .05 * lead, r) * (this.state === 'push' ? ss(0, .7, pre) : 1); }
      else { const tuck = ss(.10, .42, p), down = ss(.70, 1.05, p); X = mix(mix(-.90, -.70, tuck), -.34, down) - .05 * lead; Y = mix(mix(.10, .37, tuck), .20, down); }
      const k = ease(dt, front ? .05 : .055); L.lx += (X - L.lx) * k; L.lz += (homeZ - L.lz) * k; if (L.by === undefined || L.byT !== this.plan) { L.by = L.ly - this.off; L.byT = this.plan; } L.by += (Y - L.by) * k;
      const q = this.world(L.lx, L.lz); y = this.group.position.y + this.off + L.by + L.lx * Math.sin(this.pitch) * .85; const gy = this.heightAt(...q); y = Math.max(y, gy); L.tip.set(q[0], y, q[1]); L.ly = y - gy;
      win = clamp(L.by / .26, 0, 1) * (front ? 1 : .8); L.flex += (win - L.flex) * ease(dt, .04); win = L.flex; kap = front ? 2.25 * win : 0; curl = front ? .75 : 1.0; aim = 0; L.a0 = 0; L.aNow = 0;
    } else {
      // swing: pick up, fold, reach, and draw back slightly so the hoof meets the ground already moving with it
      const s = L.step ? clamp(L.step.on || 0, 0, 1) : clamp((clamp((L.u - duty) / (1 - duty), 0, 1) - L.s0) / (1 - L.s0), 0, 1), dur = L.step ? L.step.T : S.Tsw * (1 - L.s0);
      const half = L.step ? 0 : S.v * S.Tst / 2, a = L.step ? 0 : S.arc, ex = L.step ? L.step.x : homeX * Math.cos(a) + homeZ * Math.sin(a) + half * Math.cos(a * .5), ez = L.step ? L.zed : -homeX * Math.sin(a) + homeZ * Math.cos(a) - half * Math.sin(a * .5); L.ex = ex; L.ez = ez;
      const m0 = clamp(L.m0 * dur, front ? -.42 : -.42 - .75 * w[2], .6), m1 = L.step ? 0 : -clamp(S.v * dur, 0, .45); L.lx = L.step && L.step.path ? L.step.path(s) : herm(L.x0, m0, ex, m1, s); L.lz = mix(L.z0, ez, ss(0, .9, s));
      let h = L.y0 * (1 - ss(0, .8, s)) + (L.step ? .05 : H) * (1 - .55 * clamp(L.y0 / .25, 0, 1)) * Math.sin(Math.PI * Math.pow(s, front ? .80 : .9)); if (L.step && L.step.hgt) h = L.step.hgt(s); L.ly = h; const q = this.world(L.lx, L.lz); y = this.heightAt(...q) + h; L.tip.set(q[0], y, q[1]);
      const arcS = Math.sin(Math.PI * Math.pow(s, .78)); aim = L.a0 * (1 - ss(0, .45, s)) + .16 * bump(s - .62, .40) * (1 - w[0] * .5); const fold = L.step && L.step.bend ? L.step.bend(s) : (L.step ? .5 : 1) * arcS; L.flex = Math.max(fold, L.flex * (1 - ease(dt, .07))); win = L.flex; kap = front ? win * ((L.step && L.step.bend ? 1.25 : .75) * w[0] + 1.25 * w[1] + 1.75 * w[2]) : 0; curl = (front ? .55 : .45) * (w[0] * .8 + w[1] + w[2] * 1.2);
    }
    if (dt > 0) L.vx = (L.lx - lx0) / dt;
    L.aNow = aim; L.need = L.planted ? 1 : L.air ? 0 : ss(.55, .95, L.step ? L.step.on || 0 : (L.u - duty) / (1 - duty)); if (L.fold > .001) L.need = 0; L.args = [aim, sink, kap, win, curl]; this.solve(L, ...L.args);
  }

  // ---------- leg solver ----------
  solve(L, aim, sink, kap, win, curl, again = false) {
    const planted = L.planted && !L.hung;
    const parent = L.front ? this.b.chest : this.b.hips, inv = M1.copy(parent.matrixWorld).invert(), heading = planted ? L.pyaw : this.yaw, hx = Math.cos(heading), hz = -Math.sin(heading), e = .05;
    const sl = Math.atan2(this.heightAt(L.tip.x + hx * e, L.tip.z + hz * e) - this.heightAt(L.tip.x - hx * e, L.tip.z - hz * e), 2 * e) * (planted ? 1 : 1 - win);   // hoof lies on the slope
    const fet = (extra, slope) => { const A = aim - extra + sl, C = aim * .75 - extra * .8 + sink + slope + sl * .5, ca = Math.cos(A), sa = Math.sin(A), cc = Math.cos(C), sc = Math.sin(C);
      const X = L.toe[0] * ca - L.toe[1] * sa - (L.past[0] * cc - L.past[1] * sc), Y = L.toe[0] * sa + L.toe[1] * ca - (L.past[0] * sc + L.past[1] * cc); return V1.set(L.tip.x + hx * X, L.tip.y + Y, L.tip.z + hz * X).applyMatrix4(inv); };
    const toLocal = L.front ? this.rest.chest : this.rest.hips, pose = (extra, slope = 0) => { const q = fet(extra, slope); q.x += toLocal[0]; q.y += toLocal[1]; let sig = 0, sx = L.root[0], sy = L.root[1];
      if (L.front) { sig = clamp(Math.atan2(q.x - this.under, .62) * .85, -.50, .50); const dx = sx - L.top[0], dy = sy - L.top[1]; sx = L.top[0] + dx * Math.cos(sig) - dy * Math.sin(sig); sy = L.top[1] + dx * Math.sin(sig) + dy * Math.cos(sig); }   // the blade slides the shoulder forward with the hoof
      return { sig, dx: q.x - sx, dy: q.y - sy, dz: q.z - L.root[2] * 1 }; };
    const max = L.max * .996, D = o => Math.hypot(o.dx, o.dy, o.dz); let ex = 0, sp = 0, o = pose(0);
    if (planted && D(o) > max && o.dx < 0) { let lo = 0, hi = 1; for (let i = 0; i < 9; i++) { const m = (lo + hi) / 2; if (D(pose(m)) > max) lo = m; else hi = m; } ex = hi; o = pose(ex); }   // stretched out behind: roll up over the toe, the tip stays put
    let slide = 0; if (planted || L.front) { slide = clamp(D(o) - max, 0, L.front ? .062 : .032) * 1.02; const k = slide / D(o); if (slide) { L.sx = o.dx * k; L.sy = o.dy * k; o.dx -= L.sx; o.dy -= L.sy; } }   // no collarbone: the whole shoulder blade slides on the ribs (the hip only gives a little)
    L.slide = slide; L.over = Math.max(0, D(o) - L.max); const phi = Math.atan2(-o.dz, Math.max(-o.dy, .2)), px = o.dx, py = o.dy * Math.cos(phi) + o.dz * Math.sin(phi), d = clamp(Math.hypot(px, py), .16, L.max * .9995), dir = Math.atan2(py, px), s = L.seg; let t1, t2, t3;
    if (L.front) { t3 = -kap; const l1 = s[0].length(); let bx, by, lb; for (let i = 0; i < 12; i++) { const c = Math.cos(t3), n = Math.sin(t3); bx = s[1].x + s[2].x * c - s[2].y * n; by = s[1].y + s[2].x * n + s[2].y * c; lb = Math.hypot(bx, by); if (lb < d + l1 * .93) break; t3 -= .12; }
      if (l1 + lb < d) { t3 = 0; bx = s[1].x + s[2].x; by = s[1].y + s[2].y; lb = Math.hypot(bx, by); if (kap > 0) { let lo = 0, hi = kap; for (let i = 0; i < 9; i++) { const m = (lo + hi) / 2, c = Math.cos(-m), n = Math.sin(-m), x = s[1].x + s[2].x * c - s[2].y * n, y = s[1].y + s[2].x * n + s[2].y * c; if (Math.hypot(x, y) + l1 > d * 1.002) lo = m; else hi = m; } t3 = -lo; const c = Math.cos(t3), n = Math.sin(t3); bx = s[1].x + s[2].x * c - s[2].y * n; by = s[1].y + s[2].x * n + s[2].y * c; lb = Math.hypot(bx, by); } }
      const A = Math.acos(clamp((l1 * l1 + d * d - lb * lb) / (2 * l1 * d), -1, 1)), a1 = dir - A; t1 = a1 - Math.atan2(s[0].y, s[0].x); t2 = Math.atan2(d * Math.sin(dir) - l1 * Math.sin(a1), d * Math.cos(dir) - l1 * Math.cos(a1)) - Math.atan2(by, bx) - t1; }
    else { const T = L.table; let i = 1; while (i < T.length - 1 && T[i][0] > d) i++; const k = clamp((T[i - 1][0] - d) / (T[i - 1][0] - T[i][0] || 1), 0, 1), fl = mix(T[i - 1][1], T[i][1], k), c = this.hind(L, fl); t2 = -fl; t3 = fl * .95; t1 = dir - Math.atan2(c.y, c.x); }
    const wrap = a => a - Math.round(a / TAU) * TAU; t1 = wrap(t1); t2 = wrap(t2);
    if (L.last && !planted) { const full = [t1, t2, t3], m = L.turnMax, c = (a, b) => b + clamp(wrap(a - b), -m, m), l = [c(t1, L.last[0]), c(t2, L.last[1]), c(t3, L.last[2])], end = (a, b, e) => { const p = (v, r) => v.x * Math.sin(r) + v.y * Math.cos(r); return p(s[0], a) + p(s[1], a + b) + p(s[2], a + b + e); };
      const dy = end(...l) - end(t1, t2, t3), h = L.tip.y - this.heightAt(L.tip.x, L.tip.z), k = dy < -h ? clamp((dy + h) / dy, 0, 1) : 0; t1 = mix(l[0], t1, k); t2 = mix(l[1], t2, k); t3 = mix(l[2], t3, k); if (k && h + end(t1, t2, t3) - end(...full) < -.002) [t1, t2, t3] = full; }   // muscles have a top speed: no snapping straight at the end of a swing
    L.angles = [t1, t2, t3]; L.sig = o.sig; L.roll = ex;
    const [u, a, c, foot, hoof] = L.bones; if (!L.front) u.position.set(L.root[0] - toLocal[0] + (slide ? L.sx : 0), L.root[1] - toLocal[1] + (slide ? L.sy : 0), L.root[2]); if (L.scap) { const r0 = this.rest, n = 'scapula' + L.k[0]; L.scap.position.set(r0[n][0] - r0.chest[0] + (slide ? L.sx : 0), r0[n][1] - r0.chest[1] + (slide ? L.sy : 0), r0[n][2]); } if (L.scap) L.scap.quaternion.setFromAxisAngle(Z, o.sig); u.quaternion.setFromAxisAngle(Z, -o.sig).multiply(Q1.setFromAxisAngle(X, phi)).multiply(Q1.setFromAxisAngle(Z, t1)); a.quaternion.setFromAxisAngle(Z, t2); c.quaternion.setFromAxisAngle(Z, t3);
    // pastern and hoof: set in world space so a planted hoof stays flat; folded back in line with the cannon while it swings
    parent.matrixWorld.decompose(V2, Q2, V3); Q2.multiply(Q1.setFromAxisAngle(X, phi)).multiply(Q1.setFromAxisAngle(Z, t1 + t2 + t3)); const tilt = E1.setFromQuaternion(Q3.setFromAxisAngle(Y, -this.yaw).multiply(Q2), 'YXZ').z;
    const A = aim - ex + sl, C = aim * .75 - ex * .8 + sink + sp + sl * .5, back = win * Math.min(0, tilt > 2 ? tilt - TAU : tilt); const wp = C + back * .95 - curl * win * .5, wh = A + back * .95 - curl * win;
    if (!planted && !again) {   // the folded toe hangs lower than the point the leg was aimed at: keep it out of the ground
      const up = (p, a) => p[0] * Math.sin(a) + p[1] * Math.cos(a), out = (p, a) => p[0] * Math.cos(a) - p[1] * Math.sin(a), dy = up(L.toe, A) - up(L.past, C) + up(L.past, wp) - up(L.toe, wh), dx = out(L.toe, A) - out(L.past, C) + out(L.past, wp) - out(L.toe, wh);
      const low = this.heightAt(L.tip.x + hx * dx, L.tip.z + hz * dx) + .002 - L.tip.y - dy; if (low > 0) { const y = L.tip.y; L.tip.y += low * 1.15; this.solve(L, aim, sink, kap, win, curl, true); L.tip.y = y; return; } }
    Q3.setFromAxisAngle(Y, heading); Q4.copy(Q3).multiply(Q1.setFromAxisAngle(Z, wp)); foot.quaternion.copy(Q2.invert()).multiply(Q4); hoof.quaternion.copy(Q4.invert()).multiply(Q3.multiply(Q1.setFromAxisAngle(Z, wh)));
    if (L.fold > .001) this.tuck(L);
  }

  // a folded leg, for kneeling and lying: fore goes down on the knee with the cannon turned back, hind lies on the hock with the cannon forward
  tuck(L, lift = 0) {
    const keep = lift ? null : L.bones.map(b => b.quaternion.clone()), f = L.fold, F = L.front, [u, a, c, foot, hoof] = L.bones, parent = F ? this.b.chest : this.b.hips, s = L.seg;
    (L.scap || u).updateWorldMatrix(false, true); const cx = Math.cos(this.yaw), cz = -Math.sin(this.yaw), J = V1.setFromMatrixPosition(c.matrixWorld), K = V2.setFromMatrixPosition(foot.matrixWorld), len = s[2].length(), r2 = Math.atan2(s[2].y, s[2].x), gy = q => this.heightAt(q.x, q.z);
    const a0 = Math.atan2(K.y - J.y, (K.x - J.x) * cx + (K.z - J.z) * cz), e = f * f * (3 - 2 * f), ang = mix(a0 > 1 ? a0 - TAU : a0, F ? -Math.PI + .07 : -.05, e), side = L.side;
    if (F) { const p = this.world(this.under + .136, L.zed * 1.05), g = this.heightAt(...p); J.set(mix(J.x, p[0], e), mix(J.y, g + .040, e), mix(J.z, p[1], e)); J.y = Math.max(J.y, gy(J) + .038, gy(J) + mix(.088, .030, e) + .030 * Math.sin(Math.PI * e) - len * Math.sin(ang)); }
    else { const [kx, kz] = this.local(K.x, K.z), p = this.world(kx, kz + side * .05 * e), y = mix(K.y, this.heightAt(...p) + .034, e); J.set(p[0] - cx * len * Math.cos(ang), y - len * Math.sin(ang), p[1] - cz * len * Math.cos(ang)); J.y = Math.max(J.y, gy(J) + .045); }
    J.y += lift; const inv = M1.copy(parent.matrixWorld).invert(), R0 = V3.setFromMatrixPosition(u.matrixWorld).applyMatrix4(inv), qw = [c, foot, hoof].map(b => b.getWorldQuaternion(new THREE.Quaternion())); J.applyMatrix4(inv).sub(R0);
    const phi = Math.atan2(-J.z, Math.max(-J.y, .1)), px = J.x, py = J.y * Math.cos(phi) + J.z * Math.sin(phi), l1 = s[0].length(), l2 = s[1].length(), d = clamp(Math.hypot(px, py), Math.abs(l1 - l2) + .004, l1 + l2 - .0005), dir = Math.atan2(py, px);
    const A = Math.acos(clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1)), a1 = F ? dir - A : dir + A, t1 = a1 - Math.atan2(s[0].y, s[0].x), t2 = Math.atan2(d * Math.sin(dir) - l1 * Math.sin(a1), d * Math.cos(dir) - l1 * Math.cos(a1)) - Math.atan2(s[1].y, s[1].x) - t1;
    u.quaternion.setFromAxisAngle(Z, F ? -L.sig : 0).multiply(Q1.setFromAxisAngle(X, phi)).multiply(Q1.setFromAxisAngle(Z, t1)); a.quaternion.setFromAxisAngle(Z, t2);
    a.updateWorldMatrix(true, false); let above = a.getWorldQuaternion(new THREE.Quaternion()); const turn = ang - r2, set = [turn, turn - (F ? .15 : .42), turn - (F ? .22 : .85)];
    [c, foot, hoof].forEach((b, i) => { const q = qw[i].slerp(Q3.setFromAxisAngle(Y, this.yaw).multiply(Q1.setFromAxisAngle(Z, set[i])), e); b.quaternion.copy(above).invert().multiply(q); above = q; });
    if (keep && e < .999) { c.updateWorldMatrix(false, true); let low = 0; for (const p of [V2.set(-L.toe[0], -L.toe[1], 0), V4.set(0, 0, 0)]) { p.applyMatrix4(hoof.matrixWorld); low = Math.max(low, gy(p) + (p === V4 ? .02 : .003) - p.y); }   // swing the toe clear of the ground on the way
      if (low > .001) { L.bones.forEach((b, i) => b.quaternion.copy(keep[i])); this.tuck(L, low); } }
  }

  // ---------- head, ears, tail, breath ----------
  head(dt, t, v, w, amp, chest, prog) {
    const B = this.b, a = this.life, r = this.random, calm = 1 - ss(.3, 2.5, v), air = this.state === 'air' || this.state === 'push', ph = this.phase;
    if (t > a.look) { a.look = t + 3 + r() * 5; const away = r() < .3; a.ty = away ? 0 : (r() - .5) * (1.5 - .35 * this.antlers); a.tp = (r() - .6) * .28; }
    const P = this.pose, free = 1 - P.busy;
    // deer turn the head in quick, separate looks and hold still in between
    { const gy = (this.plan || Math.abs(this.omega) > .1 ? 0 : a.ty) * (.15 + .85 * calm) * free, gp = a.tp * calm * free, q = mix(3.2, 7.5, calm), m = Math.max(1, Math.ceil(dt / .01)), h = dt / m; a.yv ??= 0; a.pv ??= 0;
      for (let i = 0; i < m; i++) { a.yv += ((gy - a.yaw) * q * q - 2 * q * a.yv) * h; a.yaw += a.yv * h; a.pv += ((gp - a.pitch) * q * q - 2 * q * a.pv) * h; a.pitch += a.pv * h; } }
    const c1 = q => Math.cos(TAU * (ph - q)), c2 = q => Math.cos(2 * TAU * (ph - q)), since = t - (this.landed ?? -9), dip = -.13 * bump(since, .5), slowing = clamp(-this.acc / 5.5, 0, 1);
    const nod = amp * (w[0] * .030 * c2(.62) + w[1] * .012 * c2(.30) + w[2] * .075 * c1(.18)), carry = amp * (w[0] * -.16 + w[1] * -.02 + w[2] * -.30) + slowing * .13 + dip + (air ? .05 - .16 * ss(0, .5, prog) + .12 * ss(.6, 1, prog) : 0) + (this.plan && this.plan.stage === 'gather' ? .08 : 0) + this.antlers * (amp * (w[0] * -.24 + w[1] * .02 + w[2] * .13) + (air ? .06 : 0));   // a buck walks with a low, heavy head and runs with his nose up, antlers laid back
    if (this.limp) this.neckS = (this.neckS ?? 0) + (this.hop || 0) * dt * 7; this.neckS = (this.neckS ?? carry) + (carry - (this.neckS ?? carry)) * ease(dt, .09); const n = this.neckS + nod - chest * .62; let y = a.yaw + this.bend * 1.9, p = a.pitch + Math.sin(t * .7) * .008 * calm;
    // aim the head: the neck joints share the turn that points the eyes at whatever is being watched, up to what a neck can do
    { const W = this.watch, k = this.gazeK = (this.gazeK || 0) + ((W ? 1 : 0) - (this.gazeK || 0)) * ease(dt, .22); if (W) { const d = around(Math.atan2(-(W.z - this.z), W.x - this.x) - this.yaw), g = Math.abs(d) > 2.5 ? 0 : clamp(d, -1.75, 1.75), lift = clamp(Math.atan2(W.y - this.heightAt(this.x, this.z) - this.eyes, Math.hypot(W.x - this.x, W.z - this.z)), -.35, .5); this.gazeY = (this.gazeY ?? g) + (g - (this.gazeY ?? g)) * ease(dt, .10); this.gazeP = (this.gazeP ?? lift) + (lift - (this.gazeP ?? lift)) * ease(dt, .10) } if (k > .002) { y += ((this.gazeY || 0) - y - P.yaw) * k; p += ((this.gazeP || 0) - p) * k } }
    B.neck1.rotation.set(0, y * .14 + P.yaw * .29, p * .25 + n * .45 + P.n1 + this.reach * .5); B.neck2.rotation.set(0, y * .22 + P.yaw * .26, p * .25 + n * .32 + P.n2 + this.reach * .3); B.neck3.rotation.set(0, y * .27 + P.yaw * .24, p * .2 + n * .23 + P.n3 + this.reach * .2);
    // The neck hangs in an S when the head is up. Lowering it straightens that curve out, so it reaches well forward of the chest instead of folding into it.
    { const down = B.neck1.rotation.z + B.neck2.rotation.z + B.neck3.rotation.z, s = this.long = ss(-.35, -1.35, down), R = this.rest, put = (b, n, p, k, x = 0, y = 0) => b.position.set((R[n][0] - R[p][0]) * k + x, (R[n][1] - R[p][1]) * k + y, R[n][2] - R[p][2]);
      put(B.neck1, 'neck1', 'chest', 1, .045 * s, -.035 * s); put(B.neck2, 'neck2', 'neck1', 1 + .26 * s); put(B.neck3, 'neck3', 'neck2', 1 + .36 * s); put(B.head, 'head', 'neck3', 1 + .36 * s); }
    const level = amp * (w[0] * -.05 + w[2] * .05) + this.antlers * amp * (w[2] * .10 + w[1] * .03) + nod * .25; B.head.rotation.set(-y * .08 - this.lean * .6 + P.tilt, y * .37 + P.yaw * .21, p * .3 + level - n - chest * .85 + P.hd - this.reach * .6);
    if (P.ground > .001) { const N = B.neck1.rotation.z + B.neck2.rotation.z + B.neck3.rotation.z; B.head.rotation.z = mix(B.head.rotation.z, this.nodDown + .13 * this.antlers - chest - N + P.hd, clamp(P.ground, 0, 1)); }   // muzzle down and forward; a big rack is carried a little flatter to keep the tines out of the grass   // eyes stay level while the body works
    const rate = 1.9 + 5.5 * this.effort; a.br = (a.br || 0) + rate * dt; const b = .5 + .5 * Math.sin(a.br), deep = 1 + .8 * this.effort; B.spine.scale.set(1, 1 + .007 * b * deep, 1 + .024 * b * deep); B.spine2.scale.set(1, 1 / B.spine.scale.y, 1 / B.spine.scale.z);
    this.ears += ((air ? .15 : amp * (w[2] * .75 + w[1] * .12)) - this.ears) * ease(dt, .18); const flop = amp * (w[2] * .10 * c1(.75) + w[1] * .05 * c2(.3)) + .22 * bump(since - .05, .32);
    for (const [n, s] of [['earL', 1], ['earR', -1]]) { if (t > a[n] + .5) a[n] = t + 1.2 + r() * 5; const f = bump(t - a[n], .34) * (1 - this.ears) * (1 - .8 * P.earF), o = s > 0 ? [.10, .20, -.06] : [-.02, .10, .05];   // never a mirrored pair
      B[n].rotation.set(o[0] + s * (.06 * Math.sin(t * .6 + s) * calm + f * .22), o[1] * (1 - P.earF) + s * (.16 * Math.sin(t * .43 + s * 2) * calm * (1 - P.earF) + f * .75 + this.ears * .35 + EAR[0] * P.earF + EAR[1] * P.earB), o[2] * (1 - P.earF) + f * .15 + this.ears * .62 + flop + EAR[2] * P.earF + EAR[3] * P.earB); }
    this.tail += ((air ? .85 : amp * (w[2] * .80 + w[1] * .14) * (1 - P.tuck)) - this.tail) * ease(dt, .28); if (t > a.tail + 1.6) a.tail = t + 4 + r() * 6;
    const q = bump(t - a.tail, 1.5) * (1 - this.tail), z = u => Math.sin((t - a.tail) * 13 - u), up = P.flare, T = Math.max(0, this.tail * (1 - up) - P.tuck * .12) + P.tail, wag = T * amp * .30 * (1 - up) + up * .50 * Math.sin(t * 11) * clamp(v / 4, .15, 1) + P.wave * Math.sin(t * 7.5) * .45; B.tail1.rotation.set(q * z(0) * .32 + wag * c1(.2), 0, -q * .22 - T * 1.15 - up * 1.75 + P.tuck * .22); B.tail2.rotation.set(q * z(.8) * .4 + wag * c1(.3), 0, -T * .55 - up * .62 + T * amp * .16 * c1(.5)); B.tail3.rotation.set(q * z(1.6) * .4 + wag * c1(.4), 0, -T * .30 - up * .30 + T * amp * .2 * c1(.6)); B.tail1.scale.set(1, 1, 1 + .55 * up);
    if (t > a.chew + 5) a.chew = t + 7 + r() * 8; const j = Math.max(bump(t - a.chew, 5) * calm * free, P.chew); const cud = t * 7.2, over = P.tongue * P.lick, out = P.tongue * (1 - P.lick);
    B.jaw.rotation.set(.02 * j * Math.sin(cud), .085 * j * Math.sin(cud), .008 - .062 * j * (1 - Math.cos(cud)) - .10 * this.effort - .38 * P.open);   // chewing goes round: down, across, over
    if (B.tongue) { const R = this.rest, f = .050 * P.tongue - .010 * Math.min(1, P.open * 2) * (1 - P.tongue), go = (b, n, p, x, y) => b.position.set(R[n][0] - R[p][0] + x * .875 + y * .485, R[n][1] - R[p][1] - x * .485 + y * .875, 0);
      go(B.tongue, 'tongue', 'jaw', f, .004 * P.tongue); go(B.tongue2, 'tongue2', 'tongue', f * .9, 0); B.tongue.rotation.set(0, 0, .42 * over + .10 * P.open + .06 * j * Math.sin(cud + 1)); B.tongue2.rotation.set(0, .5 * out * Math.sin(t * 5), 1.55 * over - .55 * out + .04 * Math.sin(t * 40) * Math.min(1, P.open) * (1 - P.tongue)); } if (B.lip) B.lip.rotation.set(0, 0, .40 * P.lip);
    if (t > a.blink + .2) a.blink = t + 1.6 + r() * 5; a.shut = Math.max(bump(t - a.blink, .2), .8 * bump(since, .16), P.shut);
  }
}
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1), V1 = new THREE.Vector3(), V2 = new THREE.Vector3(), V3 = new THREE.Vector3(), V4 = new THREE.Vector3(), M1 = new THREE.Matrix4(), E1 = new THREE.Euler(), Q1 = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), Q3 = new THREE.Quaternion(), Q4 = new THREE.Quaternion();
const EAR = [-.75, .55, -.10, .62];   // how far the ears swing to point ahead, and to lie back
