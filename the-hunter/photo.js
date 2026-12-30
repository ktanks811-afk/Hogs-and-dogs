// The trophy photo: a picture of the animal on the card, taken from a good spot beside it, with its score printed underneath, to save or share.
//   const photo = createPhoto({ $, renderer, scene, cam, woods, map, view, hide, full, clock, about })
//   photo.of = a             the animal on the card      photo.open()  photo.close()  photo.on
// It costs two frames of drawing when Photo is tapped and nothing otherwise. Nothing is stored: the picture is gone when the screen closes, unless the player saves it.
import * as THREE from 'three';
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), SHAPE = 1.5;
export function createPhoto({ $, renderer, scene, cam, woods, map, view, hide, full, clock, about, back }) {
  const eye = new THREE.PerspectiveCamera(36, 1.5, .08, cam.far), P = { of: null, on: false }, img = $('ppic'), say = $('psay'), save = $('psave'), share = $('pshare'); let file = null, url = '', turn = 0; eye.userData.baseFov = 56;
  const apple = /iP(hone|ad|od)/.test(navigator.userAgent) || navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;

  // where the whole animal is, and how much room it needs in the picture
  const at = b => new THREE.Vector3().setFromMatrixPosition(b.matrixWorld), turned = b => b.getWorldQuaternion(new THREE.Quaternion());
  function bounds(a) {
    const B = a.body.bone, pts = Object.values(B).map(at); if (a.facts.points) { const q = turned(B.head), k = a.body.size || 1; for (const z of [-.24, .24]) pts.push(new THREE.Vector3(.08, .44, z).multiplyScalar(k).applyQuaternion(q).add(at(B.head))) }
    const mid = new THREE.Box3().setFromPoints(pts).getCenter(new THREE.Vector3()); return { mid, r: Math.max(.35, pts.reduce((m, p) => Math.max(m, p.distanceTo(mid)), 0) + .08) };
  }
  // A downed deer lies with its face and rack in the leaves. For the picture its head is held up and turned to the camera, the way a hunter would do it; `lift` gives back what puts it down again.
  function lift(a, way) {
    const B = a.body.bone, names = ['neck1', 'neck2', 'neck3', 'head']; if (a.wild || a.turkey || !names.every(n => B[n]) || !B.chest) return () => { }; const old = names.map(n => B[n].quaternion.clone()), qc = turned(B.chest), nose = new THREE.Vector3(1, 0, 0).applyQuaternion(qc), run = Math.atan2(nose.x, nose.z), by = clamp(Math.atan2(Math.sin(way - run), Math.cos(way - run)), -1.05, 1.05), yaw = run + by - Math.PI / 2, up = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), .06));
    names.forEach((n, i) => { const b = B[n], q = qc.clone().slerp(up, [.4, .75, 1, 1][i]); b.quaternion.copy(turned(b.parent).invert().multiply(q)); b.updateMatrixWorld(true) });
    return () => { names.forEach((n, i) => B[n].quaternion.copy(old[i])); a.body.group.updateMatrixWorld(true) };
  }
  // where to stand: off the head end, low, with no trunk, branch or rise of ground in the way and the sun behind the camera if it can be. Sets the camera and lifts the head
  function spot(a) {
    a.body.group.updateMatrixWorld(true); const half = Math.tan(eye.fov * Math.PI / 360), reach = r => clamp(r / (half * SHAPE) * 1.02 + r * .25, 1.2, 6), stand = (t, mid, far) => { const x = mid.x + Math.sin(t) * far, z = mid.z + Math.cos(t) * far; return [x, Math.max(map.heightAt(x, z) + .7, mid.y + far * .26), z] };
    const { mid, r } = bounds(a), far = reach(r), head = at(a.body.bone.head), ahead = Math.atan2(head.x - mid.x, head.z - mid.z), sun = woods.look.sunAt, L = [];
    for (let i = 0; i < 24; i++) { const t = i / 24 * Math.PI * 2, [x, y, z] = stand(t, mid, far), off = Math.abs(Math.atan2(Math.sin(t - ahead), Math.cos(t - ahead))); let bad = map.near(x, z, 1.3).length * 1.2;
      for (let k = 1; k <= 6; k++) { const f = k / 6, sx = mid.x + (x - mid.x) * f, sz = mid.z + (z - mid.z) * f; if (map.near(sx, sz, .45).length) bad += 3; const over = map.heightAt(sx, sz) + .3 - (mid.y + (y - mid.y) * f); if (f > .3 && over > 0) bad += over * 4 }
      L.push([bad + Math.abs(off - .9) * 1.1 + (sun ? -.35 * (sun.x * Math.sin(t) + sun.z * Math.cos(t)) / (sun.length() || 1) : 0), t]) }
    L.sort((p, q) => p[0] - q[0]); const good = []; for (const q of L) if (q[0] < L[0][0] + 2.2 && good.every(g => Math.cos(g[1] - q[1]) < .72)) good.push(q); const t = good[turn % good.length][1], drop = lift(a, t), b = bounds(a), d = reach(b.r); eye.position.set(...stand(t, b.mid, d)); eye.lookAt(b.mid); eye.near = Math.max(.08, d * .38); eye.updateProjectionMatrix(); return drop;      // twigs right in front of the lens are left out
  }
  function shoot(a) {
    const W = view.W / view.H; eye.fov = 36; eye.aspect = W; if (W < SHAPE) eye.fov = Math.atan(Math.tan(Math.PI / 10) * SHAPE / W) * 360 / Math.PI; eye.updateProjectionMatrix();
    const off = hide().filter(o => o?.visible), cv = document.createElement('canvas'), x = cv.getContext('2d'), sh = renderer.shadowMap.needsUpdate, t = clock(); let drop = null;
    try {
      drop = spot(a); eye.updateMatrixWorld(true);
      for (const o of off) o.visible = false; full(true); a.body.see(0); renderer.shadowMap.needsUpdate = false; woods.push(0, eye.position.x, map.heightAt(eye.position.x, eye.position.z), eye.position.z, 1.1); woods.update(eye, t, true); woods.look.jump?.(); woods.look.render(scene, eye, 0);
      const c = renderer.domElement, w = Math.min(c.width, c.height * SHAPE), h = w / SHAPE; cv.width = Math.round(clamp(w, 1080, 1800)); const ph = Math.round(cv.width / SHAPE), bar = Math.round(cv.width * .13); cv.height = ph + bar; x.imageSmoothingQuality = 'high'; x.drawImage(c, (c.width - w) / 2, (c.height - h) / 2, w, h, 0, 0, cv.width, ph); label(x, cv.width, ph, bar, a.facts)
    } finally { drop?.(); for (const o of off) o.visible = true; full(false); renderer.shadowMap.needsUpdate = sh; woods.update(cam, t, true); woods.look.jump?.(); woods.look.render(scene, cam, 0) }
    return cv;
  }
  // the strip under the picture: the rating, what it is, its measures, and where and when
  function label(x, W, y, h, f) {
    const A = about(f), font = (w, s) => { x.font = `${w} ${Math.round(h * s)}px "Zilla Slab",Rockwell,Georgia,serif` }, fit = (t, w, s, room) => { font(w, s); while (x.measureText(t).width > room && s > .1) font(w, s -= .01) }, m = h * .22; x.fillStyle = '#f1e4c6'; x.fillRect(0, y, W, h); x.textBaseline = 'alphabetic';
    x.fillStyle = /Record|Trophy/.test(f.tier) ? '#b83f00' : '#2b1a10'; font(700, .62); x.fillText(f.rating, m, y + h * .6); const w = x.measureText(f.rating).width; font(700, .2); x.fillText(f.tier, m, y + h * .86); const left = m + Math.max(w, x.measureText(f.tier).width) + h * .28;
    x.textAlign = 'right'; x.fillStyle = '#2b1a10'; font(700, .26); x.fillText('THE HUNTER', W - m, y + h * .4); const side = x.measureText('THE HUNTER').width; x.fillStyle = '#6d4a2c'; fit(A.when, 500, .19, W * .36); x.fillText(A.when, W - m, y + h * .72); const room = W - m - Math.max(side, x.measureText(A.when).width) - h * .2 - left;
    x.textAlign = 'left'; x.fillStyle = '#2b1a10'; fit(A.name, 700, .34, room); x.fillText(A.name, left, y + h * .42); x.fillStyle = '#5a3b22'; fit(A.line, 600, .22, room); x.fillText(A.line, left, y + h * .74);
  }
  async function take() {
    const a = P.of; if (!a) return; file = null; save.disabled = share.disabled = true; say.textContent = ''; let cv; try { cv = shoot(a) } catch (e) { console.error('photo', e); say.textContent = 'The picture did not come out. Tap Another angle.'; return }
    const blob = await new Promise(r => cv.toBlob(r, 'image/jpeg', .92)); if (!P.on) return; if (!blob) { say.textContent = 'The picture did not come out. Tap Another angle.'; return }
    URL.revokeObjectURL(url); img.src = url = URL.createObjectURL(blob); img.alt = `${about(a.facts).name}, rated ${a.facts.rating}`; file = new File([blob], `the-hunter-${about(a.facts).name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${a.facts.rating}.jpg`, { type: 'image/jpeg' });
    let can = false; try { can = !!navigator.canShare?.({ files: [file] }) } catch { } share.hidden = !can; save.hidden = can && apple; share.textContent = can && apple ? 'Save or share' : 'Share'; save.disabled = share.disabled = false; (can ? share : save).focus({ preventScroll: true });
    if (can && apple) say.textContent = 'Tap Save or share, then Save Image to keep it in Photos.';      // iPhone: the share sheet is the way into Photos
  }
  P.open = () => { if (!P.of) return; turn = 0; P.on = true; $('photo').hidden = false; return take() };
  P.close = () => { P.on = false; $('photo').hidden = true; img.removeAttribute('src'); URL.revokeObjectURL(url); url = ''; file = null; back?.() };
  save.onclick = () => { if (!file) return; const l = document.createElement('a'); l.href = url; l.download = file.name; document.body.append(l); l.click(); l.remove(); say.textContent = 'Saved to your downloads.' };
  share.onclick = async () => { if (!file) return; try { await navigator.share({ files: [file] }) } catch (e) { if (e.name !== 'AbortError') { save.hidden = false; say.textContent = 'Sharing did not open. Hold a finger on the picture to save it.' } } };
  $('pturn').onclick = () => { turn++; take() }; $('pback').onclick = P.close; addEventListener('keydown', e => { if (P.on && e.code === 'Escape') P.close() }); return P;
}
