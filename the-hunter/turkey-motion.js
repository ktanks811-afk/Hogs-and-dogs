// Wild turkeys in the hunt, the same motion as in the artifact "Wild turkeys", plus die() and long flights.
// Moves and poses a turkey: it plants its feet on the ground, holds its head still between steps like the real bird, struts, gobbles, feeds, scratches, flies and roosts.
//   const m = new TurkeyMotion(bird, (x, z) => groundHeight);
//   m.go('walk' | 'run' | 'stand'); m.turn = -1..1 (+ is left); m.mode = 'normal' | 'strut' | 'feed' | 'alert' | 'roost'; m.act('gobble' | 'yelp' | 'cluck' | 'putt' | 'purr' | 'drum' | 'scratch' | 'flap');
//   m.flyTo({x, y, z}, { perch: true });  m.update(dt);   m.onsay = (call) => play it;  m.onstep = (speed) => footfall;  m.onflap = (k) => wingbeat
import * as THREE from 'three';
const V = (x, y, z) => new THREE.Vector3(x, y, z), R = Math.PI / 180, clamp = (x, a, b) => Math.min(b, Math.max(a, x)), lerp = (a, b, t) => a + (b - a) * t, sm = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
const Z = V(0, 0, 1), Y = V(0, 1, 0), X = V(1, 0, 0), qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), qc = new THREE.Quaternion(), va = V(), vb = V(), vc = V();
export const SPEED = { stand: 0, strut: .22, feed: .28, walk: .95, trot: 2.4, run: 5.6, fly: 13 };
// neck: slope of each part in degrees from level, then the head's own tilt
const NECK = { rest: [50, 66, 78, 82, 0], walk: [46, 60, 74, 80, 0], alert: [70, 84, 90, 90, 3], run: [32, 46, 62, 70, 0], feed: [-34, -62, -78, -74, -72], strut: [112, 138, 84, 6, -16], gobble: [30, 38, 48, 56, 14], yelp: [54, 64, 72, 70, 8], drum: [118, 144, 88, -4, -28], fly: [4, 14, 28, 34, -4], sleep: [112, 138, 92, 22, -10], look: [58, 74, 84, 86, -4] };
const DUR = { gobble: 1.25, yelp: 3.1, cluck: .5, putt: .5, purr: 1.6, drum: 2.4, scratch: 3.4, flap: 2.2 };

