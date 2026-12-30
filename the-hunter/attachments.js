// Fits attachments to a rifle and tells the rifle how they change it.
//   const kit = new Attachments(rifle);  kit.add(gltf.scene);  kit.remove('optic');  kit.sling = true;  kit.update(dt, bodies);
// Slots: optic, muzzle, bipod, cuff; on a pistol dot, tip, rail, mag, each riding on the part it is fixed to (slide, barrel, frame, magazine). After add or remove, read the rifle's numbers again with rifleParts(rifle).gun.
import * as T from 'three';
const V = (x, y, z) => new T.Vector3(x, y, z);
export const SLOTS = ['optic', 'muzzle', 'bipod', 'cuff', 'dot', 'tip', 'rail', 'mag'];
// which model file each slot needs for this fit, or false
export const kitFiles = (fit, gun) => ({ optic: /^optic/.test(fit.optic || '') && fit.optic, muzzle: !!fit.muzzle && fit.muzzle !== 'bare' && fit.muzzle, bipod: !!fit.bipod && 'bipod', cuff: !!fit.cuff && 'cuff-' + gun,
  dot: !!fit['p-dot'] && 'p-dot', tip: /^p-/.test(fit.tip || '') && fit.tip, rail: /^p-/.test(fit.rail || '') && fit.rail, mag: !!fit['p-mag'] && 'p-mag' });
