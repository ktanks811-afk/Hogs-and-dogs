// The hunter's dog: loads a breed, puts a coat on it, and gives it a dog's own ways on the deer's walking system (sitting, panting, a wagging tail, loose ears).
//   const pen = new DogPen(); await pen.load(['lab']); const d = new Dog(pen, { breed: 'lab', coat: 'yellow', grown: 0..1, ground, water }); scene.add(d.group)
//   d.pose('sit' | 'lie' | 'stand' | 'sniff' | 'bay' | 'carry' | 'eager');  d.wag = 0..1;  d.pant = 0..1;  d.bark(strength);  d.m is its DeerMotion;  d.update(dt)
//   grown: 0 a five month old pup, 1 a grown dog. A pup has a big head, short legs and big feet, and is smaller all round.
// Models are made by /mnt/project-files/dogs/source. Bones are the deer's 38, so deer-motion.js walks, trots, runs and jumps the dog too.
import * as THREE from 'three';
import { DeerPen } from './deer-body.js'; import { DeerMotion } from './deer-motion.js'; import { proportions } from './deer-shape.js';

const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), mix = (a, b, t) => a + (b - a) * t;
export const BREEDS = {
  lab: { name: 'Labrador', size: .575, best: 'fetch', text: 'Best at fetching ducks. Loves the water.', coats: { yellow: 'Yellow', black: 'Black', chocolate: 'Chocolate' }, carry: -.05, motion: { muzzle: [.262, -.115] } },
  hound: { name: 'Coonhound', size: .63, best: 'nose', text: 'Best at trailing deer. Never quits.', coats: { bluetick: 'Bluetick', blacktan: 'Black and tan', redbone: 'Redbone' }, carry: 0, motion: { muzzle: [.305, -.125] } },
  cur: { name: 'Black Mouth Cur', size: .585, best: 'grit', text: 'Best at holding hogs. Quick and brave.', coats: { yellow: 'Yellow', brindle: 'Brindle' }, carry: 0, motion: { muzzle: [.262, -.115] } },
};
const pupScales = g => { const m = (a, b = 1) => a + (b - a) * g; return n =>
  /cannon/.test(n) ? [m(1.16), m(.80), m(1.20)] : /arm|shin/.test(n) ? [m(1.10), m(.82), m(1.16)] : /upper|thigh/.test(n) ? [m(1.02), m(.86), m(1.10)] : /foot|hoof/.test(n) ? [m(1.18), m(1.12), m(1.28)]
  : /scapula/.test(n) ? [m(.94), m(.92), 1] : /hips|spine|chest/.test(n) ? [m(.86), m(.90), m(.96)] : /neck/.test(n) ? [m(.80), m(.90), m(1.04)]
  : /head/.test(n) ? [m(1.0), m(1.20), m(1.22)] : /jaw|lip/.test(n) ? [m(.98), m(1.16), m(1.18)] : /ear/.test(n) ? [m(1.16), m(1.12), m(1.16)] : /tail/.test(n) ? [m(.70), m(.85), m(.95)] : null };

export class DogPen extends DeerPen {
  constructor(base = './dogs/') { super(base, '.json'); this.info = Object.fromEntries(Object.entries(BREEDS).map(([id, b]) => [id, { id, name: b.name, size: b.size, antlers: 0 }])); this.coats = {} }
  shape(id, o) {
    const m = this.models[id], g = clamp(o.grown ?? 1, 0, 1), key = id + g.toFixed(2); if (this.shapes.has(key)) return this.shapes.get(key);
    const near = {}, far = {}, seen = new Map(); let bones = m.bones, tips; for (const [to, from] of [[near, m.near], [far, m.far]]) for (const k in from) {
      const q = from[k].geometry; if (g === 1) { to[k] = q; continue } let r = seen.get(q.attributes.position); if (!r) { r = proportions([q], m.bones, pupScales(g)); seen.set(q.attributes.position, r) } const c = new THREE.BufferGeometry(); for (const a in r.geometries[0].attributes) c.setAttribute(a, r.geometries[0].attributes[a]); c.index = q.index; to[k] = c; bones = r.bones; tips = r.tips }
    const s = { near, far, bones, tips, lie: [.50, .50], inverses: bones.map(b => new THREE.Matrix4().makeTranslation(-b[2][0], -b[2][1], -b[2][2])) }; this.shapes.set(key, s); return s;
  }
  coat(id, coat) { const k = `${id}-${coat}`; return this.coats[k] ||= new THREE.TextureLoader().loadAsync(this.base + k + '.jpg').then(t => { t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t }) }
}