export class TurkeyMotion {
  constructor(bird, heightAt = () => 0, rand = Math.random) {
    Object.assign(this, { bird, b: bird.bones, r: bird.rest, heightAt, rand, size: bird.info.size, tom: bird.info.sex === 'tom' });
    this.pos = V(); this.yaw = 0; this.speed = 0; this.targetSpeed = 0; this.turn = 0; this.turnNow = 0; this.mode = 'normal'; this.t = 0; this.phase = 0; this.now = null; this.nowT = 0; this.gust = 0;
    this.k = { strut: 0, fan: 0, flight: 0, pitch: 0, drop: 0, jaw: 0, gait: 0, roost: 0, tailUp: 0 }; this.neck = [...NECK.rest]; this.look = { yaw: 0, to: 0, t: 0 }; this.peck = 0; this.reach = .5; this.air = null; this.beardA = 0; this.beardV = 0;
    const w = n => { let o = this.b[n], p = V(); while (o && o.name !== 'root') { p.add(this.r[o.name]); o = o.parent; } return p; };
    this.w = Object.fromEntries(Object.keys(this.b).map(n => [n, w(n)])); const g = this.w;
    this.nd = [['neck1', 'neck2'], ['neck2', 'neck3'], ['neck3', 'neck4'], ['neck4', 'head']].map(([a, c]) => Math.atan2(g[c].y - g[a].y, g[c].x - g[a].x) / R);
    this.legs = ['R', 'L'].map((s, i) => ({ s, sg: s === 'R' ? 1 : -1, off: i * .5, hip: g['thigh' + s], len: [g['shin' + s].distanceTo(g['thigh' + s]), g['tarsus' + s].distanceTo(g['shin' + s]), g['foot' + s].distanceTo(g['tarsus' + s])], d: [g['shin' + s].clone().sub(g['thigh' + s]).normalize(), g['tarsus' + s].clone().sub(g['shin' + s]).normalize(), g['foot' + s].clone().sub(g['tarsus' + s]).normalize()], home: g['foot' + s].clone(), at: V(), from: V(), lift: 0, roll: 0, curl: 0, down: true, swing: 0 }));
    this.folds = Object.keys(bird.pose).map(n => ({ n, b: this.b[n], r: this.r[n], ...bird.pose[n], tail: n.startsWith('tail_'), i: n.startsWith('tail_') ? +n.slice(5) - 8.5 : 0, arm: /^(hum|fore|hand)/.test(n), g: n.endsWith('L') ? -1 : 1, pri: n.startsWith('pri') ? +n.slice(3, -1) : -1 }));
    this.plant();
  }
  get busy() { return !!this.air || !!this.now; }
  go(k) { this.gait = k; this.targetSpeed = SPEED[k] ?? k; }
  place(x, z, yaw = this.yaw) { this.pos.set(x, this.heightAt(x, z), z); this.yaw = yaw; this.plant(); }
  world(v, o = V()) { const c = Math.cos(this.yaw), s = Math.sin(this.yaw), k = this.size; return o.set(this.pos.x + (v.x * c + v.z * s) * k, this.pos.y + v.y * k, this.pos.z + (-v.x * s + v.z * c) * k); }
  local(p, o = V()) { const c = Math.cos(this.yaw), s = Math.sin(this.yaw), k = 1 / this.size, x = p.x - this.pos.x, z = p.z - this.pos.z; return o.set((x * c - z * s) * k, (p.y - this.pos.y) * k, (x * s + z * c) * k); }
  footY(x, z) { return this.air?.perchY ?? (this.perch ? this.perch.y : this.heightAt(x, z)); }
  plant() { for (const l of this.legs) { this.world(l.home, l.at); l.at.y = this.footY(l.at.x, l.at.z); l.from.copy(l.at); l.down = true; l.swing = 0; } }
  act(k) { if (this.air || (this.now && DUR[this.now] - this.nowT > .25)) return false; if (!this.tom && (k === 'gobble' || k === 'drum')) return false; this.now = k; this.nowT = 0; if (k !== 'scratch' && k !== 'flap') this.onsay?.(k); return true; }
  // up to a limb, or down to the ground: a crouch, a leap, hard wingbeats, a glide, then feet out and flare
  flyTo(to, { perch = false, yaw: yawEnd = null, arc = null } = {}) { if (this.air) return; const p = V(to.x, to.y, to.z), d = Math.hypot(p.x - this.pos.x, p.z - this.pos.z), up = p.y - this.pos.y; this.now = null; this.mode = 'normal'; this.targetSpeed = 0;
    const T = clamp(1.0 + d / 8.5 + Math.max(0, up) / 5, 1.4, 6); this.air = { arc, from: this.pos.clone(), to: p, T, t: -.45, perch, up, d, yaw0: this.yaw, yawEnd, yaw1: d > .3 ? Math.atan2(-(p.z - this.pos.z), p.x - this.pos.x) : this.yaw, beat: 0, vy: 0 }; this.perch = null; }

