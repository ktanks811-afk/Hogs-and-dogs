// Turkeys in the hunt: puts turkeys.js (the birds) together with the shotgun, the calls, the tag, the pay, the jobs and the cabin wall.
//   const K = await createTurkeyHunt({ scene, cam, woods, map, ground, sound, gun, life, weather, me, save, phone, renderer, say, yards, wayOf, playing })
//   K.update(dt, person)   K.dress()   K.heard(at, loud)   K.reset()   K.nearest(me) -> { x, z, d, bird }   K.called(what, onanswer)   K.join({ missions, room })
//   K.lost(bird) -> what to say about a hen, or ''      rows(facts) -> [[name, value], ...] for the card       line(kill) -> one line for the lists
// Alabama allows gobblers only (outdooralabama.com, 2026-27), jakes too. A hen brings no pay and no trophy.
import * as THREE from 'three';
import { createTurkeys } from './turkeys.js'; import { TurkeyMotion } from './turkey-motion.js'; import { LOUD, FAR } from './deer-sound.js';

Object.assign(LOUD, { gobble: 1.15, tyelp: .8, tcluck: .6, tpurr: .45, tputt: .8, drum: .75, flap: .7, takeoff: 1 }); Object.assign(FAR, { gobble: 26, tyelp: 12, tcluck: 8, tpurr: 4, tputt: 9, drum: 7, flap: 5, takeoff: 8 });
// a turkey shell holds a tight cloud of small shot to about 55 yards. Without those shells the pump throws its slug and the double its nine buckshot, and each has to hit by itself
export const SHELL = { n: 300, choke: .0045, reach: 46 };
export const line = k => k.beardIn ? `${k.beardIn} in beard, ${(+k.spurIn).toFixed(2)} in spurs, ${k.weightLb} lb` : `${k.weightLb} lb`;
export const rows = f => [['Beard', `${f.beardIn} in`], ['Spurs', `${f.spurIn.toFixed(2)} in`], ['Turkey score', f.score], ...(f.coat === 'natural' ? [] : [['Color', f.coatName]])];

export async function createTurkeyHunt({ scene, cam, woods, map, ground, sound, gun, life, weather, me, save, phone, renderer, deer, say, yards, wayOf }) {
  const T = await createTurkeys({ scene, cam, woods, map, ground, hits: gun.hits, sound, phone }), props = gun.props, land = gun.onLand; let missions = null, bore = null;
  // full birds arrive while you hunt: their pictures go to the graphics chip first, then they show
  T.onfull = (full, pictures) => { full.userData.wait = true; for (const t of pictures) if (t) renderer.initTexture(t); const on = full.visible; full.visible = true; renderer.compileAsync(full, cam, scene).catch(() => { }).then(() => { full.userData.wait = false }); full.visible = on };
  T.onfeathers = (a, h, n) => { for (let i = 0; i < n; i++) gun.fx.spawn(3, h.at[0], h.at[1], h.at[2], h.dir[0] * 1.2 + (Math.random() - .5) * 2, Math.random() * 1.6, h.dir[2] * 1.2 + (Math.random() - .5) * 2, { life: 3 + Math.random() * 3, size: .035 + Math.random() * .045, color: [.62, .46, .30] }) };
  gun.props = (o, d, max) => {
    const p = props?.(o, d, max), shot = gun.kind?.type === 'shotgun' && life.on && life.owns('turkeyshot'); if (shot && gun.pellet > 0) return p; if (!(gun.pellet >= 0)) bore = d; const q = T.cast(o, shot ? bore : d, p ? p.t : max, shot ? SHELL : null); if (!q) return p; q.arrow = gun.kind?.type === 'bow'; return { t: q.t, at: q.at, what: 'turkey', n: [0, 1, 0], prop: 'turkey', turkey: q } };
  gun.onLand = (h, d) => {
    if (h.what !== 'turkey') return land?.(h, d); const q = h.turkey, a = q.a, y = yards(h.total ?? h.t), hits = (a.tale?.hits || 0) + (q.what === 'feathers' ? 0 : 1);
    a.tale = { gun: gun.kind.id, type: gun.kind.type || 'rifle', optic: gun.fit?.optic, stand: me.stand?.id || '', x: me.x, z: me.z, season: save.season, time: save.time, rain: weather.rain > .15, speed: a.m.speed, came: a.does === 'come', roost: !!a.m.perch, air: !!a.m.air, hits, yards: y }; a.shot = y; const r = T.hit(q, { x: me.x, z: me.z });
    if (r === 'down') { say(`${a.noun} down, ${y} yards`); gun.fx.mark?.('blood', [a.x, ground(a.x, a.z) + .03, a.z], [0, 1, 0]) } else if (r === 'hurt') say(`Hit low, ${y} yards. ${a.tom ? 'He' : 'She'} went ${wayOf(a.x - me.x, a.z - me.z)}`, 4); else say(q.what === 'feathers' || q.head !== undefined ? `Only feathers, ${y} yards. Aim at the head and neck` : 'Missed', 3.4);
  };
  T.onfall = a => { if (a.shot && a.dist > 6 && a.bleed === null && a.struck.say !== 'Head and neck') say(`${a.noun} down`) };
  const away = deer.away; deer.away = () => { away?.(); T.away() };
  const thunder = weather.onthunder; weather.onthunder = far => { thunder?.(far); if (far < 2500) T.shock() };
  T.onmet = (a, d) => { if (a.tom) missions?.emit('gobbler', { a, yards: yards(Math.hypot(a.x - me.x, a.z - me.z)) }) };
  T.nearest = who => { let best = null; for (const a of T.fallen) if (!a.tagged && (a.m.still || a.fell > 3.2)) { const d = Math.hypot(a.x - who.x, a.z - who.z); if (!best || d < best.d) best = { x: a.x, z: a.z, d, bird: a } } return best };
  T.lost = a => a.tom ? '' : 'Hens are protected in Alabama. No pay and no trophy for this one';
  T.join = h => { missions = h.missions; h.room.kinds.unshift(mount(T.pen, h.room)) };
  return T;
}

