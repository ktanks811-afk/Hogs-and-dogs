// The living picture behind the front page: the game's own woods and deer, filmed by a camera that moves from place to place.
//   const film = createFrontScene({ renderer, scene, cam, woods, map, weather, life, fx, ducks, store, pen, wild, sound, calm, phone, tick })
//   film.wake(place) / film.sleep()   takes over the game's scene and camera, and gives them back as they were
//   tick(dt)                          moves the game's own clock on and returns it
//   film.go('home' | 'hunter' | 'missions' | 'trophies' | 'store')     home changes view by itself, the others stay
//   film.frame(W, H, side, lift)      side, lift: how far the subject stands from the middle (0 to .3), to leave room for the menu
//   film.update(dt)                   once a frame, draws too
//   film.touch(x, y)                  a tap at -1..1: the nearest deer looks up, a second tap sends it off. Returns 'look', 'run' or ''
//   film.change(fn)                   does fn behind a cut, then shows the same view again
//   film.pan(dx, dy)                  drag to look around; it eases back
//   film.oncut = async swap => {}     hide the picture, call swap(), show it again
import * as THREE from 'three';
import { DeerMotion } from './deer-motion.js'; import { DeerBehavior } from './deer-behavior.js'; import { drawnGround } from './ground.js'; import { createFur } from './front-fur.js';

const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), ease = x => x * x * (3 - 2 * x), rnd = (a, b) => a + (b - a) * Math.random();