  update(dt) {
    dt = Math.min(dt, .1); this.t += dt; if (this.dead) return this.falling(dt); const k = this.k, t = this.t, ease = (n, to, tau) => { k[n] += (to - k[n]) * (1 - Math.exp(-dt / tau)); };
    if (this.now) { this.nowT += dt; if (this.nowT > DUR[this.now]) this.now = null; }
    const act = this.now, a = act ? this.nowT / DUR[act] : 0, strut = this.mode === 'strut' && !this.air, feed = this.mode === 'feed' && !this.air;
    // ---- travel ----
    let want = this.targetSpeed; if (strut) want = Math.min(want, SPEED.strut * (act === 'drum' ? 2.2 : 1)); if (feed) want = Math.min(want, SPEED.feed) * (Math.sin(t * .9) > .35 ? 1 : 0); if (this.mode === 'roost' || act === 'gobble' || act === 'scratch' || act === 'flap') want = 0;
    this.speed += clamp(want - this.speed, -dt * 7, dt * (want > 2 ? 6 : 2.2)); if (this.speed < .01 && !want) this.speed = 0;
    this.turnNow += (this.turn - this.turnNow) * (1 - Math.exp(-dt / .15)); const wz = this.turnNow * (1.5 + .25 * this.speed); const v = this.speed * this.size;
    if (!this.air && !this.perch) { this.yaw += wz * dt; this.pos.x += Math.cos(this.yaw) * v * dt; this.pos.z -= Math.sin(this.yaw) * v * dt; this.pos.y = this.heightAt(this.pos.x, this.pos.z); }
    ease('strut', strut ? 1 : 0, strut ? .42 : .55); ease('gait', sm(1.6, 4.2, this.speed), .2); ease('roost', this.mode === 'roost' ? 1 : 0, .6);
    if (this.air) this.fly(dt); else ease('flight', act === 'flap' ? sm(0, .12, a) * (1 - sm(.80, .98, a)) : 0, .06);
    const st = k.strut, fl = k.flight, run = k.gait;
    // ---- legs: who is on the ground ----
    const moving = this.speed > .03 || Math.abs(wz) > .15, vv = Math.max(this.speed, Math.abs(wz) * .16, .12), stride = lerp(.20 + .62 * Math.min(vv, 1.1) ** .72, .30 + .29 * vv, sm(1, 3, vv)), T = stride / vv, duty = clamp(.70 - .115 * vv, .30, .68);
    if (moving && !this.air) this.phase = (this.phase + dt / T) % 1; let bob = 0, sway = 0;
    if (!this.air) for (const l of this.legs) { const home = this.world(l.home, va); 
      if (act === 'scratch') { this.scratch(l, a, home); continue; }
      if (moving) { const p = (this.phase + l.off) % 1; 
        if (p < duty) { if (!l.down) { l.down = true; l.at.y = this.footY(l.at.x, l.at.z); this.onstep?.(this.speed, l.s); } l.lift = 0; l.st = p / duty; l.swing = 0; }
        else { const q = (p - duty) / (1 - duty); if (l.down) { l.down = false; l.from.copy(l.at); } const left = (1 - q) * (1 - duty) * T, ahead = left + duty * T * .5, ang = this.yaw + wz * ahead, c = Math.cos(ang), s = Math.sin(ang), hx = l.home.x * this.size, hz = l.home.z * this.size * lerp(1, .55, run);
            const lx = this.pos.x + Math.cos(this.yaw + wz * ahead / 2) * v * ahead + hx * c + hz * s, lz = this.pos.z - Math.sin(this.yaw + wz * ahead / 2) * v * ahead - hx * s + hz * c, e = sm(0, 1, q);
            l.at.set(lerp(l.from.x, lx, e), 0, lerp(l.from.z, lz, e)); l.at.y = lerp(l.from.y, this.footY(lx, lz), e); l.lift = Math.sin(Math.PI * q ** .85) * lerp(.045 + .035 * Math.min(1, vv), .14, run) * this.size; l.swing = q; } }
      else { // standing: finish a step, or take a small one when a foot is left behind
        if (!l.down || l.fix) { l.q = Math.min(1, (l.q ?? .3) + dt / .26); const e = sm(0, 1, l.q); if (l.down) { l.down = false; l.from.copy(l.at); l.q = 0; } l.at.lerpVectors(l.from, home, e); l.at.y = lerp(l.from.y, this.footY(home.x, home.z), e); l.lift = Math.sin(Math.PI * l.q) * .04 * this.size; l.swing = l.q; if (l.q >= 1) { l.down = true; l.fix = false; l.lift = 0; l.swing = 0; l.q = null; this.onstep?.(.3, l.s); } }
        else if (Math.hypot(l.at.x - home.x, l.at.z - home.z) > .035 * this.size && this.legs.every(o => o === l || (o.down && !o.fix))) { l.fix = true; l.from.copy(l.at); l.q = 0; } l.st = .5; }
      }
    if (moving) { const p2 = this.phase * 4 * Math.PI; bob = Math.cos(p2 - (run > .5 ? 2.2 : .6)) * lerp(.006, .020, run); sway = Math.sin((this.phase + .5 - duty / 2) * 2 * Math.PI) * lerp(1, .3, run) * Math.min(1, vv * 2); }
    // ---- body ----
    const pk = feed ? this.feeding(dt) : 0; let pitch = 0; pitch += -(16 + 19 * this.reach) * pk - 4 * run + 6 * st + (act === 'gobble' ? -7 * Math.sin(Math.PI * a) : 0); if (this.mode === 'alert') pitch += 7; if (act === 'scratch') pitch += -9; if (this.air) pitch = this.air.pitch ?? 0; pitch = lerp(pitch, 8, k.roost); ease('pitch', pitch, feed ? .16 : .12);
    let drop = .012 + .030 * run + (.03 + .115 * this.reach) * pk + .010 * st + .20 * k.roost; if (moving) drop += .020 * sm(.5, 1.2, vv); if (act === 'scratch') drop += .02; if (this.air) drop = this.air.drop ?? 0; ease('drop', drop, .10);
    const breath = Math.sin(t * 1.9) * .004, B = this.b, rt = this.r; const shake = act === 'gobble' ? Math.sin(this.nowT * 2 * Math.PI * 13) * sm(.12, .25, a) * (1 - sm(.75, .95, a)) : 0;
    const drum = act === 'drum' ? sm(.06, .16, a) * (1 - sm(.7, .95, a)) : 0, quiver = drum * Math.sin(t * 95) * .8;
    B.root.position.copy(this.pos); B.root.rotation.set(0, this.yaw, 0); B.body.position.set(rt.body.x, rt.body.y - k.drop + bob + breath * .4 + .012 * drum, sway * .012);
    B.body.quaternion.setFromAxisAngle(Z, k.pitch * R).premultiply(qa.setFromAxisAngle(X, (sway * 2.6 + (this.air?.bank ?? 0) - this.turnNow * this.speed * 2.2) * R)); B.chest.rotation.set(-sway * 1.6 * R, sway * 1.5 * R, (breath * 120 + 3 * st) * R);
    this.neckPose(dt, pk, act, a, shake, drum, moving, vv, run, duty);
    // ---- feathers: wings, tail ----
    ease('fan', act === 'gobble' && !strut ? .12 : 0, .15); const fan = Math.max(st, k.fan), air = this.air; const beat = act === 'flap' ? this.nowT * 4.6 * 2 * Math.PI : (air?.beat ?? 0), amp = act === 'flap' ? .8 : (air?.amp ?? 0), upk = Math.cos(beat);
    if (amp > .3) { const n = Math.floor(beat / (2 * Math.PI) + .45); if (n !== this.beatN) { this.beatN = n; this.onflap?.(amp); } }
    const tailFan = clamp(Math.max(fan, (air?.fan ?? 0)), 0, 1), drag = strut ? .5 + .5 * Math.sin(t * .7) : 0;
    this.wings(st, fl, tailFan, beat, amp, drum, drag, quiver);
    ease('tailUp', strut ? 90 + 5 * Math.sin(t * .8) + 4 * drum : act === 'gobble' ? 8 : this.mode === 'alert' ? -4 : pk * 14 + run * 6, .25); const tu = air ? (air.tail ?? 0) : k.tailUp; B.tail.rotation.set(0, (strut ? Math.sin(t * .55) * 9 : sway * 2.5) * R, -tu * R);
    // ---- beard swings ----
    const acc = -this.beardA * 95 - this.beardV * 4.2 + sway * 22 + (shake * 60) + this.speed * 4 * Math.sin(this.phase * 12.57); this.beardV += acc * dt; this.beardA += this.beardV * dt; this.beardA = clamp(this.beardA, -.8, .8); const hang = -k.pitch * R; B.beard1.rotation.set(sway * .06, 0, hang * .9 + this.beardA * .5 - .06 * run); B.beard2.rotation.set(sway * .1, 0, this.beardA * .6); B.beard1.position.copy(rt.beard1);
    const mood = this.mood = clamp((this.mood ?? 0) + (strut || act === 'gobble' ? dt / 1.6 : -dt / 4), 0, 1); this.bird.strut(clamp(st + .10 * drum + (act === 'gobble' ? .10 * Math.sin(Math.PI * a) : 0), 0, 1.12), mood);
    this.blink = (this.blink ?? 2) - dt; if (this.blink < 0) this.blink = 1.5 + this.rand() * 4; this.bird.eyes((this.asleep && k.roost > .7) || this.blink < .11);
    this.legPose(run); this.bird.group.updateMatrixWorld(true);
    if (pk > .95) { va.set(.052, -.004, 0).applyMatrix4(B.head.matrixWorld); const h = (va.y - this.heightAt(va.x, va.z)) / this.size; if (this.pecking > .9 || h < .004) this.reach = clamp(this.reach + clamp(h - .006, -.05, .05) * dt * 40, 0, 1.15); }   // learn how far down the ground is
  }

