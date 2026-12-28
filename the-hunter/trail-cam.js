// Trail cameras: a small box strapped to a tree that takes a real picture of the woods, from where it hangs, when a deer walks past it.
//   const cams = createTrailCams({ renderer, scene, cam, woods, map, deer, save, keepIt })      save.field.cams and save.field.shots hold where they hang and what they saw
//   cams.put(tree, yaw)  cams.take(i)  cams.near(x, z)  cams.update(dt, me, clock, busy)      busy: do not stop to take a picture now
//   await cams.night(clock)      before a hunt: pictures of the deer that really use that ground, staged with the living deer and put back
// A picture costs about one frame of drawing, so it is only taken when the player is not aiming, and never two within 20 seconds of each other.
import * as THREE from 'three';
import { shapes } from './field-models.js';

const W = 400, H = 225, KEEP = 14, clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export function createTrailCams({ renderer, scene, cam, woods, map, deer, save, keepIt, ontake = () => { } }) {
  const F = save.field, C = { list: [], onpic: null }, eye = new THREE.PerspectiveCamera(50, W / H, .08, 260), hdr = woods.look.hdr, material = woods.patch(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), { key: 'fieldgear', rough: '.55' }); let rest = 0, look = 0, rt = null, out = null; eye.userData.baseFov = 56;
  const stamp = () => { const base = { dawn: 370, sunrise: 405, morning: 520, midday: 735, evening: 985 }[woods.time] || 520, m = Math.round(base + (C.minutes || 0)); return m };
  const clockText = m => { m = (m + 1440) % 1440; const h = Math.floor(m / 60); return `${(h + 11) % 12 + 1}:${String(m % 60).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}` }; C.clockText = clockText; C.now = stamp;
  // tone curve, and at night the look of infrared lamps: gray, bright close by, black beyond their reach
  const film = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { t: { value: null }, d: { value: null }, ev: { value: 1 }, night: { value: 0 }, nf: { value: new THREE.Vector2(.08, 260) }, seed: { value: 0 } }, vertexShader: 'varying vec2 u; void main() { u = uv; gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: 'varying vec2 u; uniform sampler2D t, d; uniform float ev, night, seed; uniform vec2 nf; void main() { vec3 c = clamp(texture2D(t, u).rgb, 0., 60.); float z = texture2D(d, u).r, far = nf.x * nf.y / (nf.y - z * (nf.y - nf.x)); vec2 q = u - .5; if (night > .5) { float g = dot(c, vec3(.45, .45, .10)); g = pow(g, .75) * 5.2 * exp(-far * .085) / (1. + far * far * .012) * (1. - 1.1 * dot(q, q)); g = far > 90. ? 0. : g; c = vec3(g * 1.5); } else c *= ev; c = (c * (2.51 * c + .03)) / (c * (2.43 * c + .59) + .14); c = pow(clamp(c, 0., 1.), vec3(1. / 2.2)); float n = fract(sin(dot(floor(u * vec2(400., 225.)), vec2(12.98, 78.23)) + seed) * 43758.5) - .5; c += n * (night > .5 ? .09 : .035); c *= 1. - .55 * dot(q, q); gl_FragColor = vec4(clamp(c, 0., 1.), 1.); }' });
  const flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), page = new THREE.Scene(), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), film); quad.frustumCulled = false; page.add(quad); page.matrixWorldAutoUpdate = false;
  function shoot(c, a, clock, { night = false, minutes = stamp(), days = 0 } = {}) {
    eye.position.set(...c.eye); eye.rotation.set(-.05, c.yaw + Math.PI, 0, 'YXZ'); eye.updateMatrixWorld(true); eye.updateProjectionMatrix(); const hid = []; const hide = o => { if (o && o.visible) { o.visible = false; hid.push(o) } }; for (const o of scene.children) if (o === C.hands?.()) hide(o); hide(c.mesh); if (C.mine) C.mine.forEach(hide); hide(C.sign);
    const seen = []; for (const o of deer.all) { const d = Math.hypot(o.x - eye.position.x, o.z - eye.position.z); seen.push([o, o.body.near.visible, o.body.far.visible, o.body.group.visible]); o.body.see(d < 45 ? (d < 14 ? 0 : 1) : 2); o.body.group.updateMatrixWorld(true) }
    const shadows = renderer.shadowMap.needsUpdate; renderer.shadowMap.needsUpdate = false; woods.update(eye, clock, true); const cv = document.createElement('canvas'); cv.width = W; cv.height = H + 22; const x = cv.getContext('2d');
    try {
      if (hdr) { if (!rt) { rt = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples: 4, depthTexture: new THREE.DepthTexture(W, H, THREE.UnsignedIntType) }); out = new THREE.WebGLRenderTarget(W, H, { depthBuffer: false }) } renderer.setRenderTarget(rt); renderer.render(scene, eye); Object.assign(film.uniforms, {}); film.uniforms.t.value = rt.texture; film.uniforms.d.value = rt.depthTexture; film.uniforms.night.value = night ? 1 : 0; film.uniforms.ev.value = woods.uniforms.uDark.value > .5 ? 9 : 1.15; film.uniforms.seed.value = clock % 9; renderer.setRenderTarget(out); renderer.render(page, flat); const px = new Uint8Array(W * H * 4); renderer.readRenderTargetPixels(out, 0, 0, W, H, px); const im = x.createImageData(W, H); for (let j = 0; j < H; j++) im.data.set(px.subarray((H - 1 - j) * W * 4, (H - j) * W * 4), j * W * 4); x.putImageData(im, 0, 0) }
      else { renderer.setRenderTarget(null); renderer.render(scene, eye); if (night) x.filter = 'grayscale(1) brightness(.45) contrast(1.5)'; x.drawImage(renderer.domElement, 0, 0, W, H); x.filter = 'none' }
    } finally { renderer.setRenderTarget(null); renderer.shadowMap.needsUpdate = shadows; for (const o of hid) o.visible = true; for (const [o, n, f, g] of seen) { o.body.near.visible = n; o.body.far.visible = f; o.body.group.visible = g } woods.update(cam, clock, true) }
    x.fillStyle = '#0b0b0a'; x.fillRect(0, H, W, 22); x.fillStyle = '#e8e4d8'; x.font = '600 14px ui-monospace,Menlo,Consolas,monospace'; x.textBaseline = 'middle'; const when = new Date(Date.now() - days * 864e5), text = `${when.getMonth() + 1}/${when.getDate()}  ${clockText(minutes)}`; x.fillText(text, 8, H + 12); x.textAlign = 'right'; x.fillText(`CAM ${C.list.indexOf(c) + 1}${night ? '  NIGHT' : ''}`, W - 8, H + 12);
    const f = a.facts || {}, s = { cam: C.list.indexOf(c), key: a.key, buck: !!a.buck, name: f.name || a.name, points: f.points || 0, coat: f.coat, when: text, spot: c.spot, night, jpg: cv.toDataURL('image/jpeg', .62), seen: false }; F.shots.push(s); while (F.shots.length > KEEP) { const i = F.shots.findIndex(q => q.seen); F.shots.splice(i < 0 ? 0 : i, 1) } keepIt(); C.onpic?.(s, a); return s;
  }
  C.shoot = shoot;

  // ---------- hanging one ----------
  const place = o => { const t = map.near(o.x, o.z, .6).sort((a, b) => Math.hypot(a.x - o.x, a.z - o.z) - Math.hypot(b.x - o.x, b.z - o.z))[0], r = t?.r || o.r || .15, y = map.heightAt(o.x, o.z) + .95, m = new THREE.Mesh(shapes.camera(r), material); m.position.set(o.x, y, o.z); m.rotation.y = o.yaw; m.receiveShadow = true; scene.add(m); m.updateMatrixWorld(true); const c = { ...o, r, mesh: m, eye: [o.x + Math.sin(o.yaw) * (r + .14), y, o.z + Math.cos(o.yaw) * (r + .14)], rest: 0 }; C.list.push(c); return c };
  const store = () => { F.cams = C.list.map(({ x, z, yaw, r, spot }) => ({ x, z, yaw, r, spot })); keepIt() };
  C.put = (t, yaw, spot) => { const c = place({ x: t.x, z: t.z, yaw, r: t.r, spot }); store(); return c }; C.take = c => { scene.remove(c.mesh); c.mesh.geometry.dispose(); C.list = C.list.filter(q => q !== c); store() };
  C.near = (x, z) => C.list.map(c => [Math.hypot(c.x - x, c.z - z), c]).filter(q => q[0] < 1.9 + q[1].r).sort((a, b) => a[0] - b[0])[0]?.[1] || null; C.fresh = c => F.shots.filter(s => !s.seen && s.cam === C.list.indexOf(c)).length;
  for (const o of F.cams || []) if (Number.isFinite(o?.x) && Number.isFinite(o?.z) && Number.isFinite(o?.yaw)) place(o);

  const inView = (c, a) => { const dx = a.x - c.eye[0], dz = a.z - c.eye[2], d = Math.hypot(dx, dz); if (d < 2 || d > 13) return false; return (dx * Math.sin(c.yaw) + dz * Math.cos(c.yaw)) / d > .88 };
  C.update = (dt, me, clock, busy) => { rest -= dt; for (const c of C.list) c.rest -= dt; if ((look -= dt) > 0) return; look = .3; if (busy || rest > 0) return; for (const c of C.list) { if (c.rest > 0) continue; const a = deer.herd.deer.find(a => inView(c, a)); if (!a) continue; rest = 20; c.rest = 45; shoot(c, a, clock); ontake(c, a); return } };

  // ---------- last night ----------
  C.night = clock => {
    const D = deer.herd.deer; C.list.forEach((c, i) => {
      if (F.shots.filter(s => !s.seen && s.cam === i).length >= 3) return; const fx = c.eye[0] + Math.sin(c.yaw) * 6, fz = c.eye[2] + Math.cos(c.yaw) * 6, sign = map.scrapes.concat(map.rubs).some(s => Math.hypot(s.x - fx, s.z - fz) < 9), good = map.trailD(fx, fz) < 3 ? 1 : map.edgeOf(fx, fz) > -5 ? .9 : sign ? .9 : map.zoneAt(fx, fz) === 'bedding' ? .7 : .3, near = D.filter(a => a.home && !a.duel && a.fawn !== 'new' && Math.hypot(a.home.x - fx, a.home.z - fz) < Math.max(90, a.home.r * 1.25)).map(a => [a, (a.buck ? 1 + a.strength * .12 : 1) * (.4 + Math.random()) * (sign && a.buck ? 1.8 : 1)]).sort((p, q) => q[1] - p[1]).map(q => q[0]);
      const n = [.8, .45, .2].filter(p => Math.random() < p * good).length; for (const a of near.slice(0, n)) {
        const m = a.m, was = [a.x, a.z, a.yaw], d = 3.4 + Math.random() * 3, side = (Math.random() - .5) * d * .5, x = c.eye[0] + Math.sin(c.yaw) * d + Math.cos(c.yaw) * side, z = c.eye[2] + Math.cos(c.yaw) * d - Math.sin(c.yaw) * side; if (map.near(x, z, .7).length || map.waterAt(x, z) !== null) continue; const pose = { ...m.pose };
        a.b.stop?.(); m.place(x, z, c.yaw + (Math.random() < .5 ? 0 : Math.PI) + (Math.random() - .5) * 1.2); m.targetSpeed = Math.random() < .55 ? .9 : 0; for (let k = 0; k < 14; k++) m.update(1 / 30); a.body.U.uLit.value = .8; a.body.group.updateMatrixWorld(true); const hour = Math.random() < .7; shoot(c, a, clock, { night: hour, minutes: hour ? 1200 + Math.floor(Math.random() * 560) : 380 + Math.floor(Math.random() * 60), days: 1 }); m.place(...was); m.targetSpeed = 0; Object.assign(m.pose, pose); m.update(1 / 60); a.trace = null; a.lastStep = null;
      }
    });
  };
  C.clear = () => { rest = 3 }; C.material = material; return C;
}
