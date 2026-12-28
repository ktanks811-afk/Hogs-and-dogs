// Wild turkeys for the hunt: loads the birds once, then hands out bodies that share shapes and pictures. Two levels: light mesh, full mesh, on one skeleton.
//   const pen = new TurkeyPen('./turkeys/'); await pen.load();   const b = pen.make('gobbler', 'natural');   scene.add(b.group)
//   b.strut(0..1, mood)   feathers puff, the snood hangs, the head goes red, white and blue        b.eyes(shut)
//   b.see(0 | 1 | 2)      full, light, hidden. The full mesh is fetched the first time it is asked for; until then the light one stays
// The files are made by turkeys/source/pack-game.py: 16-bit positions, base64 in .json, pictures as plain images, because strict pages allow only that.
import * as THREE from 'three';
import { coat } from './deer-shape.js';

const bytes = s => { const a = atob(s), b = new Uint8Array(a.length); for (let i = 0; i < a.length; i++) b[i] = a.charCodeAt(i); return b.buffer }, json = async u => { const r = await fetch(u); if (!r.ok) throw Error(u + ' ' + r.status); return r.json() };
const SHEEN = `
  { vec3 nn = normalize(vNormal) * (gl_FrontFacing ? 1. : -1.); float sh = metalnessFactor, nv = clamp(abs(dot(nn, normalize(vViewPosition))), 0., 1.), ph = nv * .74 + vSheen * .55 + dot(nn, vec3(.21, .30, .1)) * .45;
    vec3 hue = mix(vec3(1.35, .78, .42), vec3(.95, 1.02, .42), smoothstep(.75, 1.15, ph)); hue = mix(hue, vec3(.50, 1.02, .62), smoothstep(1.18, 1.5, ph)); hue = mix(hue, vec3(.62, .60, 1.12), smoothstep(1.55, 1.8, ph)); hue = mix(vec3(1.25, .50, .42), hue, smoothstep(.12, .45, ph));
    float lum = dot(diffuseColor.rgb, vec3(.3, .59, .11)); diffuseColor.rgb = mix(diffuseColor.rgb, lum * hue * 1.45, sh * .72); metalnessFactor = sh * .22; }      // color turns with the angle, like the real barbules
`;
export class TurkeyPen {
  constructor(base = './turkeys/') { this.base = base; this.full = {}; this.skins = {}; this.feathers = {} }
  picture(b64, color = true) { return new Promise((ok, no) => { const im = new Image(); im.onload = () => { const t = new THREE.Texture(im); t.flipY = false; t.anisotropy = 4; if (color) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; ok(t) }; im.onerror = () => no(Error('turkey picture')); im.src = 'data:image/webp;base64,' + b64 }) }
  shape(q) {
    const g = new THREE.BufferGeometry(), A = (k, a, n, norm = true) => new THREE.BufferAttribute(a, n, norm); g.setAttribute('position', A('p', new Int16Array(bytes(q.p)), 4)); g.setAttribute('normal', A('N', new Int8Array(bytes(q.N)), 4)); g.setAttribute('uv', A('t', new Uint16Array(bytes(q.t)), 2)); g.setAttribute('color', A('c', new Uint8Array(bytes(q.c)), 4)); g.setAttribute('skinIndex', A('j', new Uint8Array(bytes(q.j)), 4, false)); g.setAttribute('skinWeight', A('w', new Uint8Array(bytes(q.w)), 4));
    g.morphAttributes.position = [A('m', new Int16Array(bytes(q.m)), 4)]; g.morphAttributes.normal = [A('mn', new Int8Array(bytes(q.mn)), 4)]; g.morphTargetsRelative = true; g.setIndex(new THREE.BufferAttribute(new Uint16Array(bytes(q.i)), 1)); g.userData.S = q.S; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 9); return g;
  }
  async load() {
    if (this.birds) return; const d = await json(this.base + 'birds.json'), sexes = ['tom', 'hen']; this.birds = {}; this.mr = {};
    await Promise.all([...sexes.map(async s => { this.feathers[s + '-natural'] = await this.picture(d.feathers[s]); this.mr[s] = await this.picture(d.mr[s], false) }), ...Object.entries(d.birds).map(async ([id, q]) => { const pos = []; q.bones.forEach(([, p, t], i) => { pos[i] = p < 0 ? t : t.map((v, k) => v + pos[p][k]) }); this.birds[id] = { bones: q.bones, info: q.info, inverses: pos.map(v => new THREE.Matrix4().makeTranslation(-v[0], -v[1], -v[2])), light: { feathers: this.shape(q.mesh.feathers), skin: this.shape(q.mesh.skin) }, skin: await this.picture(q.skin), strut: q.strut ? await this.picture(q.strut) : null } })]);
  }
  async whole(id, coatId = 'natural') {      // the full bird, and feathers sharp enough for it
    const sex = this.birds[id].info.sex; this.full[id] ||= json(`${this.base}full-${id}.json`).then(async q => ({ feathers: this.shape(q.mesh.feathers), skin: this.shape(q.mesh.skin), map: await this.picture(q.skin), strut: q.strut ? await this.picture(q.strut) : null })).catch(e => { delete this.full[id]; throw e });
    const [f, m] = await Promise.all([this.full[id], coatId === 'natural' ? this.sharp(sex) : this.dye(sex, coatId)]); return { ...f, feather: m };
  }
  sharp(sex) { const k = sex + '-sharp'; return this.skins[k] ||= json(`${this.base}feathers-${sex}.json`).then(q => this.picture(q[sex])).catch(e => { delete this.skins[k]; throw e }) }
  dye(sex, coatId) { const k = sex + '-' + coatId; return this.skins[k] ||= json(`${this.base}coat-${coatId}.json`).then(q => this.picture(q[sex])).catch(e => { delete this.skins[k]; throw e }) }
  materials(id, U, uMood, feather, map, strut) {
    const f = new THREE.MeshStandardMaterial({ name: 'Feathers', map: feather, roughnessMap: this.mr[this.birds[id].info.sex], metalnessMap: this.mr[this.birds[id].info.sex], metalness: 1, roughness: 1, vertexColors: true, side: THREE.DoubleSide, alphaTest: .45 }), s = new THREE.MeshStandardMaterial({ name: 'Skin', map, roughness: .62, vertexColors: true }), was = coat(f, U, 'Plain').onBeforeCompile, bare = coat(s, U, 'Plain').onBeforeCompile;
    f.color.setScalar(2.1); s.color.setScalar(1.5); f.onBeforeCompile = (q, r) => { was(q, r); q.vertexShader = q.vertexShader.replace('#include <common>', '#include <common>\nvarying float vSheen;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSheen = fract(color.r * 7.3);'); q.fragmentShader = q.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vSheen;').replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>' + SHEEN) }; f.customProgramCacheKey = () => 'turkey-feathers';
    const two = { value: strut || map }; s.onBeforeCompile = (q, r) => { bare(q, r); q.uniforms.map2 = two; q.uniforms.uMood = uMood; q.fragmentShader = q.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D map2; uniform float uMood;').replace('#include <map_fragment>', 'diffuseColor *= mix(texture2D(map, vMapUv), texture2D(map2, vMapUv), uMood);') }; s.customProgramCacheKey = () => 'turkey-skin'; return { feathers: f, skin: s };
  }
  make(id, coatId = 'natural') {
    const B = this.birds[id], pen = this, group = new THREE.Group(), bones = {}, rest = {}, pose = {}, V = a => new THREE.Vector3(...a), sex = B.info.sex; const list = B.bones.map(([n, , t, x]) => { const b = new THREE.Bone(); b.name = n; b.position.set(...t); bones[n] = b; rest[n] = V(t); if (x) { const f = a => ({ p: V(a), q: new THREE.Quaternion(a[3], a[4], a[5], a[6]) }); pose[n] = { flight: f(x.flight), strut: f(x.strut) } } return b });
    B.bones.forEach(([, p], i) => { if (p >= 0) list[p].add(list[i]) }); group.add(list[0]); const skel = new THREE.Skeleton(list, B.inverses.map(m => m.clone())), U = { uRed: { value: 0 }, uSpots: { value: 0 }, uLit: { value: 1 }, uSky: { value: 1 } }, uMood = { value: 0 }, own = [], sets = [];
    const mesh = (geo, mats) => { const g = new THREE.Group(); for (const k of ['feathers', 'skin']) { const m = new THREE.SkinnedMesh(geo[k], mats[k]); m.name = k; m.bind(skel, new THREE.Matrix4().makeScale(geo[k].userData.S, geo[k].userData.S, geo[k].userData.S)); m.frustumCulled = false; m.receiveShadow = true; m.castShadow = false; g.add(m) } own.push(...Object.values(mats)); group.add(g); sets.push(g); return g };
    const light = mesh(B.light, this.materials(id, U, uMood, this.feathers[sex + '-natural'], B.skin, B.strut)); let full = null, asked = false, gone = false; if (coatId !== 'natural') this.dye(sex, coatId).then(t => { if (!gone) light.children[0].material.map = t }, () => { });
    const lids = [1, -1].map(z => { const [x, y, d, r] = B.info.eye, l = new THREE.Mesh(LID, sex === 'tom' ? LIDS[0] : LIDS[1]); l.scale.setScalar(r * 1.02); l.position.set(x, y, d * z); l.visible = false; bones.head.add(l); return l });
    const body = { id, coat: coatId, group, bones, bone: bones, rest, pose, info: B.info, size: B.info.size, skel, U, get full() { return !!full }, onfull: null,
      want() { if (asked) return; asked = true; pen.whole(id, coatId).then(w => { if (gone) return; full = mesh(w, pen.materials(id, U, uMood, w.feather, w.map, w.strut)); full.visible = false; body.onfull?.(full, [w.feather, w.map, w.strut]) }, e => { asked = false; console.warn('turkey', e.message) }) },
      see(level) { if (level === 0) body.want(); const f = level === 0 && !!full && !full.userData.wait; if (full) full.visible = f; light.visible = level < 2 && !f; group.visible = level < 2 },
      strut(k, mood = k) { for (const s of sets) if (s.visible) for (const m of s.children) m.morphTargetInfluences[0] = k; uMood.value = mood }, eyes(shut) { for (const l of lids) l.visible = shut },
      dispose() { gone = true; group.removeFromParent(); skel.dispose(); for (const m of own) m.dispose() } };
    return body;
  }
}
const LID = new THREE.SphereGeometry(1, 12, 8), LIDS = ['#8c9cb0', '#8a8f92'].map(color => new THREE.MeshStandardMaterial({ color, roughness: .7 }));