  wings(st, fl, tailFan, beat, amp, drum = 0, drag = 0, quiver = 0) {
    for (const f of this.folds) { const q = f.b.quaternion, p = f.b.position; 
      if (f.tail) { q.identity().slerp(f.strut.q, tailFan); p.lerpVectors(f.r, f.strut.p, tailFan); if (quiver) q.premultiply(qa.setFromAxisAngle(Y, quiver * .5 * R)); continue; }
      const s1 = st * (1 - fl); q.identity(); p.copy(f.r); if (s1 > .001) { q.slerp(f.strut.q, s1); p.lerp(f.strut.p, s1); if (f.pri >= 0) q.premultiply(qa.setFromAxisAngle(Z, (drum * 6 + drag * 3) * R * (.4 + .06 * f.pri))); }
      if (fl > .001) { q.slerp(f.flight.q, fl); p.lerp(f.flight.p, fl);
        if (amp && f.arm) { const lag = f.n.startsWith('hum') ? 0 : f.n.startsWith('fore') ? .5 : 1.0, up = Math.cos(beat - lag), h = lag === 0 ? 10 + 46 * up : lag === .5 ? 4 + 10 * up : 6 * up; qa.setFromAxisAngle(X, -h * f.g * amp * fl * R); q.premultiply(qa);
          if (lag === 0) q.premultiply(qa.setFromAxisAngle(Z, -Math.sin(beat) * 12 * amp * fl * R)); else { const cl = Math.max(0, Math.sin(-beat + .3)) * (lag === .5 ? 34 : -46) * amp * fl; q.premultiply(qa.setFromAxisAngle(Y, cl * f.g * R)); } }
        if (f.pri >= 0 && amp) q.premultiply(qa.setFromAxisAngle(X, Math.sin(beat - .9) * (4 + f.pri) * f.g * amp * fl * R)); } }
  }
  // shot: a bird in the air drops and tumbles, one on the ground goes over on its side. Either way the wings beat for a few seconds, as they do in life
  die({ x = 0, y = 0, z = 0, side = this.rand() < .5 ? 1 : -1 } = {}) {
    const f = this.air, up = !!f && f.t > 0 || !!this.perch, v = f && f.t > 0 ? 9 : this.speed * this.size; this.dead = { t: 0, side, up, vx: Math.cos(this.yaw) * v * .8 + x, vy: Math.max(-2, Math.min(3, f?.vy || 0)) + y, vz: -Math.sin(this.yaw) * v * .8 + z, roll: 0, spin: 0, w: up ? (4 + this.rand() * 5) * side : 0, lay: 0, beat: 0, wild: .75 + this.rand() * .5 }; this.mode = 'normal'; this.now = null; this.targetSpeed = 0; this.air = null; this.perch = null; this.asleep = false;
  }
  falling(dt) {
    const D = this.dead, k = this.k, B = this.b, rt = this.r, go = (n, to, tau) => { k[n] += (to - k[n]) * (1 - Math.exp(-dt / tau)) }; D.t += dt; const g = this.heightAt(this.pos.x, this.pos.z);
    if (D.up) { D.vy -= 9.8 * dt; const q = Math.exp(-dt * .7); D.vx *= q; D.vz *= q; this.pos.x += D.vx * dt; this.pos.y += D.vy * dt; this.pos.z += D.vz * dt; D.roll += D.w * dt; if (this.pos.y <= this.heightAt(this.pos.x, this.pos.z)) { D.up = false; D.t = 0; D.roll = wrap(D.roll); D.side = D.roll < 0 ? -1 : 1; this.pos.y = this.heightAt(this.pos.x, this.pos.z); this.onland?.(false, true) } }
    else { const slow = Math.exp(-dt * 5); D.vx *= slow; D.vz *= slow; D.lay += (1 - D.lay) * (1 - Math.exp(-dt / .16)); this.pos.x += D.vx * dt; this.pos.z += D.vz * dt; this.pos.y = this.heightAt(this.pos.x, this.pos.z) }
    const T = D.t, bout = D.up ? .8 : T < 6 ? Math.exp(-T / 2.6) * (Math.sin(T * 2.1 + 1.1) > -.35 ? 1 : .15) * (1 - sm(4.6, 6, T)) * D.wild : 0; D.k = (D.k ?? 0) + (bout - (D.k ?? 0)) * (1 - Math.exp(-dt / .09)); D.beat += dt * 6.2 * 2 * Math.PI; if (D.k > .25) { const n = Math.floor(D.beat / 6.2832); if (n !== this.beatN) { this.beatN = n; this.onflap?.(D.k) } }
    if (!D.up) { D.spin += (Math.sin(T * 7.3) + .6) * D.k * dt * 1.1 * D.side; D.roll += (D.side * (84 + 16 * D.k * Math.sin(D.beat * .5)) * R - D.roll) * (1 - Math.exp(-dt / .14)) } this.yaw += D.up ? 0 : D.spin * dt * 2; this.speed = 0;
    go('strut', 0, .3); go('flight', clamp(D.k * 1.05, D.up ? .7 : .10, 1), .08); go('pitch', D.up ? -12 : 0, .2); go('jaw', 7, .4);
    const low = lerp(rt.body.y, .100, D.up ? .25 : D.lay), hop = D.up ? 0 : D.k * .05 * Math.max(0, Math.sin(D.beat * .5)); B.root.position.copy(this.pos); B.root.rotation.set(0, this.yaw, 0); B.body.position.set(rt.body.x, low + hop, 0); B.body.quaternion.setFromAxisAngle(X, D.roll).multiply(qa.setFromAxisAngle(Z, k.pitch * R)); B.chest.rotation.set(0, 0, 0);
    this.wings(k.strut, k.flight, .03 + .4 * D.k, D.beat, D.k * .8); B.tail.rotation.set(0, 0, -6 * R);
    const loose = Math.sin(T * 9) * 16 * D.k, N = [18 + loose, 8 + loose, -4 + loose * .5, -16, -34], f = 1 - Math.exp(-dt / .14); this.neck = this.neck.map((x, i) => x + (N[i] - x) * f); let prev = k.pitch; ['neck1', 'neck2', 'neck3', 'neck4'].forEach((n, i) => { const want = this.neck[i] - this.nd[i], z = want - prev; prev = want; B[n].quaternion.setFromAxisAngle(Z, z * R).premultiply(qa.setFromAxisAngle(Y, D.side * [20, 12, -8, -14][i] * (D.up ? .3 : D.lay) * R)) }); B.neck1.position.copy(rt.neck1); B.head.quaternion.setFromAxisAngle(Z, (this.neck[4] - prev) * R); B.jaw.rotation.z = -k.jaw * R; B.snood1.rotation.set(0, 0, 0); B.snood2.rotation.set(0, 0, 0); B.beard1.rotation.set(0, 0, .2); B.beard2.rotation.set(0, 0, 0);
    this.mood = clamp((this.mood ?? 0) - dt / 3, 0, 1); this.bird.strut(k.strut, this.mood); this.bird.eyes(T > .6 && !D.up); this.air = { legs: .22 + .10 * D.k * Math.sin(D.beat * .4) }; this.legPose(0); this.air = null; this.bird.group.updateMatrixWorld(true);
  }
  get still() { return !!this.dead && !this.dead.up && this.dead.t > 6.4 }

