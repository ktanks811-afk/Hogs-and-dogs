// The light and the laser that hang under a pistol.
//   const lights = createPistolLights({ scene, woods, gun, cam })     lights.update(dt, shown) each frame, after the gun has moved
//   lights.point()   where the laser's dot is, or null. Shots fired without aiming go there
// The light is not a three.js lamp: that would make every material on every phone work harder, lit or not. It is three numbers (TORCH) that the
// woods' and the deer's own shaders read, and skip while it is off. It shines at first light and in heavy weather; in the sun only the lens glows.
import * as THREE from 'three';
export const TORCH = { uTorch: { value: new THREE.Color(0, 0, 0) }, uTorchP: { value: new THREE.Vector3() }, uTorchD: { value: new THREE.Vector3(0, 0, -1) } };
// a bright middle, a soft edge, weaker with distance. p, n: the spot and which way it faces. o, d: the lamp and where it points, in the same space
export const TORCH_GLSL = /* glsl */`
uniform vec3 uTorch, uTorchP, uTorchD;
vec3 torch(vec3 p, vec3 n, vec3 o, vec3 d) { vec3 v = p - o; float l = length(v); v /= max(l, .01); float c = dot(v, d); return uTorch * (.20 * smoothstep(.86, .95, c) + .80 * smoothstep(.962, .992, c)) * (.25 + .75 * max(-dot(n, v), 0.)) / (1.9 + l * l * .0115); }
`;
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const glowPic = () => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, '#fff'); g.addColorStop(.16, '#fff'); g.addColorStop(.32, 'rgba(255,255,255,.34)'); g.addColorStop(.6, 'rgba(255,255,255,.08)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c) };

export function createPistolLights({ scene, woods, gun, cam }) {
  const map = glowPic(), glow = (color, order) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, color, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false })); s.visible = false; s.renderOrder = order; s.frustumCulled = false; scene.add(s); return s };
  const dot = glow(0x2dff4a, 38), lens = glow(0xffffff, 39), O = V(0, 0, 0), D = V(0, 0, 0), at = V(0, 0, 0), q = new THREE.Quaternion(); dot.material.depthTest = false;      // grass would hide it
  const beam = new THREE.Line(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3)), new THREE.LineBasicMaterial({ color: 0x1fe03c, blending: THREE.AdditiveBlending, transparent: true, opacity: .2, depthWrite: false, fog: false })); beam.geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array([1, 1, 1, .12, .12, .12]), 3)); beam.material.vertexColors = true; beam.visible = false; beam.frustumCulled = false; beam.renderOrder = 37; scene.add(beam);
  let hit = null, turn = 0, shown = false, far = 0; const rail = () => gun.kit?.on.rail, U = woods.uniforms;
  // the line of the lens in the woods
  const aimLine = r => { r.updateWorldMatrix(true, false); O.set(0, ...r.userData.lens); r.localToWorld(O); D.set(0, 0, 1).applyQuaternion(r.getWorldQuaternion(q)) };
  const find = r => { aimLine(r); hit = gun.cast(O, D, 160); far = hit ? hit.t : 160 };
  return {
    point() { const r = rail(); if (!shown || r?.userData.kind !== 'laser') return null; find(r); return at.copy(O).addScaledVector(D, far) },
    update(dt, on) {
      const r = rail(), kind = on && r?.userData.kind; shown = !!kind; const T = TORCH.uTorch.value; T.setRGB(0, 0, 0); dot.visible = beam.visible = lens.visible = false; if (!kind) return;
      aimLine(r);  lens.position.copy(O).addScaledVector(D, .003); const dark = Math.max(U.uDark.value > .5 ? 1 : 0, U.uGloom.value * .5), see = Math.min(1, Math.max(0, .75 - D.dot(cam.getWorldDirection(at))));      // the lens only shows from the front
      if (kind === 'light') { lens.material.color.setRGB(1, .96, .84).multiplyScalar(see); lens.visible = see > .02; lens.scale.setScalar(.05 + .05 * dark); if (dark > .05) { T.setRGB(1, .96, .87).multiplyScalar(2.3 * dark); TORCH.uTorchP.value.copy(O); TORCH.uTorchD.value.copy(D) } return }
      if (!(turn++ & 1) || !hit) find(r); lens.material.color.setRGB(.10, 1, .20).multiplyScalar(see); lens.visible = see > .02; lens.scale.setScalar(.016); at.copy(O).addScaledVector(D, far);
      if (hit) { const d = at.distanceTo(cam.position), k = (.86 + .14 * Math.random()) * (dark > .5 ? .8 : 1.6) / (1 + d / 90); dot.visible = true; dot.position.copy(at).addScaledVector(D, -.03); dot.scale.setScalar(.030 + d * .0125); dot.material.color.setRGB(.10 * k, 1.5 * k, .22 * k) }
      if (dark > .3) { const p = beam.geometry.attributes.position; p.setXYZ(0, O.x, O.y, O.z); p.setXYZ(1, at.x, at.y, at.z); p.needsUpdate = true; beam.visible = true; beam.material.opacity = .07 * dark }
    } };
}
