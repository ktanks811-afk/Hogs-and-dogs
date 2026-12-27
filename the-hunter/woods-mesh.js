// Small meshes: quantized vertices, and compressed files unpacked on load.
//   pack(geometry, uvMax)      40-byte float vertices become 20 bytes: 16-bit positions, 8-bit normals and shade, 16-bit texture coordinates.
//                              The real size is geometry.userData.S (multiply positions by it). uvMax is what a texture coordinate of 1 now means.
//   openMeshes(url)            reads a .glb made by src/pack.mjs (meshopt compression, KHR_mesh_quantization) into { name: geometry }
import * as THREE from 'three';
import { GLTFLoader } from './lib/GLTFLoader.js';
import { MeshoptDecoder } from './lib/meshopt_decoder.module.js';

export const BARK_UV = 32;                    // bark repeats up to this many times along a trunk
const near = (v, m) => Math.max(-m, Math.min(m, Math.round(v * m)));
export function pack(g, uvMax = 1, S = 0) {
  const p = g.attributes.position.array, n = g.attributes.normal.array, t = g.attributes.uv?.array, sh = g.attributes.shade?.array, fl = g.attributes.flex?.array, N = p.length / 3; if (!S) for (let i = 0; i < p.length; i++) S = Math.max(S, Math.abs(p[i]));
  const P = new Int16Array(N * 4), Q = new Int8Array(N * 4), T = new Uint16Array(N * 2), F = new Uint8Array(N * 4);
  for (let i = 0; i < N; i++) { for (let k = 0; k < 3; k++) { P[i * 4 + k] = near(p[i * 3 + k] / S, 32767); Q[i * 4 + k] = near(n[i * 3 + k], 127) } if (t) for (let k = 0; k < 2; k++) T[i * 2 + k] = Math.max(0, Math.min(65535, Math.round(t[i * 2 + k] / uvMax * 65535))); F[i * 4] = Math.min(255, Math.round((sh ? sh[i] : 1) * 127.5)); F[i * 4 + 1] = Math.min(255, Math.round((fl ? fl[i] : 0) * 255)) }
  const o = new THREE.BufferGeometry(), A = (k, a, s) => o.setAttribute(k, new THREE.BufferAttribute(a, s, true)); A('position', P, 4); A('normal', Q, 4); if (t) A('uv', T, 2); A('sf', F, 4);
  o.setIndex(g.index ? new THREE.BufferAttribute(N < 65536 ? new Uint16Array(g.index.array) : new Uint32Array(g.index.array), 1) : [...Array(N).keys()]); o.userData = { ...g.userData, S }; return o;
}
export const glbLoader = () => new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
// a model from .glb, or from .json that holds the same file as base64 (the artifact page keeps .glb from visitors on a public link)
export async function openModel(url) {
  await MeshoptDecoder.ready; const r = await fetch(url); if (!r.ok) throw new Error(url + ' ' + r.status); if (!url.endsWith('.json')) return glbLoader().parseAsync(await r.arrayBuffer(), '');
  const s = atob((await r.json()).glb), b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return glbLoader().parseAsync(b.buffer, '');
}
export async function openMeshes(url) {
  const f = await openModel(url), out = {};
  f.scene.traverse(o => { if (!o.isMesh) return; const g = o.geometry, u = { ...o.userData, ...g.userData }; if (g.attributes._sf) { g.setAttribute('sf', g.attributes._sf); g.deleteAttribute('_sf') } g.userData = u; out[u.id] = g; o.material.dispose() });
  return out;
}