  feeding(dt) { this.peck += dt; const c = this.peck % 5.2; this.up = c > 4.1 ? sm(4.1, 4.4, c) * (1 - sm(4.9, 5.2, c)) : 0; return 1 - this.up; }
  scratch(l, a, home) { // right, left, left, right, then a step back to look for acorns
    const beats = [[.02, 'R'], [.20, 'L'], [.36, 'L'], [.54, 'R']], c = Math.cos(this.yaw), s = Math.sin(this.yaw); let x = 0, y = 0, roll = 0; for (const [b, w] of beats) if (w === l.s) { const q = (a - b) / .16; if (q > 0 && q < 1) { x = q < .35 ? .13 * sm(0, .35, q) : lerp(.13, -.17, sm(.35, .75, q)) * (1 - sm(.8, 1, q)); y = q < .35 ? .085 * Math.sin(q / .35 * 1.57) : q < .45 ? .085 * (1 - sm(.35, .45, q)) : q > .75 ? .035 * Math.sin((q - .75) / .25 * 3.14) : 0; roll = q; if (q > .4 && !l.hit) { l.hit = true; this.onscratch?.(l.s); } } else if (q >= 1) l.hit = false; }
    const k = this.size; l.at.set(home.x + x * c * k, 0, home.z - x * s * k); l.at.y = this.footY(l.at.x, l.at.z); l.lift = y * k; l.swing = y > .004 ? .5 : 0; l.st = .5; l.down = true; l.fix = false; }

