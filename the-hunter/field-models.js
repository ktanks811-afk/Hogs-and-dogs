// Things a hunter carries into the woods, built from plain shapes: a climbing stand, a pop-up blind, a trail camera, a scent wick.
//   shapes.climber(r)  shapes.blind()  shapes.camera(r)  shapes.wick()      -> BufferGeometry with position, normal and color. r is the trunk's radius
//   studio(id)         the same thing for the store's turning picture, as a THREE.Group
// Metres. The stand's floor is y = 0 and +z points away from the tree; the camera looks along +z from the front of the trunk.
import * as THREE from 'three';
import { noise } from './woods-map.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
export function join(L) {
  const P = [], N = [], C = []; for (const [g0, c] of L) { const g = g0.index ? g0.toNonIndexed() : g0, p = g.attributes.position; P.push(...p.array); N.push(...g.attributes.normal.array); if (g.attributes.color) C.push(...g.attributes.color.array); else for (let i = 0; i < p.count; i++) C.push(...c); g0.dispose(); g.dispose() }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.computeBoundingSphere(); return g;
}
const box = (L, c, w, h, d, x, y, z, turn = [0, 0, 0]) => { const g = new THREE.BoxGeometry(w, h, d); g.rotateX(turn[0]); g.rotateY(turn[1]); g.rotateZ(turn[2]); g.translate(x, y, z); L.push([g, c]) };
const rod = (L, c, a, b, r, n = 7) => { const d = b.clone().sub(a), g = new THREE.CylinderGeometry(r, r, d.length(), n); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.normalize())); g.translate(...a.clone().add(b).multiplyScalar(.5).toArray()); L.push([g, c]) };
const band = (L, c, r, tube, y, z = 0) => { const g = new THREE.TorusGeometry(r, tube, 6, 28).rotateX(Math.PI / 2); g.translate(0, y, z); L.push([g, c]) };
const GREEN = [.058, .066, .045], STEEL = [.10, .105, .095], BLACK = [.018, .018, .017], PAD = [.075, .085, .05], STRAP = [.05, .052, .036];

