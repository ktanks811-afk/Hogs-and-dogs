// Deer for the map: loads each model once, then hands out bodies that share it. Three levels: near mesh, far mesh, nothing.
//   const pen = new DeerPen('./deer/', '.glb'); await pen.load(['doe-adult', ...]); const d = pen.make('doe-adult', { belly: .8, red: 1 })
//   scene.add(d.group); d.motion (DeerMotion) moves it; d.see(distance) picks the level.
import * as THREE from 'three';
import { GLTFLoader } from './lib/GLTFLoader.js';
import { pregnant, proportions, fawnScales, slimNeck, antlers, coat } from './deer-shape.js';

import { MeshoptDecoder } from './lib/meshopt_decoder.module.js';

export class DeerPen {
  constructor(base = './deer/', type = '.glb') { this.base = base; this.type = type; this.models = {}; this.shapes = new Map(); this.info = null }
  async load(ids, onProgress = () => {}) {
    this.info ||= Object.fromEntries((await (await fetch(this.base + 'herd.json')).json()).deer.map(d => [d.id, d])); let n = 0;
    await Promise.all(ids.filter(i => !this.models[i]).map(async id => { this.models[id] = this.read(await this.open(this.base + id + this.type), id); onProgress(++n / ids.length) }));
  }
  // '.json' holds the same GLB as base64, for places that do not hand out .glb files. Coat pictures load as plain images, which strict pages allow.
  async open(url) {
    const r = await fetch(url); if (!r.ok) throw new Error(url + ' ' + r.status); let data;
    if (url.endsWith('.json')) { const s = atob((await r.json()).glb); data = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) data[i] = s.charCodeAt(i); data = data.buffer } else data = await r.arrayBuffer();
    await MeshoptDecoder.ready; return new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).register(p => { p.textureLoader = new THREE.TextureLoader(p.options.manager); return { name: 'plain-images' } }).parseAsync(data, '');
  }
  read(g, id) {
    const near = {}, far = {}; let skin; g.scene.updateMatrixWorld(true); g.scene.traverse(o => { if (!o.isSkinnedMesh) return; skin ||= o.skeleton; const up = o.parent?.name === 'Far' || o.name.startsWith('Far') ? far : near; up[o.material.name] = o });
    const all = skin.bones, inv = skin.boneInverses, bones = all.map((b, i) => { const p = new THREE.Vector3().setFromMatrixPosition(inv[i].clone().invert()); return [b.name, all.indexOf(b.parent), p.toArray()] });
    return { id, near, far, bones, info: this.info[id] };
  }
  // the same shape is built once however many deer wear it
  shape(id, o) {
    const m = this.models[id], key = [id, o.belly || 0, o.fawn ?? 'x', o.slim || 0, o.grow ?? 1, o.velvet || 0].join(); if (this.shapes.has(key)) return this.shapes.get(key);
    let names = m.bones.map(b => b[0]), bones = m.bones, tips, near = {}, far = {}; const lists = [[near, m.near], [far, m.far]]; for (const [to, from] of lists) for (const k in from) to[k] = from[k].geometry;
    const each = f => { for (const [to] of lists) for (const k in to) to[k] = f(to[k], k) };
    // near and far share one vertex list, so do the work once
    const once = f => { const seen = new Map(); each((g, k) => { const p = g.attributes.position, was = seen.get(p); if (was) { const c = new THREE.BufferGeometry(); for (const a in was.attributes) c.setAttribute(a, was.attributes[a]); c.index = g.index; return c } const r = f(g, k); r.index = g.index; if (r !== g) seen.set(p, r); return r }) };
    if (o.fawn !== undefined || o.slim) { const st = o.fawn !== undefined ? fawnScales(o.fawn) : slimNeck(o.slim); let r; once(g => { r = proportions([g], bones, st); return r.geometries[0] }); bones = r.bones; tips = o.fawn !== undefined ? r.tips : undefined }
    if (o.belly) once((g, k) => k === 'Coat' ? pregnant(g, names, o.belly) : g);
    if (near.Antler) { if ((o.grow ?? 1) < .04) { delete near.Antler; delete far.Antler } else if ((o.grow ?? 1) !== 1 || o.velvet) once((g, k) => k === 'Antler' ? antlers(g, o.grow ?? 1, o.velvet || 0) : g) }
    let low = 1; { const p = near.Coat.attributes.position, J = near.Coat.attributes.skinIndex, t = new Set(['hips', 'spine', 'spine2', 'chest'].map(n => names.indexOf(n))); for (let i = 0; i < p.count; i++) if (t.has(J.getX(i)) && p.getX(i) > 0 && p.getX(i) < .2) low = Math.min(low, p.getY(i)) }
    const s = { near, far, bones, tips, lie: [low - .012 - .045 * (o.belly || 0), low + .010 - .045 * (o.belly || 0)], inverses: bones.map(b => new THREE.Matrix4().makeTranslation(-b[2][0], -b[2][1], -b[2][2])) }; this.shapes.set(key, s); return s;
  }
  make(id, o = {}) {
    const m = this.models[id], s = this.shape(id, o), group = new THREE.Group(), bone = {}, rest = {}, list = s.bones.map(([n, p, q]) => { const b = new THREE.Bone(), a = p < 0 ? [0, 0, 0] : s.bones[p][2]; b.name = n; b.position.set(q[0] - a[0], q[1] - a[1], q[2] - a[2]); bone[n] = b; rest[n] = q; return b });
    s.bones.forEach(([, p], i) => p >= 0 && list[p].add(list[i])); group.add(list[0]); const skel = new THREE.Skeleton(list, s.inverses.map(i => i.clone())), size = o.size ?? m.info.size;
    const U = { uRed: { value: o.red || 0 }, uSpots: { value: o.spots || 0 }, uLit: { value: 1 }, uSky: { value: 1 } }, mats = {}, near = new THREE.Group(), far = new THREE.Group();
    for (const k in m.near) { const a = m.near[k].material, c = mats[k] = new THREE.MeshStandardMaterial({ name: k, map: a.map, roughness: k === 'Antler' && o.velvet ? .95 : a.roughness, vertexColors: k === 'Mouth', side: a.side }); if (a.map) a.map.anisotropy = 4; if (k === 'Antler' && o.velvet) { c.map = null; c.color.set('#6b4f36') } coat(c, U, k === 'Coat' ? 'Coat' : 'Plain') }
    for (const [g, set] of [[near, s.near], [far, s.far]]) { for (const k in set) { const q = new THREE.SkinnedMesh(set[k], mats[k]); q.bind(skel, new THREE.Matrix4()); q.frustumCulled = false; q.receiveShadow = true; q.castShadow = false; g.add(q) } group.add(g) }
    return { id, group, bone, rest, skel, U, near, far, info: m.info, size, shape: s, motionOptions: { size, antlers: (m.info.antlers || 0) * (o.grow ?? 1), lie: s.lie, tips: s.tips },
      see(level) { near.visible = level === 0; far.visible = level === 1; group.visible = level < 2 }, dispose() { group.removeFromParent(); skel.dispose(); for (const k in mats) mats[k].dispose() } };
  }
}