  neckPose(dt, pk, act, a, shake, drum, moving, vv, run, duty) {
    const k = this.k, B = this.b, st = k.strut, m = (A, C, t) => A.map((x, i) => lerp(x, C[i], t)); let N = moving ? NECK.walk : NECK.rest, tau = .16; if (this.mode === 'alert') N = NECK.alert;
    N = m(N, NECK.run, run); N = m(N, NECK.feed, pk); if (pk > .5) { const c = this.peck * 2.6 % 1, d = c < .3 ? Math.sin(c / .3 * Math.PI) : 0; N = N.map((x, i) => x - d * [3, 6, 9, 6, 9][i]); this.pecking = d; k.jawTo = c > .1 && c < .28 ? 9 : 0; tau = .05; } N = m(N, NECK.strut, st); N = m(N, NECK.drum, drum); if (this.mode === 'roost') N = m(N, NECK.sleep, k.roost * (this.asleep ? 1 : 0)); if (this.air) N = m(N, NECK.fly, k.flight);
    let jaw = 0; if (act === 'gobble') { const e = sm(0, .14, a) * (1 - sm(.80, 1, a)); N = m(N, NECK.gobble, e); jaw = e * (13 + 6 * Math.abs(shake)); tau = .055; } if (act === 'yelp') { const e = sm(0, .08, a) * (1 - sm(.9, 1, a)), q = Math.abs(Math.sin(this.nowT * Math.PI * 3.05)); N = m(N, NECK.yelp, e); N = N.map((x, i) => x - e * q * [3, 4, 3, 2, -3][i]); jaw = e * q * 13; tau = .05; } if (act === 'cluck' || act === 'putt') { const q = Math.sin(Math.min(1, a * 2.4) * Math.PI); N = m(N, NECK.alert, act === 'putt' ? .8 : .25); jaw = q * 10; N[4] += q * 5; } if (act === 'purr') jaw = 3 + 1.5 * Math.sin(this.t * 70); if (act === 'scratch') N = m(N, NECK.look, .7);
    // looking around, and the still-then-thrust head of a walking bird
    this.look.t -= dt; if (this.look.t < 0) { const wide = this.mode === 'alert' ? 58 : 34; this.look.t = .5 + this.rand() * (this.mode === 'alert' ? 1.1 : 2.4); this.look.to = moving && this.speed > .5 ? (this.rand() - .5) * 14 : (this.rand() - .5) * 2 * wide; this.look.tilt = (this.rand() - .5) * 10; } if (pk > .5 || act === 'gobble' || this.air) this.look.to *= .9; this.look.yaw += (this.look.to - this.look.yaw) * (1 - Math.exp(-dt / .055)); this.look.roll = (this.look.roll ?? 0) + ((this.look.tilt ?? 0) - (this.look.roll ?? 0)) * (1 - Math.exp(-dt / .08));
    let bobx = 0; if (moving && run < .9 && pk < .5) { const p = (this.phase * 2 + .15) % 1; bobx = p < .62 ? lerp(1, -1, p / .62) : lerp(-1, 1, sm(.62, 1, p)); bobx *= 7.5 * Math.min(1, vv * 1.4) * (1 - run) * (1 - .4 * st); }
    const f = 1 - Math.exp(-dt / tau); this.neck = this.neck.map((x, i) => x + (N[i] - x) * f); let prev = k.pitch + 3 * st; const y = this.look.yaw * (1 - .5 * st), names = ['neck1', 'neck2', 'neck3', 'neck4'];
    const sink = Math.max(st, this.asleep ? k.roost : 0); B.neck1.position.set(this.r.neck1.x - .035 * sink, this.r.neck1.y - .075 * sink, 0);
    names.forEach((n, i) => { const want = this.neck[i] - bobx * [1, 1.1, .8, .3][i] - this.nd[i], z = want - prev; prev = want; B[n].quaternion.setFromAxisAngle(Z, z * R).multiply(qa.setFromAxisAngle(Y, y * [.06, .12, .16, .22][i] * R)); if (shake) B[n].quaternion.multiply(qa.setFromAxisAngle(X, shake * [1, 2, 3, 4][i] * R)); });
    B.head.quaternion.setFromAxisAngle(Z, (this.neck[4] - prev) * R).multiply(qa.setFromAxisAngle(Y, (y * .44 + shake * 5) * R)).multiply(qa.setFromAxisAngle(X, ((this.look.roll ?? 0) + shake * 7) * R));
    k.jaw += ((jaw || (pk > .5 ? k.jawTo ?? 0 : 0)) - k.jaw) * (1 - Math.exp(-dt / .03)); B.jaw.rotation.z = -k.jaw * R; const sw = shake * 16 + Math.sin(this.t * 2.3) * 2; B.snood1.rotation.set(sw * .5 * R, 0, st * Math.sin(this.t * 1.7) * 2 * R); B.snood2.rotation.set(sw * R, 0, 0);
  }