export const shapes = {
  // two frames that grip the trunk with a toothed cable: one to stand on, one to sit in
  climber(r = .2) {
    const L = [], z0 = r + .02, z1 = r + .86, w = .27; for (const s of [-1, 1]) { rod(L, GREEN, V(s * w, 0, z0 - .22), V(s * w, 0, z1), .016); rod(L, GREEN, V(s * w, .0, z1 - .1), V(s * w * .8, .26, z0), .011) } for (const z of [z0, z1]) rod(L, GREEN, V(-w, 0, z), V(w, 0, z), .016); for (let k = 1; k < 10; k++) box(L, STEEL, w * 2, .006, .034, 0, -.004, z0 + (z1 - z0) * k / 10); band(L, BLACK, r + .012, .009, .0); box(L, STEEL, .30, .05, .012, 0, .0, z0 - .008);
    const y = .50, s1 = r + .62; for (const s of [-1, 1]) { rod(L, GREEN, V(s * w, y + .22, z0 - .22), V(s * w, y + .22, s1), .016); rod(L, GREEN, V(s * w, y, z0 + .02), V(s * w, y + .22, s1 - .04), .011); box(L, PAD, .06, .035, .36, s * w, y + .25, r + .36) } rod(L, GREEN, V(-w, y + .22, s1), V(w, y + .22, s1), .016); rod(L, GREEN, V(-w, y, z0 + .02), V(w, y, z0 + .02), .013); band(L, BLACK, r + .012, .009, y + .22); box(L, PAD, .44, .055, .30, 0, y - .01, r + .19); box(L, PAD, .42, .34, .04, 0, y + .30, r + .03);      // the seat, a back rest, padded arms
    for (const s of [-1, 1]) rod(L, STRAP, V(s * .12, y + .2, r + .02), V(s * .16, .01, r + .1), .004, 4); return join(L);
  },
  // hub blind: four walls and a roof pushed out by their hubs, a window in every wall
  blind() {
    const P = [], N = [], C = [], half = .86, H = 1.86, tone = (x, y, z, k) => { const a = noise(x * 3.1 + z * 2.3, y * 2.2 + z, 71), b = noise(x * 6.3 - z * 3, y * 7.1, 72), c = noise(x * 1.7 + 9, y * 1.3 + z * 1.9, 73), t = a + b * .5; const q = t > .42 ? [.29, .235, .150] : t > .02 ? [.135, .142, .074] : t > -.36 ? [.180, .132, .078] : [.050, .050, .035]; return q.map(v => v * (.92 + .22 * c) * k) };
    const xs = [], ys = [], W0 = -.60, W1 = .60, Y0 = .98, Y1 = 1.56; for (let i = 0; i <= 5; i++) xs.push(-half + (W0 + half) * i / 5); for (let i = 1; i <= 16; i++) xs.push(W0 + (W1 - W0) * i / 16); for (let i = 1; i <= 5; i++) xs.push(W1 + (half - W1) * i / 5); for (let i = 0; i <= 12; i++) ys.push(Y0 * i / 12); for (let i = 1; i <= 6; i++) ys.push(Y0 + (Y1 - Y0) * i / 6); for (let i = 1; i <= 6; i++) ys.push(Y1 + (H - Y1) * i / 6);
    const quad = (f, u0, u1, v0, v1) => { const a = f(u0, v0), b = f(u1, v0), c = f(u1, v1), d = f(u0, v1), n = b.clone().sub(a).cross(d.clone().sub(a)).normalize(); for (const p of [a, b, c, a, c, d]) { P.push(p.x, p.y, p.z); N.push(n.x, n.y, n.z); C.push(...tone(p.x, p.y, p.z, 1)) } };
    for (let s = 0; s < 4; s++) { const c = Math.cos(s * Math.PI / 2), n = Math.sin(s * Math.PI / 2), f = (u, v) => { const k = Math.max(0, 1 - Math.max(Math.abs(u) / half, Math.abs(v / H * 2 - 1))), z = half - .10 * (v / H) + .15 * k; return V(u * (1 - .10 * v / H) * c + z * n, v, z * c - u * (1 - .10 * v / H) * n) }; for (let i = 0; i < xs.length - 1; i++) for (let j = 0; j < ys.length - 1; j++) { const x = (xs[i] + xs[i + 1]) / 2, y = (ys[j] + ys[j + 1]) / 2; if (x > W0 && x < W1 && y > Y0 && y < Y1) continue; quad(f, xs[i], xs[i + 1], ys[j], ys[j + 1]) } }
    const top = (u, v) => { const k = 1 - Math.max(Math.abs(u), Math.abs(v)); return V(u * half * .885, H + .17 * k, -v * half * .885) }; for (let i = 0; i < 14; i++) for (let j = 0; j < 14; j++) quad(top, i / 7 - 1, (i + 1) / 7 - 1, j / 7 - 1, (j + 1) / 7 - 1);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); const L = [[g, null]];
    for (const a of [-1, 1]) for (const b of [-1, 1]) rod(L, BLACK, V(a * half, 0, b * half), V(a * half * .895, H, b * half * .895), .007, 5); for (let s = 0; s < 4; s++) { const c = Math.cos(s * Math.PI / 2), n = Math.sin(s * Math.PI / 2), at = (u, v, z) => V(u * c + z * n, v, z * c - u * n), z = half + .075; for (const q of [[[-half * .95, .93], [half * .95, .93]]]) rod(L, BLACK, at(q[0][0], q[0][1], half - .05), at(0, .93, z + .005), .005, 4), rod(L, BLACK, at(0, .93, z + .005), at(q[1][0], q[1][1], half - .05), .005, 4) }
    return join(L);
  },
  camera(r = .15) {
    const L = [], z = r + .045; box(L, [.075, .072, .045], .115, .150, .075, 0, 0, z); box(L, [.055, .055, .036], .125, .012, .085, 0, .079, z); box(L, [.095, .080, .050], .098, .058, .006, 0, .036, z + .039); box(L, BLACK, .098, .056, .005, 0, -.036, z + .038);
    for (let i = 0; i < 6; i++) for (let j = 0; j < 4; j++) box(L, [.055, .010, .012], .009, .008, .003, (i - 2.5) * .0148, .036 + (j - 1.5) * .0125, z + .043); const g = new THREE.CylinderGeometry(.0165, .0185, .014, 20).rotateX(Math.PI / 2); g.translate(0, -.026, z + .044); L.push([g, [.03, .03, .03]]); const e = new THREE.SphereGeometry(.0125, 14, 8, 0, 6.3, 0, 1.5).rotateX(Math.PI / 2); e.translate(0, -.026, z + .046); L.push([e, [.10, .12, .16]]); const s = new THREE.SphereGeometry(.014, 12, 8, 0, 6.3, 0, 1.57).rotateX(Math.PI / 2); s.translate(0, -.056, z + .036); L.push([s, [.32, .32, .30]]);      // the lamps, the lens and the motion sensor
    for (const y of [-.03, .03]) { const b = new THREE.CylinderGeometry(r + .006, r + .006, .024, 24, 1, true); b.translate(0, y, 0); L.push([b, STRAP]) } return join(L);
  },
  wick() {
    const L = []; rod(L, [.16, .115, .07], V(0, -.05, 0), V(.02, .55, .01), .007, 6); rod(L, [.16, .115, .07], V(.018, .5, .01), V(.10, .56, .02), .005, 5); const w = new THREE.CapsuleGeometry(.017, .075, 4, 10); w.translate(.10, .49, .02); L.push([w, [.62, .56, .46]]); rod(L, [.5, .46, .38], V(.10, .56, .02), V(.10, .54, .02), .002, 4); return join(L);
  },
};
function bottle(label, tint, sub) {
  const G = new THREE.Group(), glass = new THREE.LatheGeometry([[0, 0], [.022, 0], [.0245, .003], [.0245, .070], [.021, .080], [.010, .088], [.010, .096], [0, .096]].map(p => new THREE.Vector2(...p)), 40), c = document.createElement('canvas'); c.width = 1024; c.height = 420; const x = c.getContext('2d'); x.fillStyle = '#e9ddbb'; x.fillRect(0, 0, 1024, 420); x.fillStyle = tint; x.fillRect(0, 0, 1024, 70); x.fillRect(0, 360, 1024, 60); x.textAlign = 'center';
  for (const u of [256, 768]) { x.fillStyle = tint; x.font = '700 92px "Zilla Slab",Rockwell,serif'; x.fillText(label[0], u, 180); x.fillText(label[1], u, 268); x.font = '600 36px "Zilla Slab",Rockwell,serif'; x.fillText(sub, u, 330) }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; const std = (color, roughness, o = {}) => new THREE.MeshStandardMaterial({ color, roughness, ...o }), L = new THREE.Mesh(new THREE.CylinderGeometry(.0249, .0249, .050, 48, 1, true), std(0xffffff, .55, { map: t })), lid = new THREE.Mesh(new THREE.CylinderGeometry(.0125, .0125, .022, 28), std(0x1c1c1a, .5)); L.position.y = .036; L.rotation.y = .62; lid.position.y = .106; G.add(new THREE.Mesh(glass, std(0x7a4a1c, .18)), L, lid); return G;
}
export const FIELD = ['climber', 'blind', 'cam', 'doescent'];
export function studio(id) {
  if (id === 'doescent') return bottle(['DOE', 'IN HEAT'], '#8a2f1c', 'Made in a lab, no deer needed'); const G = new THREE.Group(), g = id === 'climber' ? shapes.climber(.16) : id === 'blind' ? shapes.blind() : shapes.camera(.10); G.add(new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: id === 'blind' ? .9 : .5, metalness: id === 'climber' ? .3 : 0, side: THREE.DoubleSide }))); if (id === 'blind') { const p = g.attributes.color; for (let i = 0; i < p.array.length; i++) p.array[i] *= 1.1 } return G;
}