// what each pose asks of the neck, trunk and legs. hind: back legs folded under. step and reach: how far the back and front feet are brought forward first
const NONE = { n1: 0, n2: 0, n3: 0, hd: 0, yaw: 0, tilt: 0, busy: 0, ground: 0, clear: 0, dropH: 0, dropF: 0, roll: 0, arch: 0, open: 0, shut: 0 };
const POSES = {
  stand: {}, eager: { n1: .10, hd: -.05, busy: .4 }, carry: { n1: .16, n2: .08, hd: .16, busy: 1, open: .5 }, swim: { n1: .16, n2: .10, hd: .02, busy: .8 },
  sniff: { busy: 1, ground: 1, clear: .04, n1: -.42, n2: -.30, n3: -.18, hd: .10, dropF: .03 },
  bay: { busy: 1, n1: .02, n2: .04, hd: .22, dropF: .07, dropH: -.0 },
  sit: { dropH: .555, dropF: .01, n1: -.10, n2: -.14, n3: -.12, hd: .16, hind: 1, step: .27 }, lie: { dropH: .600, dropF: .515, n1: .10, n2: .04, hind: 1, step: .20, reach: .30 }, nap: { dropH: .600, dropF: .525, n1: -.46, n2: -.40, n3: -.24, hd: .62, busy: 1, shut: .9, hind: 1, step: .20, reach: .30 },
};
const Q = new THREE.Quaternion(), QY = new THREE.Vector3(0, 1, 0), QX = new THREE.Vector3(1, 0, 0), QZ = new THREE.Vector3(0, 0, 1);