export class Attachments {
  constructor(rifle) { this.rifle = rifle; this.base = { ...rifle.userData }; this.on = {}; this.irons = false; this.open = 0; this.deploy = false; this.strap = null; if (rifle.userData.sight === 'dot') rifle.getObjectByName('lens')?.traverse((m) => { if (m.isMesh) m.material = new T.MeshStandardMaterial({ color: 0xff9a80, transparent: true, opacity: .10, metalness: .9, roughness: .04, depthWrite: false }); }); }
  add(scene) {
    const o = scene.userData.slot ? scene : scene.getObjectByName('rifle'), d = o.userData, g = this.base; this.remove(d.slot); this.on[d.slot] = o;
    if (d.slot === 'optic') { o.position.set(0, g.rail[0], g.rail[1]); this.irons = false; }
    if (d.slot === 'muzzle') o.position.set(0, g.bore, g.muzzle);
    const ride = { dot: ['Slide', .0632, 0], tip: ['barrel', g.bore, g.muzzle - (d.quiet ? 0 : .0009)], rail: ['Frame', .0112, g.muzzle - .041], mag: ['Magazine', 0, 0] }[d.slot], on = ride && this.rifle.getObjectByName(ride[0]); if (ride && !on) return null;
    if (on) o.position.set(0, ride[1], ride[2]).sub(on.userData.home || on.position); // measured from the gun, hung on the part
    if (d.slot === 'bipod') o.position.set(0, g.studs[0][0] - .001, g.studs[0][1]);
    o.traverse((m) => { if (!m.isMesh) return; m.castShadow = m.receiveShadow = true; m.frustumCulled = false; for (let p = m; p && p !== o; p = p.parent) if (p.name === 'lens') { m.castShadow = false; m.material = new T.MeshStandardMaterial({ color: 0xff9a80, transparent: true, opacity: .10, metalness: .9, roughness: .04, depthWrite: false }); break; } });
    (on || this.rifle).add(o); this.#apply(); return o;
  }
  remove(slot) { const o = this.on[slot]; if (!o) return; o.removeFromParent(); o.traverse((m) => { if (m.isMesh) { m.geometry.dispose(); for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap']) m.material[k]?.dispose(); m.material.dispose(); } }); delete this.on[slot]; this.#apply(); }
  useIrons(v) { this.irons = v && !!this.base.irons; if (this.irons) this.remove('optic'); this.#apply(); }
  #apply() {
    const g = this.base, { optic, muzzle } = this.on, u = this.rifle.userData, show = (n, v) => { const o = this.rifle.getObjectByName(n); if (o) o.visible = v; };
    if (g.type && g.type !== 'rifle') { // shotguns, pistols and bows keep their own sights, unless a pistol is given a red dot
      const { dot, tip, rail, mag } = this.on; Object.assign(u, g, { cap: g.cap, level: !!rail, heft: undefined });
      if (dot) { u.sight = 'dot'; u.scope = .0632 + dot.userData.axis; } if (tip) { u.kick = g.kick * tip.userData.kick; u.muzzle = g.muzzle + tip.userData.length; } if (mag && g.cap) u.cap = g.cap + mag.userData.extra; return;
    }
    Object.assign(u, g, { fpEye: undefined, muzzle: g.muzzle, sight: 'scope' }); show('scope', !optic && !this.irons); show('rail', !this.irons);
    if (optic) { const d = optic.userData; u.scope = g.rail[0] + d.axis; u.mag = d.mag; if (d.eyepiece !== undefined) u.eyepiece = g.rail[1] + d.eyepiece; if (d.mag === 1) { u.sight = 'dot'; u.fpEye = g.rail[1] - .068; } else u.sight = 'long'; }
    if (this.irons) { u.scope = g.irons; u.mag = 1; u.sight = 'irons'; }
    if (muzzle) { u.kick = g.kick * muzzle.userData.kick; u.muzzle = g.muzzle + muzzle.userData.length; }
    if (this.on.bipod) u.kick = (u.kick ?? g.kick) * .8;      // the weight out front holds the muzzle down
  }
  set sling(v) { if (v && !this.strap) this.strap = new Strap(this.rifle, this.base.studs); else if (!v && this.strap) { this.strap.dispose(); this.strap = null; } }
  get sling() { return !!this.strap; }
  // bodies: capsules the strap may not pass through, [from, to, radius] in world space
  update(dt, bodies = []) {
    const b = this.on.bipod; this.open += ((this.deploy ? 1 : 0) - this.open) * (1 - Math.exp(-9 * dt));
    if (b) { const d = b.userData, e = this.open; for (const [n, s] of [['legL', 1], ['legR', -1]]) { const l = b.getObjectByName(n); l.rotation.order = 'ZXY'; l.rotation.set(d.fold * (1 - e), 0, s * d.splay * e); } }
    this.strap?.update(dt, bodies, !!b);
  }
}
// A leather strap that hangs and swings: a chain of points held at the two studs.
const N = 26, W = .029, TH = .0032;
let leather;
class Strap {
  constructor(rifle, studs) {
    this.rifle = rifle; this.studs = studs; this.p = Array.from({ length: N }, () => V(0, 0, 0)); this.o = this.p.map((p) => p.clone()); this.fresh = true;
    leather ||= new T.TextureLoader().load('guns/sling.jpg', (t) => { t.colorSpace = T.SRGBColorSpace; t.wrapT = T.RepeatWrapping; t.anisotropy = 8; });
    const g = this.geo = new T.BufferGeometry(), uv = new Float32Array(N * 8 * 2), ix = [];
    for (let i = 0; i < N; i++) for (let k = 0; k < 8; k++) { uv[(i * 8 + k) * 2] = [0, 1, 1, 1, 1, 0, 0, 0][k]; uv[(i * 8 + k) * 2 + 1] = i / (N - 1) * 7; }
    for (let i = 0; i < N - 1; i++) for (const k of [0, 2, 4, 6]) { const a = i * 8 + k, b = a + 1, c = a + 8, d = b + 8; ix.push(a, b, c, b, d, c); }
    for (const n of ['position', 'normal']) g.setAttribute(n, new T.BufferAttribute(new Float32Array(N * 24), 3).setUsage(T.DynamicDrawUsage)); g.setAttribute('uv', new T.BufferAttribute(uv, 2)); g.setIndex(ix);
    this.mesh = new T.Mesh(g, new T.MeshStandardMaterial({ map: leather, roughness: .62, side: T.DoubleSide })); this.mesh.frustumCulled = false; this.mesh.castShadow = this.mesh.receiveShadow = true; rifle.add(this.mesh);
    const steel = new T.MeshStandardMaterial({ color: 0x55565a, metalness: 1, roughness: .32 }), ring = new T.TorusGeometry(.0128, .0014, 10, 28).scale(1.12, .92, 1); this.rings = studs.map(() => { const m = new T.Mesh(ring, steel); m.castShadow = true; rifle.add(m); return m; });
  }
  dispose() { this.mesh.removeFromParent(); this.geo.dispose(); this.mesh.material.dispose(); this.rings.forEach((r) => r.removeFromParent()); this.rings[0].geometry.dispose(); this.rings[0].material.dispose(); }
  update(dt, bodies, bipod) {
    const R = this.rifle; R.updateWorldMatrix(true, false); const M = R.matrixWorld, inv = M.clone().invert(), { p, o } = this, s = Math.min(dt, .033);
    const ends = this.studs.map(([y, z], i) => V(0, y - .0190 - (bipod && !i ? .022 : 0), z - (bipod && !i ? .018 : 0))); this.rings.forEach((r, i) => r.position.set(0, ends[i].y + .0010, ends[i].z));
    const A = ends[0].clone().add(V(0, -.0105, 0)), B = ends[1].clone().add(V(0, -.0105, 0)), L = A.distanceTo(B) * 1.13 / (N - 1), a = A.clone().applyMatrix4(M), b = B.clone().applyMatrix4(M);
    if (this.fresh || a.distanceTo(p[0]) > .6) { p.forEach((q, i) => { const u = i / (N - 1); q.lerpVectors(a, b, u); q.y -= Math.sin(Math.PI * u) * .16; o[i].copy(q); }); this.fresh = false; for (let i = 0; i < 40; i++) this.#solve(.016, a, b, L, bodies); }
    // carry most of the rifle's own movement along, so quick turns do not whip the strap
    const da = a.clone().sub(p[0]), db = b.clone().sub(p[N - 1]); p.forEach((q, i) => { const d = da.clone().lerp(db, i / (N - 1)).multiplyScalar(.8); q.add(d); o[i].add(d); });
    if (s > 0) this.#solve(s, a, b, L, bodies);
    const X = V(1, 0, 0).transformDirection(M), P = this.geo.attributes.position, Q = this.geo.attributes.normal, t = V(0, 0, 0), w = V(0, 0, 0), n = V(0, 0, 0), c = V(0, 0, 0), nm = new T.Matrix3().setFromMatrix4(inv);
    for (let i = 0; i < N; i++) {
      t.subVectors(p[Math.min(N - 1, i + 1)], p[Math.max(0, i - 1)]).normalize(); w.copy(X).addScaledVector(t, -X.dot(t)).normalize(); n.crossVectors(t, w); const e = Math.min(i, N - 1 - i), h = W / 2 * (e < 3 ? .72 + .28 * e / 3 : 1);
      [[-1, 1], [1, 1], [1, 1], [1, -1], [1, -1], [-1, -1], [-1, -1], [-1, 1]].forEach(([u, v], k) => { c.copy(p[i]).addScaledVector(w, u * h).addScaledVector(n, v * TH / 2).applyMatrix4(inv); P.setXYZ(i * 8 + k, c.x, c.y, c.z); const f = k >> 1; c.copy(f & 1 ? w : n).multiplyScalar(f === 1 || f === 0 ? 1 : -1).applyMatrix3(nm).normalize(); Q.setXYZ(i * 8 + k, c.x, c.y, c.z); });
    }
    P.needsUpdate = Q.needsUpdate = true;
  }
  #solve(s, a, b, L, bodies) {
    const { p, o } = this, d = V(0, 0, 0), ab = V(0, 0, 0), k = Math.exp(-2.6 * s);
    for (let i = 1; i < N - 1; i++) { d.subVectors(p[i], o[i]).multiplyScalar(k); o[i].copy(p[i]); p[i].add(d); p[i].y -= 9.8 * s * s; }
    for (let r = 0; r < 14; r++) {
      p[0].copy(a); p[N - 1].copy(b);
      for (let i = 0; i < N - 1; i++) { d.subVectors(p[i + 1], p[i]); const l = d.length() || 1e-6, f = (l - L) / l, wa = i ? .5 : 0, wb = i < N - 2 ? .5 : 0, q = wa + wb || 1; p[i].addScaledVector(d, f * wa / q); p[i + 1].addScaledVector(d, -f * wb / q); }
      for (let i = 1; i < N - 2; i++) { d.addVectors(p[i - 1], p[i + 1]).multiplyScalar(.5).sub(p[i]); p[i].addScaledVector(d, .06); } // leather resists sharp bends
      if (r % 3 === 2) for (const [f, t, rad] of bodies) { ab.subVectors(t, f); const ll = ab.lengthSq() || 1; for (let i = 1; i < N - 1; i++) { d.subVectors(p[i], f); const u = Math.max(0, Math.min(1, d.dot(ab) / ll)); d.addScaledVector(ab, -u); const l = d.length() || 1e-6; if (l < rad) { p[i].addScaledVector(d, (rad - l) / l); o[i].lerp(p[i], .5); } } }
    }
    p[0].copy(a); p[N - 1].copy(b);
  }
}
