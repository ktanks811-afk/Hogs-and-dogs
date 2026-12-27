// Arrows in the air and the ones left standing where they hit.
//   const A = createArrows({ scene, map, cam });  A.take(arrowNode, length)          the bow's own arrow, copied for flying
//   A.fly({ from, to, time, hit })   A.update(dt)   A.stay(hit, dir)                 stay leaves it in whatever it met; a deer that stops one carries it
//   A.model({ film: true })          another copy, for the slow-motion shot
import * as THREE from 'three';
const KEEP = 8, V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), DEEP = { dirt: .26, bark: .13, wood: .11, leaves: .2 };
export function createArrows({ scene, map, cam }) {
  const A = { length: .77, flying: [], stuck: [] }; let mould = null; const D = V(), P = V(), Q = V();
  const copy = film => { const o = mould.clone(true); o.visible = true; o.position.set(0, 0, 0); o.rotation.set(0, 0, 0); o.traverse(m => { if (!m.isMesh) return; m.material = m.material.clone(); m.material.onBeforeCompile = () => { }; m.material.userData = {}; m.renderOrder = film ? 66 : 0; m.frustumCulled = false; m.castShadow = false; m.receiveShadow = !film; if (film) { m.material.transparent = true; m.material.fog = false } }); const g = new THREE.Group(); g.add(o); return g };
  const wipe = g => { g.removeFromParent(); g.traverse(m => m.isMesh && m.material.dispose()) };
  // the arrow's own shape stays with this copy, so putting the bow away does not take the arrows out of the trees
  A.take = (node, length) => { for (const f of A.flying) wipe(f.o); A.flying = []; mould = node.clone(true); mould.traverse(m => { if (m.isMesh) { m.geometry = m.geometry.clone(); const c = m.material = m.material.clone(); for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap']) if (c[k]) c[k] = c[k].clone() } }); A.length = length };
  A.model = ({ film = false } = {}) => copy(film);
  const place = (o, tip, dir) => { o.position.copy(tip).addScaledVector(dir, -A.length - .03); o.lookAt(D.copy(o.position).add(dir)) };
  A.fly = ({ from, to, time, end }) => { if (!mould) return; const o = copy(); scene.add(o); A.flying.push({ o, a: V().copy(from), b: V().copy(to), t: 0, T: Math.max(.02, time), rise: 9.8 * time * time / 8, end }); place(o, P.copy(from), Q.subVectors(to, from).normalize()) };
  A.stay = (h, dir, { bone = null, deep = null } = {}) => {
    if (!mould) return; if (h.what === 'water') return; const o = copy(), d = V(...dir).normalize(), at = V(...h.at), hard = !bone && !(h.what in DEEP);
    if (hard) { const x = h.at[0] + h.n[0] * .4, z = h.at[2] + h.n[2] * .4; d.set(d.x + Math.random() - .5, 0, d.z + Math.random() - .5).normalize(); at.set(x, map.heightAt(x, z) + .02, z).addScaledVector(d, A.length / 2); scene.add(o); place(o, at, d) }      // off rock and iron it falls to the ground
    else { at.addScaledVector(d, deep ?? DEEP[h.what]); scene.add(o); place(o, at, d); if (bone) { bone.updateWorldMatrix(true, false); o.updateWorldMatrix(true, true); bone.attach(o) } else o.userData.hum = 1 }
    A.stuck.push(o); if (A.stuck.length > KEEP) wipe(A.stuck.shift()); return o;
  };
  A.update = dt => {
    for (let i = A.flying.length - 1; i >= 0; i--) { const f = A.flying[i]; f.t += dt; const s = Math.min(1, f.t / f.T); if (s >= 1) { A.flying.splice(i, 1); wipe(f.o); f.end?.(); continue } P.lerpVectors(f.a, f.b, s); P.y += 4 * f.rise * s * (1 - s); Q.subVectors(f.b, f.a); Q.y += 4 * f.rise * (1 - 2 * s); place(f.o, P, Q.normalize()); f.o.children[0].rotation.z += dt * 60 }
    for (const o of A.stuck) { if (o.userData.hum > 0) { o.userData.hum = Math.max(0, o.userData.hum - dt * 2.2); o.children[0].rotation.x = Math.sin(o.userData.hum * 90) * .012 * o.userData.hum ** 2 } if (o.parent === scene) o.visible = o.position.distanceTo(cam.position) < 70 }      // the shaft shivers where it stands
  };
  return A;
}