export class Dog {
  constructor(pen, { breed, coat, grown = 1, ground, water = () => null, random = Math.random }) {
    const B = this.B = BREEDS[breed], size = B.size * mix(.60, 1, grown); Object.assign(this, { breed, grown, wag: .3, pant: 0, name: 'stand', goal: { ...NONE }, vel: {}, t: 0, ear: [0, 0], earV: [0, 0], talk: 0, wet: 0, deep: false, r: random });
    this.body = pen.make(breed, { size, grown }); this.group = this.body.group; this.size = size; const mat = this.coatM = this.body.near.children.find(m => m.material.name === 'Coat').material; pen.coat(breed, coat).then(t => { mat.map = t; mat.needsUpdate = true });
    // the ground under a dog that can swim: where the water is deep it floats, back and head out
    const float = .80 * size; this.floor = (x, z) => { const g = ground(x, z), w = water(x, z); return w === null ? g : Math.max(g, w - float) }; this.depth = (x, z) => { const w = water(x, z); return w === null ? 0 : Math.max(0, w - ground(x, z)) }; this.float = float;
    this.m = new DeerMotion(this.group, this.body.bone, this.body.rest, this.floor, random, { size, lie: this.body.shape.lie, tips: this.body.shape.tips || [.372, -.372], muzzle: B.motion.muzzle, nod: -.55, under: .30, eyes: 1.13 }); this.m.agile = 2.6; this.tall = Math.min(1, this.body.rest.hips[1] / .88) * mix(.9, 1, grown);      // a pup sits lower
    // the tongue: a small pink strap riding on the lower jaw
    const g = new THREE.SphereGeometry(1, 10, 6); { const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i); p.setXYZ(i, x * .046, p.getY(i) * .0052 - .020 * Math.max(0, x) ** 2, p.getZ(i) * .0205 * (1 - .12 * x)) } g.computeVertexNormals() } this.tongue = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0xc4606a, roughness: .45 })); this.tongue.visible = false; this.body.bone.jaw.add(this.tongue);
  }
  get x() { return this.m.wx } get z() { return this.m.wz } get yaw() { return this.m.yaw } get down() { return this.m.isDown || this.name === 'sit' || this.name === 'lie' || this.name === 'nap' }
  pose(name) { if (name === this.name) return; this.name = name; const was = this.goal, G = this.goal = { ...NONE, ...POSES[name] }; for (const k of ['LH', 'RH', 'LF', 'RF']) { const x = (k[1] === 'H' ? G.step : G.reach) || 0; if (x) this.m.foot(k, x, .26, k[0] === 'R' ? .10 : 0); else this.m.legs[k].stand = 0 } if (G.hind && !was.hind) this.hold = .34 }
  bark(k = 1) { this.talk = .16; this.loud = k }
  place(x, z, yaw = 0) { this.m.place(x, z, yaw) }
  // where a bird is held
  mouth(out) { const h = this.body.bone.head; h.updateWorldMatrix(true, false); return h.localToWorld(out.set(this.B.motion.muzzle[0] - .03, -.105, 0)) }
  shake() { this.shaking = 1.1 }
  update(dt) {
    const m = this.m, P = m.pose, wait = (this.hold = Math.max(0, (this.hold || 0) - dt)) > 0, G = this.goal, sat = wait ? 0 : G.hind || 0; this.t += dt; this.deep = this.depth(this.x, this.z) > this.float + .02; if (this.deep) this.wet = 1; else if (this.wet && !(this.wet -= Math.min(this.wet, dt * .02))) this.wet = 0;
    // the head moves quickly, the trunk takes its time
    const n = Math.max(1, Math.ceil(dt / .008)), h = dt / n; for (const k in NONE) { let to = wait && k[0] === 'd' ? 0 : G[k] || 0; if (k === 'dropH' || k === 'dropF') to *= this.tall; if (k === 'open') to = Math.max(to, this.talk > 0 ? .95 * this.loud : this.pant * (.34 + .10 * Math.sin(this.t * 19))); const w = k === 'open' ? 26 : k === 'dropH' || k === 'dropF' ? 5.5 : k === 'ground' ? 5 : 7; let v = this.vel[k] || 0; for (let i = 0; i < n; i++) { v += ((to - P[k]) * w * w - 2 * w * v) * h; P[k] += v * h } this.vel[k] = v } this.talk -= dt;
    for (const k in m.legs) { const L = m.legs[k], to = L.front ? 0 : sat; L.fold += clamp(to - L.fold, -dt / .38, dt / .38); if (L.fold < 1e-4) L.fold = 0 }
    const v0 = m.offV; m.update(dt); this.dress(dt, v0);
  }
  // ears, tail and tongue, laid over what the walking system did with them
  dress(dt, v0) {
    const m = this.m, b = this.body.bone, t = this.t, v = m.speed, run = clamp(v / 7, 0, 1), shook = this.shaking > 0 ? Math.sin(Math.min(1, this.shaking / .3) * 1.5708) : 0; if (this.shaking > 0) this.shaking -= dt;
    if (shook) { const s = Math.sin(t * 38); b.head.rotateX(s * .42 * shook); b.spine2.rotation.x += s * .10 * shook; b.hips.rotation.x -= s * .06 * shook }
    // loose ears lag behind the head: a spring pushed by the body's bounce
    const push = -(m.offV - v0) * .5 - m.offV * .55; for (let i = 0; i < 2; i++) { const f = push * 9 + run * 7 * (1 + .5 * Math.sin(t * 15 + i)) + (shook ? 60 * Math.sin(t * 38 + i * 3) : 0) + (this.name === 'eager' || this.name === 'bay' ? 3 : 0); this.earV[i] += (f - this.ear[i] * 90 - this.earV[i] * 11) * dt; this.ear[i] = clamp(this.ear[i] + this.earV[i] * dt, -.18, .75) }
    const long = this.breed === 'hound', nose = b.neck1.rotation.z + b.neck2.rotation.z + b.neck3.rotation.z + b.head.rotation.z, lie = clamp(-nose * .75, -.5, 1.0); b.earL.rotation.set(this.ear[0] * (long ? 1.15 : .9), 0, run * .25 + lie); b.earR.rotation.set(-this.ear[1] * (long ? 1.15 : .9), 0, run * .25 + lie);
    // the tail: carried by mood, wagged from the root
    const sit = this.down, lift = clamp(this.B.carry + (sit ? .10 : 0) + (this.wag - .3) * .35 + (this.name === 'bay' ? .30 : 0) - run * .12 + (this.deep ? -.1 : 0) - (this.name === 'lie' ? .5 : this.name === 'nap' ? 1.1 : 0) * (this.breed === 'lab' ? .25 : 1), -1.1, .6), sw = this.wag * (.16 + .62 * this.wag), f = 5.5 + 6.5 * this.wag, s = Math.sin(this.wp = (this.wp || 0) + dt * f * 1.7), s2 = Math.sin(this.wp - .9), s3 = Math.sin(this.wp - 1.7);
    const bones = [[b.tail1, lift + (sit && this.breed === 'lab' ? .30 : 0), s * sw * .62], [b.tail2, lift * .5, s2 * sw * .55], [b.tail3, lift * .4, s3 * sw * .5]]; for (const [q, up, side] of bones) { q.quaternion.setFromAxisAngle(QY, side).multiply(Q.setFromAxisAngle(QZ, -up)); q.scale.set(1, 1, 1) } if (this.wag > .75 && !m.moving) b.hips.rotation.y += s * .045 * this.wag;
    const T = this.tongue, out = clamp(this.pant * 1.3 - (this.talk > 0 ? 1 : 0), 0, 1) * (this.name === 'carry' || this.name === 'sniff' ? 0 : 1); T.visible = out > .05; if (T.visible) { const q = this.body.rest, J = q.jaw, H = q.head; const mx = this.B.motion.muzzle; T.position.set(H[0] - J[0] + mx[0] * .955 - .030 + out * .034, H[1] - J[1] + mx[1] * .955 - .004 - (this.breed === 'hound' ? .006 : 0), .006); T.rotation.set(0, 0, -.42 - .35 * out + .05 * Math.sin(t * 19)); T.scale.setScalar(.7 + .3 * out) }
  }
  see(level) { this.body.see(level) }
  dispose() { this.body.dispose(); this.tongue.geometry.dispose(); this.tongue.material.dispose() }
}