// ---------- on the cabin wall: the fan and beard on a board. The best bird stands whole, in full strut ----------
function mount(pen, room) {
  return { fits: k => k.animal === 'turkey' && /^turkey-(gobbler|jake|boss)$/.test(k.id || '') && pen.birds, make: async (k, whole) => {
    const id = k.id.slice(7), coat = k.coat || 'natural', W = await pen.whole(id, coat), b = pen.make(id, coat), m = new TurkeyMotion(b, () => 0, () => .5), G = new THREE.Group(), lb = b.info.lb || 20, size = b.info.size * ((k.weightLb || lb) / lb) ** (1 / 3); b.bones.root.scale.setScalar(size); m.size = size; m.mode = 'strut'; for (let i = 0; i < 90; i++) m.update(1 / 30); b.group.updateMatrixWorld(true);
    const names = b.skel.bones.map(q => q.name), v = new THREE.Vector3(), cut = { feathers: whole ? null : n => /^tail/.test(n), beard: n => /^beard/.test(n) };
    const bake = (geo, keep) => {      // the posed bird as plain, still triangles
      const s = new THREE.SkinnedMesh(geo); s.bind(b.skel, new THREE.Matrix4().makeScale(geo.userData.S, geo.userData.S, geo.userData.S)); s.updateMatrixWorld(true); s.morphTargetInfluences = [1]; b.skel.update(); const n = geo.attributes.position.count, P = new Float32Array(n * 3), J = geo.attributes.skinIndex, w = geo.attributes.skinWeight, I = geo.index, out = [], ok = new Uint8Array(n); for (let i = 0; i < n; i++) { s.getVertexPosition(i, v).toArray(P, i * 3); let top = 0; for (let c = 1; c < 4; c++) if (w.getComponent(i, c) > w.getComponent(i, top)) top = c; ok[i] = !keep || keep(names[J.getComponent(i, top)]) ? 1 : 0 }
      for (let i = 0; i < I.count; i += 3) { const a = I.getX(i), e = I.getX(i + 1), c = I.getX(i + 2); if (ok[a] && ok[e] && ok[c]) out.push(a, e, c) } const g = room.own(new THREE.BufferGeometry()); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('uv', geo.attributes.uv); g.setAttribute('color', geo.attributes.color); g.setIndex(out); g.computeVertexNormals(); return g };
    const sex = b.info.sex, dress = (o, key) => { const q = room.own(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .72, ...o })); q.color.setScalar(1.3); return room.shade(q, key) }, add = (g, q) => { const o = new THREE.Mesh(g, q); o.castShadow = o.receiveShadow = true; G.add(o); return o }, feather = dress({ map: W.feather, alphaTest: .45, side: THREE.DoubleSide }, 'turkeyF'), skin = dress({ map: W.strut || W.map, roughness: .6 }, 'turkeyS');
    if (whole) { add(bake(W.feathers), feather); add(bake(W.skin), skin); b.dispose(); return G }
    const fan = add(bake(W.feathers, cut.feathers), feather), box = new THREE.Box3(), at = new THREE.Vector3(), used = g => { box.makeEmpty(); const p = g.attributes.position; for (const i of g.index.array) box.expandByPoint(at.fromBufferAttribute(p, i)); return box }; used(fan.geometry); const low = box.min.y, mid = (box.min.x + box.max.x) / 2; fan.position.set(.10 - mid, -low - .20, 0);
    for (const [geo, mat] of [[W.feathers, feather], [W.skin, skin]]) { const g = bake(geo, cut.beard); if (!g.index.count) continue; const o = add(g, mat); used(g); o.position.set(.085 - (box.min.x + box.max.x) / 2, -.17 - box.max.y, -(box.min.z + box.max.z) / 2) }
    const S = new THREE.Shape(); S.moveTo(0, -.24); S.bezierCurveTo(.13, -.20, .16, -.10, .15, .02); S.bezierCurveTo(.14, .11, .07, .13, 0, .15); S.bezierCurveTo(-.07, .13, -.14, .11, -.15, .02); S.bezierCurveTo(-.16, -.10, -.13, -.20, 0, -.24); const board = room.own(new THREE.ExtrudeGeometry(S, { depth: .022, bevelSize: .008, bevelThickness: .008, bevelSegments: 3, curveSegments: 24 })); board.rotateY(Math.PI / 2); board.translate(.012, -.10, 0); const wood = room.shade(room.own(new THREE.MeshStandardMaterial({ color: '#4a2a17', roughness: .5 })), 'turkeyB'), o = new THREE.Mesh(board, wood); o.castShadow = o.receiveShadow = true; G.add(o);
    b.dispose(); return G;
  } };
}