export function createFrontScene({ renderer, scene, cam, woods, map, weather, life, fx, ducks, store, pen, wild = null, sound, calm = false, phone = false, tick }) {
  const ground = drawnGround(map), film = { place: 'home', shot: null, oncut: null, deer: [], on: false };

  // ---------- the deer: one body each, moved to wherever the next view needs them ----------
  const cast = {}; let who = {}, shadeAt = () => [1, 1], shadeFor = null;
  const readShade = () => { shadeFor = woods.time; const n = woods.shade.width, d = woods.shade.getContext('2d').getImageData(0, 0, n, n).data, at = v => clamp(Math.floor((v + map.edge) / (map.edge * 2) * n), 0, n - 1); shadeAt = (x, z) => { const i = (at(z) * n + at(x)) * 4; return [d[i] / 255, d[i + 1] / 255] } };
  function deer(name) {
    const spec = who[name], q = spec.wild ? wild.roll(spec, Math.random) : null, body = pen.make(spec.model, q?.look), buck = body.info.sex === 'buck', m = new DeerMotion(body.group, body.bone, body.rest, ground, Math.random, body.motionOptions), b = new DeerBehavior(m, { sex: body.info.sex }); scene.add(body.group); body.see(2); if (q) { body.brain = b; wild.dress(body, q) } const fur = q ? { show() { } } : createFur(body, { layers: phone ? 7 : 12, sun: woods.uniforms.uSun, sunCol: woods.uniforms.uSunCol, wind: woods.uniforms.uTime });
    b.choose = function* () { const x = this.r(); if (x < .62) yield* this.graze(); else if (x < .85) yield* this.look(); else yield* this.groom(); this.rest(4); yield rnd(.3, 1) };      // calm things only, so a view keeps its deer
    const d = cast[name] = { name, body, r: Math.random, sex: spec.sex || body.info.sex, wild: spec.wild, fur, m, b, buck, on: false, state: 'calm', get x() { return m.wx }, get z() { return m.wz } }; d.voice = sound?.voice(m, b, { size: m.size, sex: body.info.sex, years: body.info.years }); if (q && d.voice) wild.finish(Object.assign(d, { spec: q, years: 3, noun: '' })); return d;
  }
  // shadows under the deer: a dark patch between the legs, and a long one away from the sun
  const spot = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 2, 32, 32, 31); for (const [t, a] of [[0, 1], [.35, .82], [.7, .28], [1, 0]]) g.addColorStop(t, `rgba(255,255,255,${a})`); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c) })();
  const MAX = 6, dark = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 2), 1), blobs = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).setAttribute('dark', dark), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8, uniforms: { t: { value: spot } }, vertexShader: 'attribute float dark; varying vec2 u; varying float k; void main() { u = uv; k = dark; gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(position, 1.); }', fragmentShader: 'uniform sampler2D t; varying vec2 u; varying float k; void main() { gl_FragColor = vec4(0., 0., 0., texture2D(t, u).a * k); }' }), MAX * 2);
  blobs.frustumCulled = blobs.visible = false; blobs.renderOrder = 1; scene.add(blobs); const M4 = new THREE.Matrix4(), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3();
  function blob(i, x, z, yaw, len, wide, k) { const e = .5, c = Math.cos(yaw), s = -Math.sin(yaw); X.set(c * len, (ground(x + c * e, z + s * e) - ground(x - c * e, z - s * e)) / (2 * e) * len, s * len); Z.set(-s * wide, (ground(x - s * e, z + c * e) - ground(x + s * e, z - c * e)) / (2 * e) * wide, c * wide); Y.crossVectors(Z, X).normalize(); M4.makeBasis(X, Y, Z).setPosition(x, ground(x, z) + .025, z); blobs.setMatrixAt(i, M4); dark.array[i] = k }
  function dress(snap) {
    if (woods.time !== shadeFor) readShade(); const s = woods.uniforms.uSun.value, low = Math.max(s.y, .14), sy = Math.atan2(s.z, -s.x); let i = 0;
    for (const d of film.deer) { const { m, body } = d, z = m.size, dist = Math.hypot(d.x - cam.position.x, d.z - cam.position.z), [lit, open] = shadeAt(d.x, d.z), U = body.U, k = snap ? 1 : .12; body.see(dist < 26 ? 0 : 1); d.fur.show(!film.plain && dist < (phone ? 8 : 13) * 30 / cam.fov); U.uLit.value += (Math.max(lit, .55) - U.uLit.value) * k; U.uSky.value += (.60 + .45 * open - U.uSky.value) * k;
      const air = clamp(m.off * 1.4, 0, .8), len = Math.min(.85 * z * Math.hypot(s.x, s.z) / low, 2.6); blob(i * 2, d.x, d.z, m.yaw, 1.45 * z * (1 + air), .62 * z * (1 + air), .5 * (1 - air)); blob(i * 2 + 1, d.x + Math.cos(sy) * len * .55, d.z - Math.sin(sy) * len * .55, sy, len + .9 * z, (.55 + .5 * Math.abs(Math.sin(m.yaw - sy))) * z, .42 * lit * (1 - air * .5)); i++ }
    if (film.man?.at && film.man.P.root.visible) { const [x, z, yaw] = film.man.at; blob(i * 2, x, z, yaw, .95, .8, .6); dark.array[i * 2 + 1] = 0; i++ } blobs.count = i * 2; blobs.instanceMatrix.needsUpdate = dark.needsUpdate = true;
  }

  // ---------- the views. Each stands its deer somewhere and gives the camera two ends to glide between: [x, height, z] and what it looks at ----------
  const face = (x, z, tx, tz) => Math.atan2(-(tz - z), tx - x), camp = (u, v) => map.camp.at(u, v), up = (x, z, h) => [x, ground(x, z) + h, z];
  const put = (name, x, z, yaw, act = 'natural', speed = 0) => { const d = cast[name] || deer(name); d.b.stop(); d.b.name = null; d.b.script = null; for (const k in d.m.pose) { d.m.pose[k] = 0; d.b.vel[k] = 0 } d.b.rest(6); d.m.watch = null; d.m.turn = 0; d.m.targetSpeed = 0; d.m.place(x, z, yaw); d.on = true; d.state = speed ? 'walk' : 'calm'; d.pace = speed; d.to = null; if (speed) { d.m.targetSpeed = speed; d.b.script = null } else if (act === 'proud') proud(d); else if (act) d.b.start(act); film.deer.push(d) };
  // head high, looking about, before it goes back to feeding
  const proud = d => { const b = d.b; b.script = (function* () { b.aim({ n1: .30, n2: .1, n3: .02, hd: -.32, busy: 1, earF: .9, yaw: 0 }, 9); yield rnd(3, 4.5); b.aim({ yaw: rnd(.35, .6) }, 4); yield rnd(2, 3); b.aim({ yaw: -.25, chew: .7 }, 5); yield rnd(2, 3); b.script = null; b.start('natural') })(); b.wait = 0 };
  const VIEWS = film.views = {};
  film.view = (id, v) => { VIEWS[id] = v };
  const PLACES = film.places = { home: [], hunter: [], missions: [], trophies: [], store: [] };

  // ---------- camera ----------
  const look = { x: 0, y: 0, vx: 0, vy: 0, held: 0 }, A = new THREE.Vector3(), B = new THREE.Vector3(), T = new THREE.Vector3(); let t = 0, box = [1, 1, 0, 0], clock = 20, cutting = false, turnN = 0, fresh = true;
  film.frame = (W, H, side = 0, lift = 0) => { box = [W, H, side, lift]; lens() };
  function lens() { const [W, H, side, lift] = box, s = film.shot, a = W / H, want = (s?.fov || 34) * Math.PI / 360; cam.aspect = a; cam.fov = a > 1.2 ? want * 360 / Math.PI : clamp(Math.atan(Math.tan(want) * 1.12 / a) * 360 / Math.PI, 20, 62); cam.setViewOffset(W, H, -W * side, H * lift, W, H); cam.updateProjectionMatrix() }
  function aim(dt) {
    const s = film.shot, k = calm ? .5 : ease(clamp(t / s.secs, 0, 1)); A.fromArray(s.from).lerp(B.fromArray(s.to || s.from), k); T.fromArray(s.at).lerp(B.fromArray(s.at2 || s.at), k);
    if (s.follow && cast[s.follow]?.on) { const d = cast[s.follow]; s.lead ||= [d.x, d.z]; const q = 1 - Math.exp(-dt * 2.2); s.lead[0] += (d.x - s.lead[0]) * q; s.lead[1] += (d.z - s.lead[1]) * q; T.set(s.lead[0], ground(s.lead[0], s.lead[1]) + (s.high || .95), s.lead[1]) }
    if (!calm) { A.x += Math.sin(clock * .31) * .03; A.y += Math.sin(clock * .43 + 1) * .018 } A.y = Math.max(A.y, ground(A.x, A.z) + .35);
    if (!look.held) { const q = Math.exp(-dt * .9); look.x *= q; look.y *= q } cam.position.copy(A); cam.up.set(0, 1, 0); cam.lookAt(T); cam.rotateOnWorldAxis(cam.up, look.x); cam.rotateX(look.y); cam.updateMatrixWorld();
  }
  // a long lens: the subject is sharp and what lies far behind it melts. A view can set focus (metres) and soft (how much blurs)
  let sharpAt = 5;
  function focus(dt) {
    const s = film.shot; let want = s.focus || 1e9; if (!s.focus) for (const d of film.deer) want = Math.min(want, Math.hypot(d.x - cam.position.x, d.z - cam.position.z) + (d.on ? 0 : 99)); if (want > 200) want = cam.position.distanceTo(T);
    sharpAt = fresh ? want : sharpAt + (want - sharpAt) * (1 - Math.exp(-dt * 3)); woods.look.focus = { at: sharpAt, size: s.soft ?? .013 };
  }
  film.cast = o => { who = o };      // { name: { model, wild, sex } }: bodies are made when a view first needs them
  film.hold = on => { look.held = on }; film.pan = (dx, dy) => { look.x = clamp(look.x + dx, -.9, .9); look.y = clamp(look.y + dy, -.22, .3) };

  function set(id) { for (const k in cast) { cast[k].on = false; cast[k].body.see(2); cast[k].m.watch = null } film.deer = []; const v = VIEWS[id]; if (film.man) film.man.P.root.visible = false; film.shot = { secs: 16, ...v.make() }; film.id = id; t = 0; look.x = look.y = 0; lens(); fresh = true; for (let i = 0; i < 24; i++) step(1 / 24) }
  let wanted = null, before = [], visit = 0; async function cut(id) { wanted = id; if (cutting) return; cutting = true; const my = visit; while (wanted) { const n = wanted; wanted = null; const swap = () => { for (const f of before.splice(0)) f(); if (!film.on || my !== visit) return; set(n); draw(0) }; if (film.oncut) await film.oncut(swap); else swap(); if (my !== visit) return; film.onview?.(n) } cutting = false }
  film.go = place => { film.place = place; turnN = 0; return cut(PLACES[place][0]) };
  film.change = f => { before.push(f); return cut(film.id) };      // something the player should not see happen, such as the sun jumping to another hour
  film.next = () => cut(PLACES[film.place][++turnN % PLACES[film.place].length]);
  film.show = id => { set(id); draw(0) };
  film.wake = (place = film.place) => { film.on = blobs.visible = true; film.place = place; turnN = 0; wanted = null; cutting = false; visit++; cam.userData.baseFov = undefined; cam.userData.seen = 1; woods.look.hold = null; woods.look.lens?.(!film.plain); woods.look.jump?.(); weather?.dry(0); woods.push(0, 0, -99, 0, 0); film.show(PLACES[place][0]) };
  film.sleep = () => { if (!film.on) return; film.on = blobs.visible = false; for (const k in cast) { cast[k].on = false; cast[k].fur.show(false); cast[k].body.see(2) } film.deer = []; if (film.man) film.man.P.root.visible = false; for (let i = 1; i < 6; i++) woods.push(i, 0, -99, 0, 0); woods.look.lens?.(false); woods.look.focus = null; cam.clearViewOffset(); cam.up.set(0, 1, 0); woods.look.jump?.(); weather?.quiet() };

  // ---------- what the deer do ----------
  const R = new THREE.Vector3();
  function steer(d, dt) {
    if (d.state === 'calm') return; const m = d.m; let want = d.to ? face(d.x, d.z, ...d.to) : m.yaw, near = 1e9; const run = d.state === 'run', reach = run ? 9 : 4;      // round the trunks
    for (const q of map.near(d.x, d.z, reach)) { const dx = q.x - d.x, dz = q.z - d.z, c = Math.cos(m.yaw), s = Math.sin(m.yaw), f = c * dx - s * dz, o = s * dx + c * dz; if (f > 0 && f < near && Math.abs(o) < q.r + .8) { near = f; want = m.yaw + (o > 0 ? 1 : -1) * .9 } }
    m.turn = clamp(Math.atan2(Math.sin(want - m.yaw), Math.cos(want - m.yaw)) * 2, -1, 1); if (run && near > 8 && !m.plan && (d.leap -= dt) < 0) { d.leap = rnd(1.1, 2.2); m.jump(rnd(.4, .7)) }
  }
  function step(dt) {
    let i = 0; for (const d of film.deer) { steer(d, dt); if (d.state === 'walk') d.m.targetSpeed = d.pace; d.b.update(dt); woods.push(1 + i, d.x, map.heightAt(d.x, d.z), d.z, .8 * d.m.size); if (map.waterAt(d.x, d.z) !== null && d.m.speed > .3 && (d.wade = (d.wade || 0) - dt) < 0) { d.wade = .22; woods.ripple(d.x, d.z, .9) } i++ } for (; i < 5; i++) woods.push(1 + i, 0, -99, 0, 0);
  }
  const run = d => { d.state = 'run'; d.b.stop(); d.b.script = null; d.m.watch = null; const a = Math.atan2(d.z - cam.position.z, d.x - cam.position.x) + rnd(-.5, .5); d.to = [d.x + Math.cos(a) * 90, d.z + Math.sin(a) * 90]; d.leap = rnd(.5, 1); d.b.aim({ n1: 0, n2: 0, n3: 0, hd: 0, yaw: 0, ground: 0, dropF: 0, dropH: 0, busy: 1, chew: 0, stiff: 0, flare: d.buck ? .8 : 1 }, 9); d.b.utter('snort'); d.m.targetSpeed = 10 };
  film.touch = (x, y) => {
    let best = null, q = 1e9; for (const d of film.deer) { R.set(d.x, ground(d.x, d.z) + .9, d.z).project(cam); if (R.z > 1) continue; const e = Math.hypot((R.x - x) * cam.aspect, R.y - y); if (e < q) { q = e; best = d } } if (!best || best.state === 'run') return '';
    if (best.state === 'watch') { run(best); film.deer.forEach((d, i) => { if (d !== best && d.state !== 'run') setTimeout(() => film.deer.includes(d) && run(d), 250 + i * 260) }); if (film.place === 'home') t = Math.max(t, film.shot.secs - 7); return 'run' }
    for (const d of film.deer) { if (d.state === 'run' || d !== best && Math.random() < .3) continue; d.state = 'watch'; d.b.stop(); d.b.script = null; d.m.targetSpeed = 0; d.m.turn = 0; const z = d.m.size; d.m.watch = { x: cam.position.x / z, z: cam.position.z / z, y: cam.position.y / z }; d.b.aim({ n1: .28, n2: .1, n3: .02, hd: -.3, yaw: 0, tilt: 0, ground: 0, dropF: 0, dropH: 0, busy: 1, earF: 1, chew: 0, tail: .2, open: 0 }, 9) }
    best.b.utter('snort'); setTimeout(() => { if (best.state === 'watch' && best.on) best.m.stomp('LF') }, 900); clearTimeout(film.calmer); film.calmer = setTimeout(() => { for (const d of film.deer) if (d.state === 'watch') { d.m.watch = null; d.state = d.pace ? 'walk' : 'calm'; if (!d.pace) d.b.start('natural'); else d.b.rest(4) } }, 9000); return 'look';
  };

  // the camera low over the water from [x, z], on the nearest duck of the flock that swims there
  const birds = (x, z, flock) => { const L = (ducks?.ducks || []).filter(b => Math.hypot(b.x - flock.x, b.z - flock.z) < flock.r + 8).sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z)), d = L[0] || flock, y = map.waterAt(d.x, d.z) ?? ground(d.x, d.z), l = Math.hypot(d.x - x, d.z - z); return { from: up(x, z, .9), to: up(x + (d.z - z) / l * .5, z - (d.x - x) / l * .5, .85), at: [d.x, y + .15, d.z], fov: clamp(Math.atan(1.15 / l) * 360 / Math.PI, 5, 30), secs: 13, focus: l, soft: .012 } };
  film.tools = { birds, put, up, face, camp, cast, ground, map };

  // ---------- the player's own hunter, standing at the fire: { P, hm } from maker.js and hunter-motion.js ----------
  // Their cloth is made for the menu's soft light, so it is toned down for the sun and the fire here.
  film.meet = man => { film.man?.P.dispose(); film.man = man; if (!man) return; scene.add(man.P.root); const seen = new Set(), tone = new THREE.Color().setRGB(.32, .31, .26); man.P.root.traverse(o => { if (!o.isMesh) return; o.receiveShadow = o.castShadow = false; for (const m of [o.material].flat()) if (m.color && !seen.has(m)) { seen.add(m); m.color.multiply(tone) } }); man.P.root.visible = false };
  film.tools.stand = (x, z, yaw) => { const m = film.man; if (!m) return; m.P.root.visible = true; m.P.root.position.set(x, ground(x, z), z); m.P.root.rotation.y = yaw; m.at = [x, z, yaw] };

  // ---------- each frame ----------
  function draw(dt) {
    aim(dt); clock += dt; const L = woods.look; focus(dt); L.movers = film.deer; L.ground = ground; L.hold = null; L.blur = calm ? 0 : 1; dress(fresh); fresh = false; ducks?.update(dt, null, cam, false); life?.update(dt, cam, { v: 0, quiet: true }); weather?.update(dt, cam); store?.update(dt, film.shot.store ? { x: cam.position.x, z: cam.position.z, yaw: 0, ...film.shot.store } : { x: 0, z: 0, yaw: 0 }, false); const now = tick(dt); woods.update(cam, now); fx?.update(now, cam); L.render(scene, cam, dt);
  }
  // film.plain = true leaves the hair out, for a phone that cannot keep up
  film.update = dt => { t += dt; step(dt); if (film.man?.at && film.man.P.root.visible) { film.man.hm.targetSpeed = 0; film.man.hm.aim = false; film.man.hm.update(dt); film.man.kit?.update(dt) } if (sound?.on) { sound.listen(cam); for (const d of film.deer) d.voice?.update(dt) } draw(dt); if (PLACES[film.place].length > 1 && t > film.shot.secs && !cutting) film.next() };
  return film;
}