  legPose(run) {
    const B = this.b, body = B.body, kRoost = this.k.roost, air = this.air; body.updateMatrix(); const bq = body.quaternion, inv = qc.copy(bq).invert().clone();
    for (const l of this.legs) { const s = l.s, hip = va.copy(l.hip).sub(this.w.body).applyQuaternion(bq).add(body.position), sw = l.swing; const F = this.local(l.at, vb); F.y += (l.lift / this.size) + this.w['foot' + s].y; let toe = 0, tau, curl = 0;
      // slope of the shank: upright under the bird, leaning forward as the foot is left behind
      const back = clamp((hip.x + .012 - F.x) / .22, -1, 1.2); tau = 74 - 30 * back; if (sw) { const q = Math.sin(Math.PI * sw); tau -= 34 * q * lerp(.8, 1.5, run); toe = -(1 - sm(.55, .95, sw)) * (24 + 42 * q) * lerp(.8, 1.2, run); curl = q * 34; } else if (back > .35) toe = -38 * sm(.35, 1.05, back) * 1; tau = lerp(tau, 38, kRoost);
      if (air) { const u = air.legs ?? 0; F.copy(hip).add(vc.set(lerp(-.20, .16, u), lerp(-.13, -.33, u), l.sg * .012)); tau = lerp(-8, 62, u); toe = lerp(-58, 12, u); curl = lerp(48, 6, u); } if (this.perch) curl = 30;
      if (toe && !air) { const c = Math.cos(toe * R), g = .070 * -Math.sin(toe * R); if (!sw) { F.y += g; F.x += .070 * (1 - c) * .6; } }
      const [L1, L2, L3] = l.len; let A = vc, D; for (let i = 0; i < 14; i++) { A.set(F.x - Math.cos((180 - tau) * R) * -1 * 0 - Math.cos(tau * R) * L3, F.y + Math.sin(tau * R) * L3, F.z + (hip.z - F.z) * .30); D = A.distanceTo(hip); if (D > (L1 + L2) * .985) tau += back > 0 ? 5 : -5; else if (D < (L2 - L1) * 1.12) tau += 5; else break; }
      const u = A.clone().sub(hip), d = clamp(D, (L2 - L1) * 1.02, (L1 + L2) * .995); u.multiplyScalar(1 / D); const cosA = clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1), pole = V(1, .15, l.sg * .22).addScaledVector(u, -(V(1, .15, l.sg * .22).dot(u))).normalize();
      const knee = hip.clone().addScaledVector(u, L1 * cosA).addScaledVector(pole, L1 * Math.sqrt(1 - cosA * cosA)), ank = hip.clone().addScaledVector(u, d);
      const q1 = new THREE.Quaternion().setFromUnitVectors(l.d[0], knee.clone().sub(hip).normalize()), q2 = new THREE.Quaternion().setFromUnitVectors(l.d[1], ank.clone().sub(knee).normalize()), q3 = new THREE.Quaternion().setFromUnitVectors(l.d[2], F.clone().sub(ank).normalize());
      B['thigh' + s].quaternion.copy(inv).multiply(q1); B['shin' + s].quaternion.copy(q1.invert()).multiply(q2); B['tarsus' + s].quaternion.copy(q2.invert()).multiply(q3);
      let slope = 0, roll = 0; if (!air && !this.perch && !sw) { const e = .05, c = Math.cos(this.yaw), z = Math.sin(this.yaw); slope = Math.atan((this.heightAt(l.at.x + c * e, l.at.z - z * e) - this.heightAt(l.at.x - c * e, l.at.z + z * e)) / (2 * e)); roll = Math.atan((this.heightAt(l.at.x + z * e, l.at.z + c * e) - this.heightAt(l.at.x - z * e, l.at.z - c * e)) / (2 * e)); }
      B['foot' + s].quaternion.copy(q3.invert()).multiply(qa.setFromAxisAngle(Z, slope + (sw || air ? toe : 0) * R)).multiply(qb.setFromAxisAngle(X, -roll)); const push = !sw && !air ? toe : 0; if (push) B['foot' + s].quaternion.multiply(qa.setFromAxisAngle(Z, push * R));
      for (const n of ['toeM', 'toeI', 'toeO']) { B[n + s].quaternion.setFromAxisAngle(Z, (-curl * .55 - push * .55) * R); B[n + '2' + s].quaternion.setFromAxisAngle(Z, (-curl - push * .45) * R); } B['toeH' + s].quaternion.setFromAxisAngle(Z, curl * .9 * R); }
  }

  fly(dt) {
    const f = this.air, k = this.k; f.t += dt; const set = o => Object.assign(f, o);
    if (f.t < 0) { const q = sm(-.45, -.08, f.t); this.yaw = f.yaw0 + wrap(f.yaw1 - f.yaw0) * q; k.flight += (sm(-.2, 0, f.t) - k.flight) * .5; set({ pitch: 12 * q, drop: .13 * Math.sin(q * 2.2), amp: 0, legs: 1, tail: 0, fan: 0 }); for (const l of this.legs) { this.world(l.home, l.at); l.at.y = f.from.y; } f.ground = true; f.legs = 1; this.airHold = true; }
    else { const u = clamp(f.t / f.T, 0, 1), e = u < .5 ? lerp(1.5 * u * u + .25 * u, u, u * 2) : u, h = lerp(0, 1, sm(0, 1, u * .5 + .5 * sm(0, 1, u))), arc = f.arc ?? (f.up > 0 ? .35 + .10 * f.d : .5 + .03 * f.d); const px = this.pos.y;
      const rise = f.up >= 0 ? sm(0, .86, u) : 1 - (1 - sm(.10, .97, u)); this.pos.set(lerp(f.from.x, f.to.x, lerp(e, sm(0, 1, u), .55)), lerp(f.from.y, f.to.y, rise) + arc * Math.sin(Math.PI * u) * (f.up >= 0 ? 1 : .7), lerp(f.from.z, f.to.z, lerp(e, sm(0, 1, u), .55))); this.yaw = f.yaw1; if (f.yawEnd != null) this.yaw += wrap(f.yawEnd - f.yaw1) * sm(.70, .95, u); f.vy = lerp(f.vy, (this.pos.y - px) / Math.max(dt, .001), .2);
      const flare = sm(.76, .93, u), glide = f.up < 0 ? sm(.16, .30, u) * (1 - flare) : sm(.62, .70, u) * (1 - flare) * .7, power = 1 - glide; k.flight += (1 - k.flight) * Math.min(1, dt * 22) ; f.beat += dt * 2 * Math.PI * lerp(4.4, 3.2, sm(0, .4, u)); if (u > .985) k.flight *= .8;
      set({ amp: lerp(.16, 1, power), pitch: lerp(clamp(16 + f.vy * 5, -6, 34) * (1 - .7 * glide), 40, flare) * (1 - sm(.95, 1, u) * .7), drop: 0, legs: Math.max(1 - sm(0, .14, u), sm(.72, .90, u)), tail: lerp(4, -26, flare), fan: lerp(.32, .75, flare), bank: 0 });
      if (u >= 1) { this.pos.copy(f.to); this.air = null; this.perch = f.perch ? { y: f.to.y } : null; k.pitch = f.pitch; k.drop = .06; this.plant(); this.speed = 0; this.onland?.(f.perch); } }
  }
}
const wrap = a => { a = (a + Math.PI) % (2 * Math.PI); return a < 0 ? a + Math.PI : a - Math.PI; };
