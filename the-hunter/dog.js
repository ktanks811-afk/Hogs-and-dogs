// The hunter's dog in the hunt: it heels, waits, trails a wounded deer, bays hogs, fetches ducks and a training dummy, and learns from all of it. The looks and the walk are dog-body.js; the screen where it is named and raised is kennel.js.
//   const hound = createDog({ $, scene, map, deer, ducks, turkeys, gun, woods, sound, me, save, keepIt, missions, say, yards, wayOf, playing, busy, focus, setAim })
//   await hound.begin()      when a hunt starts: fetches the dog that comes along       hound.update(dt, on)   each frame, before deer.dress()      hound.on   is a dog out here
//   hound.order('trail' | 'hogs' | 'fetch' | 'dummy' | 'stay' | 'come' | 'pet' | 'treat')      hound.panel(on)   the list of orders      hound.act()   the order that fits the moment
// Kept in save.kennel: { dogs: [{ id, name, breed, coat, sex, xp: { nose, grit, fetch }, bond, did }], along: id or null }. The dog can not be hit or hurt.
import * as THREE from 'three';
import { DogPen, Dog, BREEDS } from './dog-body.js'; import { DeerSociety } from './deer-society.js'; import { CABIN } from './woods-plan.js';

const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), rnd = (a, b) => a + (b - a) * Math.random();
// ---------- raising it ----------
export const SKILLS = { nose: ['Nose', 'Trails faster and loses the trail less'], grit: ['Grit', 'Holds a hog at bay for longer'], fetch: ['Fetch', 'Runs and swims faster with a bird'] }, STEPS = [0, 60, 160, 320, 560], ADULT = 400;
export const level = xp => { let l = 1; while (l < 5 && (xp || 0) >= STEPS[l]) l++; return l }, learned = d => Object.values(d.xp).reduce((s, v) => s + v, 0), grown = d => clamp(learned(d) / ADULT, 0, 1), age = d => { const g = grown(d); return g < .35 ? 'Pup' : g < 1 ? 'Young dog' : 'Grown dog' };
export const bondWord = b => b < 20 ? 'Just met' : b < 45 ? 'Getting along' : b < 75 ? 'Good partners' : 'Inseparable';
export const newDog = (breed, coat, sex, name) => ({ id: Date.now().toString(36), name, breed, coat, sex, xp: { nose: 0, grit: 0, fetch: 0, [BREEDS[breed].best]: 60 }, bond: 0, did: {} });      // a breed starts one level ahead in what it was bred for, and learns it faster
export function tidyKennel(k) { const dogs = (Array.isArray(k?.dogs) ? k.dogs : []).filter(d => d && BREEDS[d.breed] && d.id).slice(0, 3).map(d => ({ id: String(d.id), name: String(d.name || 'Dog').slice(0, 14), breed: d.breed, coat: BREEDS[d.breed].coats[d.coat] ? d.coat : Object.keys(BREEDS[d.breed].coats)[0], sex: d.sex === 'girl' ? 'girl' : 'boy', xp: Object.fromEntries(Object.keys(SKILLS).map(s => [s, Math.max(0, +d.xp?.[s] || 0)])), bond: clamp(+d.bond || 0, 0, 100), did: d.did && typeof d.did === 'object' ? d.did : {} })); return { dogs, along: dogs.some(d => d.id === k?.along) ? k.along : null } }

const CSS = `#dogbar{position:absolute;right:max(14px,var(--sr));top:calc(max(10px,var(--st)) + 54px);display:flex;gap:8px}#dogdo{background:var(--orange);color:var(--deep)}#hud[data-aim] #dogbar{opacity:0;pointer-events:none}
#dogpan{position:absolute;left:max(14px,var(--sl));bottom:max(12px,var(--sb));width:clamp(286px,37cqw,380px);display:grid;grid-template-columns:1fr 1fr;gap:5px;outline:none}#dogpan p{grid-column:1/-1;margin:0;padding:7px 11px;border-radius:8px;background:var(--cream);color:var(--deep);font-size:15px;line-height:1.2;font-weight:600}#dogpan button{padding:5px 11px;text-align:left;font-size:16px;line-height:1.08}#dogpan small{display:block;font-size:14px;font-weight:500;color:var(--dim);line-height:1.12;margin-top:1px}#dogpan [aria-disabled=true]{opacity:.62}#dogpan .shut{grid-column:1/-1;text-align:center}
#hud[data-aim] #dogpan,#hud:has(#calls:not([hidden])) #dogbar,#hud:has(#packed:not([hidden])) #dogbar{display:none}#hud:has(#dogpan:not([hidden])) :is(#act,#shop,#godoor,#doghouse,#jchip,#down,#hint,#read,#wind,#dogbar){display:none}
#game[data-pad] #dogbtn::after{content:"\\25C0";display:inline-block;min-width:24px;height:24px;margin-left:9px;border-radius:12px;background:var(--cream);color:var(--deep);font:700 12px/24px system-ui,sans-serif;text-align:center;vertical-align:middle}`;

export function createDog({ $, scene, map, deer, ducks, turkeys, gun, woods, sound, me, save, keepIt, missions, say, yards, wayOf, playing, busy, focus, setAim }) {
  const K = save.kennel = tidyKennel(save.kennel), pen = new DogPen(), herd = deer.herd, V = new THREE.Vector3(), H = { on: false, dog: null, who: null, x: 0, z: 0, house: null, mode: 'heel', job: null, get along() { return K.dogs.find(d => d.id === K.along) || null } };
  let D = null, A = null, want = null, look = null, pose = 'stand', still = 0, tired = 0, seen = null, delay = 0, talk = 0, puff = 0, scent = 40, lag = 0, stuck = 0, sense = 0, fresh = true, today = {}, last = { x: 0, z: 0 }, T = 0, cap = null;
  const dist = (p, q) => Math.hypot(p.x - q.x, p.z - q.z), lvl = s => level(H.who.xp[s]), he = () => H.who.sex === 'girl' ? 'she' : 'he', his = () => H.who.sex === 'girl' ? 'her' : 'his', noun = a => (a.noun || (a.fawn ? 'Fawn' : a.buck ? 'Buck' : 'Doe')).toLowerCase(), at = a => a.down && a.mark || a;

  // ---------- what a dog says ----------
  const pitch = () => (H.who.breed === 'cur' ? 1.08 : H.who.breed === 'lab' ? .97 : 1) * (1 + .38 * (1 - H.dog.grown)) * rnd(.97, 1.03), voice = (k, gain = 1) => { if (sound.on) sound.play(k, { x: D.x, y: map.heightAt(D.x, D.z) + .5, z: D.z }, { gain, rate: pitch() }) };
  const bark = (long, gain = 1) => { D.bark(long ? .8 : 1); voice(H.who.breed === 'hound' ? long ? 'houndbay' : 'houndbark' : 'dogbark', gain); talk = long ? 2.6 : .9; for (const a of herd.deer) if (!(a.fleeing > 0) && !a.struck && dist(a, D) < 45) a.wary = Math.max(a.wary || 0, .5) };

  // ---------- learning ----------
  function gain(skill, n, bond = 0) {
    const d = H.who, was = level(d.xp[skill]), old = age(d); d.xp[skill] += Math.round(n * (BREEDS[d.breed].best === skill ? 1.5 : 1)); d.bond = clamp(d.bond + bond, 0, 100); keepIt(); H.onlearn?.(d); const l = level(d.xp[skill]);
    if (l > was) setTimeout(() => { if (H.who === d && playing()) say(`${d.name}'s ${SKILLS[skill][0].toLowerCase()} is now level ${l}`, 3.6) }, 4200); else if (age(d) !== old) setTimeout(() => { if (H.who === d && playing()) say(`${d.name} is growing up: ${age(d).toLowerCase()} now`, 3.6) }, 4200);
  }
  const did = k => { H.who.did[k] = (H.who.did[k] || 0) + 1; missions.emit('dog', { what: k }) };

  // ---------- getting about ----------
  const inCamp = (x, z) => { const c = Math.cos(map.camp.a), s = Math.sin(map.camp.a), dx = x - map.camp.x, dz = z - map.camp.z; return [dx * c - dz * s, dx * s + dz * c] }, W = CABIN.w / 2 + .3, rooms = () => [[-W, W, -CABIN.d / 2 - .3, CABIN.d / 2 + CABIN.porch + .45], [-W - 1, -CABIN.w / 2, -.9, .4], [CABIN.wood[0] - .5, CABIN.wood[0] + .5, CABIN.wood[1] - 1.7, CABIN.wood[1] + 1.7], ...H.walls], round = [{ x: map.camp.fire[0], z: map.camp.fire[1], r: .95 }, ...map.stumps.map(s => ({ x: s.x, z: s.z, r: s.r + .22 })), ...map.stands.filter(s => s.kind === 'house').map(s => ({ x: s.x, z: s.z, r: 1.75 }))]; H.walls = [];
  // the nearest free place, so a dog is never inside a wall
  function free(x, z) {
    if (map.campD(x, z) < 3) { let [u, v] = inCamp(x, z); for (const [a, b, c, d] of rooms()) if (u > a && u < b && v > c && v < d) { const m = [u - a, b - u, v - c, d - v], k = m.indexOf(Math.min(...m)); if (k === 0) u = a; else if (k === 1) u = b; else if (k === 2) v = c; else v = d;[x, z] = map.camp.at(u, v) } }
    for (const h of round) { const dx = x - h.x, dz = z - h.z, d = Math.hypot(dx, dz); if (d < h.r) { x = h.x + dx / (d || 1) * h.r; z = h.z + dz / (d || 1) * h.r } }
    for (const b of map.blocks || []) { const c = Math.cos(b.a), s = Math.sin(b.a), dx = x - b.x, dz = z - b.z, u = dx * c - dz * s, v = dx * s + dz * c, w = b.w + .3 - Math.abs(u), d = b.d + .3 - Math.abs(v); if (w <= 0 || d <= 0) continue; const U = w < d ? Math.sign(u || 1) * (b.w + .3) : u, Z = w < d ? v : Math.sign(v || 1) * (b.d + .3); x = b.x + U * c + Z * s; z = b.z - U * s + Z * c } return [x, z];
  }
  const shut = (x, z) => { const p = free(x, z); return Math.hypot(p[0] - x, p[1] - z) > .02 }, way = (to, L) => { const o = DeerSociety.prototype.clearWay.call(herd, A, to, L), far = Math.min(L, D.m.speed > 3 ? 5 : 2.4), bad = y => [.45, 1].some(k => shut(D.x + Math.cos(y) * far * k, D.z - Math.sin(y) * far * k)); if (!bad(to + o)) return o; const s = Math.sign(A.bias || o) || 1; for (const k of [.4, .8, 1.2, 1.6, 2.1, 2.7]) for (const q of [s, -s]) if (!bad(to + q * k)) return q * k; return o };
  const go = (x, z, speed = 2, near = .6, chase = 0) => { want = { x, z, speed, near, chase }; look = null }, halt = p => { want = null; look = p || null }, stand = p => { pose = p };
  function place(x, z, yaw) { [x, z] = free(x, z); for (let i = 0; i < 20; i++) { const a = i * 2.4, l = i * .25, X = x + Math.cos(a) * l, Z = z + Math.sin(a) * l; if (!map.near(X, Z, .5).length && !shut(X, Z)) { x = X; z = Z; break } } D.place(x, z, yaw); want = null; A.bias = 0; stuck = 0; lag = 0 }
  const beside = (l = -1.25, f = 1.7) => { const c = Math.cos(me.yaw), s = Math.sin(me.yaw); return [me.x + c * l - s * f, me.z - s * l - c * f] };
  function steer(dt) {
    const m = D.m, up = m.legs.LH.fold < .04 && m.pose.dropH < .10; if (m.plan) return; if (!want) { let e = 0; if (look && !D.down) { e = wrap(Math.atan2(-(look.z - D.z), look.x - D.x) - m.yaw); if (Math.abs(e) < .22) e = 0 } m.targetSpeed = e ? Math.abs(e) > .9 ? .5 : .28 : 0; m.turn = e ? clamp(e * 2, -1, 1) : 0; lag = 0 }
    else {
      const dx = want.x - D.x, dz = want.z - D.z, L = Math.hypot(dx, dz); if (L < want.near + m.speed * .12) { want = null; m.targetSpeed = 0; m.turn = 0 } else if (!up) m.targetSpeed = 0; else {
        const a = Math.atan2(-dz, dx), wet = D.depth(D.x, D.z), swim = (1.25 + .16 * lvl('fetch')) * (H.who.breed === 'lab' ? 1.2 : 1) * (.8 + .2 * D.grown); if ((sense -= dt) <= 0) { sense = m.speed > 3 ? .08 : .15; A.bias = D.deep ? 0 : way(a, L) } const e = wrap(a + A.bias - m.yaw), slow = Math.abs(e) > 1.3 ? .35 : Math.abs(e) > .7 ? .62 : 1; m.turn = clamp(e * 2.6, -1, 1); m.targetSpeed = Math.min(want.speed * (want.speed > 2.2 ? Math.max(.5, slow) : slow), Math.max(.6, Math.sqrt(3.4 * Math.max(0, L - want.near * .5)) + want.chase), D.deep ? swim : wet > .12 ? 3.2 : 99);
        const c = Math.cos(m.yaw), s = -Math.sin(m.yaw); if (!D.deep && m.speed > .55) { const run = m.speed > 2.4, far = run ? m.speed + 2 : 1.7; for (let d = run ? 1.8 : .9; d < far; d += .16) { const h = map.logAt(D.x + c * d, D.z + s * d); if (h > .08) { m.jump(h + .08, d + .12); break } } }
        lag += dt; if (lag > 2.5) { if (Math.hypot(D.x - last.x, D.z - last.z) < .5) { A.bias = rnd(1.2, 2) * (Math.random() < .5 ? 1 : -1); sense = .9; if (++stuck > 3 && !D.body.inView && !A.inView) place(want.x, want.z, m.yaw) } else stuck = 0; last = { x: D.x, z: D.z }; lag = 0 }
      }
    }
    if (want && m.state === 'ground' && m.speed > .8 && m.targetSpeed > m.speed + .4) m.v += Math.min(3.2, m.targetSpeed - m.speed) * dt / m.size;      // a dog gets going faster than a deer its size
    // trunks, walls and the hunter's legs are solid
    const z0 = m.size, c = Math.cos(m.yaw), s = -Math.sin(m.yaw); for (const [d, r] of [[.42 * z0, .17], [-.25 * z0, .18]]) { const x = D.x + c * d, z = D.z + s * d; for (const t of A.near || []) { const R = t.r + r * z0, ax = x - t.x, az = z - t.z, l = Math.hypot(ax, az); if (l < R && l > .001) { const k = Math.min(R - l, (.35 + m.speed * .6) * dt) / l; m.x += ax * k / z0; m.z += az * k / z0 } } const p = free(x, z), px = p[0] - x, pz = p[1] - z, pl = Math.hypot(px, pz); if (pl > 0) { const k = Math.min(1, (1 + m.speed * 1.4) * dt / pl); m.x += px * k / z0; m.z += pz * k / z0 } }
    if (!me.stand) { const ax = D.x - me.x, az = D.z - me.z, l = Math.hypot(ax, az); if (l < .55 && l > .001 && m.state === 'ground') { const k = Math.min(.55 - l, 2 * dt) / l; m.x += ax * k / z0; m.z += az * k / z0 } }
  }

  // ---------- by your side ----------
  function heel(dt) {
    const d = dist(D, me); if (me.stand) { const s = me.stand, a = (s.x * 7 + s.z * 3) % 6.28, x = s.x + Math.cos(a) * 2.6, z = s.z + Math.sin(a) * 2.6; if (Math.hypot(D.x - x, D.z - z) > 1.6) { go(x, z, 3, .8); stand('stand'); still = 0 } else { still += dt; halt(); stand(still > 2 ? 'lie' : 'stand') } return }
    const walks = me.v > .3, [x, z] = beside(-1.5, walks ? 3.9 : 3.1), off = Math.hypot(D.x - x, D.z - z), aim = gun.aim && gun.out; if (aim && d < 9) { if (want) halt(); still += dt; stand(still > 1.5 ? 'sit' : 'stand'); return }      // steady while you aim
    if (me.v > .3 ? off > .5 : d > 5.2 || d < .7) { go(x, z, clamp(me.v + (off - .5) * 1.1, .7, d > 12 ? 8.5 : 6.5), .3, walks ? me.v : 0); stand(d > 14 ? 'eager' : 'stand'); if (off > 1.2 || me.v > .3) still = 0 }
    else { if (!want || off < .6) want = null; still += dt; if (still < 2.2) { stand('stand'); if (still > .5) look = { x: D.x - Math.sin(me.yaw) * 9, z: D.z - Math.cos(me.yaw) * 9 } } else { look = null; stand(still > 75 ? 'nap' : still > 28 ? 'lie' : 'sit') } }
  }
  // a good nose finds animals before you see them: only on the wind, and not too often
  function wind(dt) {
    if ((scent -= dt) > 0 || H.mode !== 'heel' || H.job || me.v > 2.6) return; scent = 2.5; const w = gun.wind(), l = Math.hypot(...w) || 1, far = 26 + 13 * lvl('nose'); let best = null, q = far; for (const a of herd.deer) { if (a.fleeing > 0) continue; const d = dist(a, D), up = -((a.x - D.x) * w[0] + (a.z - D.z) * w[1]) / (l * (d || 1)); if (d > 14 && d < q && up > .35) { q = d; best = a } }
    if (!best || Math.random() > .3 + .1 * lvl('nose')) return; scent = 80; H.job = { kind: 'point', t: 0, a: best }; stand('eager'); halt(best); voice('dogwhine', .7); say(`${H.who.name} smells something to the ${wayOf(best.x - me.x, best.z - me.z)}`, 3.6); H.onpoint?.(best);
  }

  // ---------- its work ----------
  const hurt = a => a.struck && !a.tagged && (a.down || a.struck.run || Object.values(a.m.lame || {}).some(Boolean)), quarry = () => { const L = deer.all.filter(hurt); return L.sort((a, b) => dist(at(a), me) - dist(at(b), me))[0] || null }, gobbler = () => { const g = turkeys.nearest(me); return g && !g.bird.tagged ? g : null };
  const hog = () => herd.deer.filter(a => a.wild === 'hog' && !a.struck && dist(a, me) < 130).sort((a, b) => dist(a, me) - dist(b, me) + (a.sex === 'young' ? 30 : 0) - (b.sex === 'young' ? 30 : 0))[0] || null, downed = () => ducks.fallen || [], bird = () => downed().filter(b => (b.state === 'dead' || b.state === 'fall') && !b.held && Math.hypot(b.x - me.x, b.z - me.z) > (me.stand ? 5 : 3.4)).sort((a, b) => dist(a, D) - dist(b, D))[0] || null;
  // every hurt animal leaves a trail; the dog follows it nose down just as the animal ran
  function leave() { for (const a of deer.all) { if (!a.struck || a.tagged) continue; const S = a.spoor ||= [], p = at(a), l = S[S.length - 1]; if (!l || Math.hypot(p.x - l[0], p.z - l[1]) > 1.8) { S.push([p.x, p.z]); if (S.length > 500) S.shift() } } }
  const spook = r => { for (const a of herd.deer) if (!a.struck && !a.wild && !(a.fleeing > 0) && dist(a, D) < r) herd.alarm(a, { x: D.x, z: D.z }) };
  const finish = (text, secs = 4) => { const a = H.job?.a; H.job = null; if (H.mode === 'job') H.mode = 'heel'; still = 0; stand('stand'); if (a) letGo(a); if (text) say(text, secs) };
  const letGo = a => { if (a.bayed && !a.down) { a.bayed = false; a.fleeing = 0; if (herd.deer.includes(a)) herd.alarm(a, D) } a.bayed = false };
  function* held(a) {      // an animal at bay: it turns with the dog, blows, and makes a rush now and then
    a.doing = 'At bay'; yield* a.calm(); let rush = rnd(2, 4); while (a.bayed) { a.fleeing = 3; yield* a.face({ get x() { return D.x }, get z() { return D.z } }, .3); a.b.pose('look', 8); const s = rnd(.3, .8); yield s; if ((rush -= s) < 0 && a.wild) { rush = rnd(2.5, 5); a.b.say('snort', { gain: .9 }); a.held = true; a.m.targetSpeed = 1.6; a.m.turn = 0; yield .38; a.m.targetSpeed = 0; a.held = false; if (H.job) H.job.back = .5 } }
  }
  const bay = a => { a.bayed = true; const s = held(a); a.live(s); a.bayLife = s; a.fleeing = 3 }, baying = a => a.bayed && a.life === a.bayLife;
  function circle(J, a, dt, r) {      // round it goes, always facing in, out of reach
    J.turn = (J.turn || 0) - dt; if (J.turn <= 0) { J.turn = rnd(1.6, 3.2); J.arc = (J.arc ?? Math.atan2(D.z - a.z, D.x - a.x)) + rnd(.5, 1.1) * (J.dir ||= Math.random() < .5 ? 1 : -1); if (Math.random() < .25) J.dir *= -1 } J.back = Math.max(0, (J.back || 0) - dt); const R = r + (J.back ? 1.2 : 0), x = a.x + Math.cos(J.arc) * R, z = a.z + Math.sin(J.arc) * R, off = Math.hypot(D.x - x, D.z - z);
    if (off > .7) { go(x, z, J.back ? 3.4 : off > 4 ? 6 : 1.9, .3); stand('eager') } else { halt(a); stand('bay') } if (talk <= 0 && dist(D, a) < r + 2.5) { bark(Math.random() < .3, .9); talk = rnd(.45, 1.1) }
  }
  const WORK = {
    point(J, dt) { J.t += dt; halt(J.a); stand('eager'); if (J.t > 4 || me.v > 1.2) finish() },
    trail(J, dt) {
      const a = J.a, S = a.spoor, n = H.who.name, p = at(a), far = dist(D, me); if (a.tagged) { gain('nose', J.found ? 6 : 0, 2); return finish() }
      if (J.found) { const near = dist(me, p) < 7, l = dist(me, p) || 1; J.by ||= { x: p.x + (me.x - p.x) / l * 1.5, z: p.z + (me.z - p.z) / l * 1.5 }; if (dist(D, J.by) > .45 && (J.out = (J.out || 0) + dt) < 6) { go(J.by.x, J.by.z, 1.8, .3); stand('eager') } else { halt(near ? me : p); stand(near ? 'sit' : 'bay'); if (!near && talk <= 0) { bark(true); talk = rnd(1.6, 3.4) } } return }
      const left = a.down ? 0 : Infinity; if (!a.down && !a.struck.run && dist(D, a) < 11 && !(J.quit > T)) {      // hurt, but on its feet: the dog stops it, so the hunter can end it
        if (!J.bay) { J.bay = 30 + 14 * lvl('grit'); J.arc = undefined; bay(a); say(`${n} has the ${noun(a)} at bay. Finish it cleanly.`, 4.5); if (!a.dogXP) { a.dogXP = 1; gain('nose', 50, 4); did('bayed') } } }
      if (J.bay) { if (a.down || a.struck.run || !baying(a)) { if (a.down) return found(J, a); J.bay = 0; J.quit = T + 6; a.bayed = false } else { circle(J, a, dt, 3.4); if ((J.bay -= dt) <= 0 || dist(me, a) < 5) { J.bay = 0; J.quit = T + 14; letGo(a); say(`The ${noun(a)} broke away. ${n} is back on the trail.`, 3.5) } return } }
      if (J.i === undefined) { let b = 0, q = 1e9; S.forEach((c, i) => { const l = Math.hypot(c[0] - D.x, c[1] - D.z); if (l < q) { q = l; b = i } }); J.i = b; J.long = 0 }
      if (far > 32 && !me.stand) { halt(me); stand('stand'); J.wait = (J.wait || 0) + dt; if (J.wait > 3 && talk <= 0) { bark(); talk = 4 } return } J.wait = 0;
      if (J.lost > 0) { J.lost -= dt; if (!want) { const t = rnd(0, 6.28); go(J.at[0] + Math.cos(t) * 3.5, J.at[1] + Math.sin(t) * 3.5, 1.6, .5) } stand('sniff'); if (J.lost <= 0) { voice('dogwhine', .6); want = null } return }
      const c = S[J.i]; if (!c) { if (a.down) return found(J, a); halt(); return } const l = Math.hypot(c[0] - D.x, c[1] - D.z); if (a.down && dist(D, p) < 3) return found(J, a); if (l < 1 + D.m.speed * .2) { if (J.i < S.length - 1) { J.i++; J.long += 1.8; if (Math.random() < .034 - .006 * lvl('nose')) { J.lost = rnd(3, 5.5) - .4 * lvl('nose'); J.at = c; if (!J.told) { J.told = 1; say(`${n} lost the trail. Give ${H.who.sex === 'girl' ? 'her' : 'him'} a moment.`, 3.4) } } } else if (a.down) return found(J, a) }
      const v = l > 8 ? 5.5 : 2.6 + .36 * lvl('nose'); go(c[0], c[1], v, .5); stand(l > 8 ? 'eager' : 'sniff'); if (l < 4 && talk <= 0 && Math.random() < dt * .16) bark(true, .8);
    },
    hogs(J, dt) {
      const a = J.a, n = H.who.name, d = dist(D, a); if (a.down) { if (J.won && !a.dogTag) { a.dogTag = 1; gain('grit', 25, 3) } return finish() } if (!herd.deer.includes(a)) return finish(); if (dist(D, me) > 170) return finish(`${n} gave up the chase and is coming back.`);
      if (J.bay) { if (!baying(a)) { a.bayed = false; J.bay = 0; if (a.struck) { J.kind = 'trail'; J.i = undefined; J.quit = T + 4; return } J.tries = (J.tries || 0) + 1; if (J.tries > 2) return finish(`The ${noun(a)} got away from ${n}.`); return } circle(J, a, dt, 2.3); if ((J.bay -= dt) <= 0 || dist(me, a) < 3.5) { J.bay = 0; finish(`The ${noun(a)} broke and ran. ${n} is coming back.`) } return }
      J.t = (J.t || 0) + dt; if (J.t > 45) return finish(`${n} could not catch up with it.`); const v = 6.2 + .4 * lvl('grit') + 1.6 * D.grown; go(a.x, a.z, d > 25 ? v : Math.max(v, 9.4), 1.6, 7); stand('eager'); if (d < 30 && talk <= 0) bark(false, .9); if (d < 15 && !J.up) { J.up = 1; herd.alarm(a, D); a.fleeing = 3 }
      if (J.up && d < 3.6) { J.bay = 26 + 14 * lvl('grit'); J.arc = undefined; bay(a); if (!J.won) { J.won = 1; gain('grit', 25, 3); did('bayed') } say(`${n} has a ${noun(a)} at bay, ${yards(dist(a, me))} yards ${wayOf(a.x - me.x, a.z - me.z)}`, 4.5) } else if (J.up) a.fleeing = Math.max(a.fleeing, 2);
    },
    fetch(J, dt) {
      const b = J.b, n = H.who.name, home = me.stand ? 3 : 1.5; if (J.dummy ? !cap : !downed().includes(b)) { D.name === 'carry' && voice('dogwhine', .4); if (J.got) { gain('fetch', J.fun ? 0 : J.dummy ? 4 : 14, 2); did(J.dummy ? 'dummy' : 'fetched') } return finish() } if (b.state === 'fall') { halt(b); stand('eager'); return }
      if (!J.got) { const l = dist(D, b); go(b.x, b.z, 5 + .5 * lvl('fetch') + D.grown, .2); stand(D.deep ? 'swim' : 'eager'); if (l < .5 + .3 * D.size) { J.got = 1; b.held = true; b.wet = false; stand('carry'); voice('dogwhine', .3) } return }
      D.mouth(V); b.x = V.x; b.y = V.y - .03; b.z = V.z; b.yaw = D.yaw + 1.57; if (J.dummy) cap.mesh.position.set(b.x, b.y, b.z), cap.mesh.rotation.set(0, b.yaw, 0); const d = dist(D, me); stand('carry');
      if (d < home + .5) { halt(me); if (J.dummy) { if (d < 2.2 || (J.sat = (J.sat || 0) + dt) > .8) { scene.remove(cap.mesh); cap = null; say(`Good ${H.who.sex}, ${n}`, 2) } } else if (me.stand) { b.held = false; b.y = deer.ground(b.x, b.z) + .02; gain('fetch', 14, 2); did('fetched'); finish(`${n} laid the duck by your stand`) } } else go(me.x, me.z, 3.6 + .35 * lvl('fetch'), home);
    },
    pet(J, dt) { const d = dist(D, me); J.t += dt; if (d > 2.3 && !J.on) { const [x, z] = beside(-.35, 1.9); go(x, z, clamp(d, 1.2, 6), .3); if (!want || J.t > 7) J.on = 1; stand('eager'); return } if (!J.on || J.on === 1) { J.on = 2; J.t = 0; voice('dogwhine', .5) } halt(me); stand('sit'); if (J.t < 1.1) { const k = Math.min(1, dt * 5), up = Math.atan2(map.heightAt(D.x, D.z) + .5 * D.size + .15 - me.eye, d); me.yaw += wrap(Math.atan2(-(D.x - me.x), -(D.z - me.z)) - me.yaw) * k; me.pitch += (up + .1 - me.pitch) * k } if (J.t > 3.4) finish() },
  };
  function found(J, a) { J.found = 1; want = null; const n = H.who.name, long = Math.round((J.long || 0) * 1.09); say(`${n} found the ${noun(a)}${long > 12 ? ` after ${long} yards` : ''}, ${yards(dist(at(a), me))} yards ${wayOf(at(a).x - me.x, at(a).z - me.z)}`, 5); bark(true); if (!a.dogXP) { a.dogXP = 1; gain('nose', a.turkey ? 14 : 24 + Math.min(36, (J.long || 0) * .4), 4); did('trailed') } }

  // ---------- orders ----------
  const ready = {
    trail: () => quarry() || gobbler() ? '' : 'Nothing wounded to look for', hogs: () => !herd.deer.some(a => a.wild === 'hog') ? 'No hogs live here' : hog() ? '' : 'No hogs close enough', fetch: () => bird() ? '' : 'No duck down',
    dummy: () => me.stand ? 'Not from up here' : cap && H.job?.dummy ? 'Already thrown' : '', pet: () => me.stand ? 'Not from up here' : '', treat: () => today.treat ? 'One a hunt is plenty' : dist(D, me) > 25 ? 'Too far away' : '', stay: () => '', come: () => '',
  };
  H.order = what => {
    if (!H.on || !playing()) return; const no = ready[what](); if (no) return say(no, 2.4); const n = H.who.name, start = J => { if (H.job) finish(); H.mode = 'job'; H.job = J; delay = clamp(.7 - H.who.bond * .006, .1, .7); still = 0; want = null; if (dist(D, me) > 12 && sound.on) sound.play('whistle', { x: me.x, y: me.eye, z: me.z }, { gain: .5 }) }; if (H.job?.got && what !== 'come') { if (H.job.dummy) { scene.remove(cap.mesh); cap = null } else H.job.b.held = false }
    if (what === 'trail') { const a = quarry(), g = !a && gobbler(); if (g) g.bird.spoor = [[g.x, g.z]], Object.assign(g.bird, { mark: { x: g.x, z: g.z }, down: true }); start({ kind: 'trail', a: a || g.bird }); say(`${n}, find it!`, 2) } else if (what === 'hogs') { start({ kind: 'hogs', a: hog() }); say(`${n}, get 'em!`, 2) } else if (what === 'fetch') { start({ kind: 'fetch', b: bird() }); say(`${n}, fetch!`, 2) }
    else if (what === 'dummy') toss(start); else if (what === 'pet') { start({ kind: 'pet', t: 0 }); if ((today.pets = (today.pets || 0) + 1) < 4) { H.who.bond = clamp(H.who.bond + 2, 0, 100); keepIt() } say([`${n} leans into your hand`, `${n} is glad to be with you`, `You scratch ${n} behind the ears`][today.pets % 3], 3) }
    else if (what === 'treat') { today.treat = 1; H.who.bond = clamp(H.who.bond + 5, 0, 100); keepIt(); start({ kind: 'pet', t: 0 }); say(`${n} takes the treat and looks for another`, 3) }
    else if (what === 'stay') { if (H.job) finish(); H.mode = 'stay'; halt(); still = 0; say(`${n}, stay`, 1.8) } else { const J = H.job; if (J?.got) { J.sat = 0 } else { if (J) finish(); H.mode = 'heel' } still = 0; say(`${n}, come!`, 1.8); if (sound.on) sound.play('whistle', { x: me.x, y: me.eye, z: me.z }, { gain: .5 }) }
  };
  // the training dummy: thrown where you look, floats, and comes back
  function toss(start) {
    if (cap && dist(cap, me) < 45) return start({ kind: 'fetch', b: cap, dummy: 1 }), say(`${H.who.name}, fetch!`, 1.8); if (cap) scene.remove(cap.mesh);
    const mesh = new THREE.Mesh(new THREE.CapsuleGeometry(.032, .20, 4, 10).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xe8611c, roughness: .8 })), s = Math.sin(me.yaw), c = Math.cos(me.yaw); mesh.receiveShadow = true; cap = { mesh, x: me.x - s * .5 + c * .25, y: me.eye - .15, z: me.z - c * .5 - s * .25, vx: -s * 13, vz: -c * 13, vy: 4.5 + 5 * clamp(me.pitch, -.3, .8), state: 'fall', yaw: me.yaw }; scene.add(mesh); start({ kind: 'fetch', b: cap, dummy: 1 }); today.throws = (today.throws || 0) + 1; say(`${H.who.name}, fetch!`, 1.8); H.job.fun = today.throws > 5;
  }
  function fly(dt) { const b = cap; if (!b || b.state !== 'fall') return; b.vy -= 9.8 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; for (const t of map.near(b.x, b.z, .4)) if (Math.hypot(b.x - t.x, b.z - t.z) < t.r + .05) { b.vx *= -.25; b.vz *= -.25; b.x += b.vx * dt * 2; b.z += b.vz * dt * 2 } const w = map.waterAt(b.x, b.z), g = Math.max(deer.ground(b.x, b.z) + .035, w ?? -99); if (b.y <= g) { if (w === null && b.vy < -1.6) { b.vy *= -.3; b.vx *= .5; b.vz *= .5 } else { b.state = 'dead'; if (w !== null) { woods.ripple(b.x, b.z, 1); sound.on && sound.play('splash', { x: b.x, y: g, z: b.z }, {}) } } b.y = g } b.mesh.position.set(b.x, b.y, b.z); b.mesh.rotation.set(b.state === 'fall' ? b.y * 5 : 0, b.yaw, 0) }

  // ---------- buttons ----------
  const el = (tag, id, props = {}) => Object.assign(document.createElement(tag), id ? { id } : {}, props), style = el('style', '', { textContent: CSS }); document.head.append(style); const hud = $('hud'), bar = el('div', 'dogbar', { hidden: true }), act = el('button', 'dogdo', { hidden: true }), btn = el('button', 'dogbtn'), pan = el('section', 'dogpan', { hidden: true, tabIndex: -1 }); pan.dataset.screen = ''; pan.setAttribute('aria-label', 'What your dog should do'); btn.setAttribute('aria-haspopup', 'true'); bar.append(act, btn); hud.append(bar, pan);
  const best = () => H.job && H.job.kind !== 'point' && H.job.kind !== 'pet' ? ['come', `Call ${H.who.name} back`] : !ready.fetch() ? ['fetch', `Fetch the duck`] : !ready.trail() && (() => { const a = quarry(), g = gobbler(), p = a ? at(a) : g; return Math.hypot(p.x - me.x, p.z - me.z) > 14 })() ? ['trail', 'Start the trail'] : (() => { const a = hog(); return a && dist(a, me) < 85 && !ready.hogs() })() ? ['hogs', 'Go after the hogs'] : H.mode === 'stay' ? ['come', `Call ${H.who.name}`] : null;
  let now = null, tick = 0; H.act = () => { if (now) { H.order(now[0]); tick = 0 } };
  H.panel = (on = pan.hidden) => {
    if (on === !pan.hidden) return; if (on && (!H.on || !playing() || busy())) return; if (on) {
      setAim(false); $('calls').hidden || $('callbtn').click(); const d = H.who, p = el('p', '', { textContent: `${d.name}. ${H.job && WORDS[H.job.kind] || (H.mode === 'stay' ? 'Staying put' : 'By your side')}. ${bondWord(d.bond)}.` });
      const rows = [['trail', 'Start the trail', 'Follow a wounded animal'], ['hogs', 'Go after hogs', 'Hold one at bay for you'], ['fetch', 'Fetch the duck', 'On land or water'], ['dummy', 'Throw the dummy', 'Practice for fetching'], H.mode === 'stay' ? ['come', 'Come', 'Back to your side'] : ['stay', 'Stay', 'Wait right here'], ...(H.job ? [['come', 'Come back', 'Leave it and return']] : []), ['pet', `Pet ${d.name}`, 'Good dogs earn it'], ['treat', 'Give a treat', 'You two get closer']].filter(r => r[0] !== 'hogs' || ready.hogs() !== 'No hogs live here').filter(r => r[0] !== 'fetch' || ducks.fallen);
      pan.replaceChildren(p, ...rows.map(([k, a, b], i) => { const e = el('button', '', { textContent: a }), no = ready[k](); e.append(el('small', '', { textContent: no || b })); e.setAttribute('aria-disabled', !!no); if (!i) e.dataset.first = ''; e.onclick = () => { if (no) return say(no, 2); H.panel(false); H.order(k) }; return e }), (() => { const e = el('button', '', { textContent: 'Close', className: 'shut' }); e.dataset.back = ''; e.onclick = () => H.panel(false); return e })());
    } pan.hidden = !on; on ? pan.focus({ preventScroll: true }) : focus();
  };
  const WORDS = { trail: 'On the trail', hogs: 'After hogs', fetch: 'Fetching', pet: 'Enjoying it', point: 'Smells something' };
  btn.onclick = () => H.panel(); act.onclick = () => { H.act(); focus() };
  addEventListener('keydown', e => { if (!H.on || !playing() || busy() || e.repeat || /INPUT|SELECT/.test(e.target.tagName)) return; if (e.code === 'KeyT') H.panel(); else if (e.code === 'KeyH') H.act(); else if (e.code === 'Escape' && !pan.hidden) H.panel(false) });

  // ---------- a hunt ----------
  H.begin = async (again = false) => {
    const d = H.along, key = d && `${d.breed} ${d.coat} ${Math.round(grown(d) * 20)}`; if (fresh || !again) today = {}; fresh = false; if (H.key !== key) { if (D) { scene.remove(D.group); D.dispose(); deer.extra.length = 0; D = H.dog = null } H.key = key; if (d) try { await pen.load([d.breed]); await pen.coat(d.breed, d.coat); D = H.dog = new Dog(pen, { breed: d.breed, coat: d.coat, grown: Math.round(grown(d) * 20) / 20, ground: deer.ground, water: (x, z) => map.waterAt(x, z) }); scene.add(D.group); D.group.traverse(o => { if (o.isMesh) o.frustumCulled = false }); A = { get x() { return D.x }, get z() { return D.z }, get yaw() { return D.yaw }, m: D.m, body: D.body, near: [], bias: 0, dist: 0, every: 1 }; deer.extra[0] = A } catch (e) { console.warn('dog', e.message); H.key = null } }
    H.who = d; H.on = !!(d && D); H.job = null; H.mode = 'heel'; bar.hidden = !H.on; H.panel(false); if (H.on) { btn.textContent = d.name; put() }
  };
  const put = () => { const [x, z] = beside(-1.4, 3.2); place(x, z, me.yaw + Math.PI / 2); seen = { x: me.x, z: me.z } };
  H.update = (dt, on) => {
    if (!D) return; const out = !!H.who && !('guide' in $('hud').dataset); if (out !== H.on) { H.on = out; bar.hidden = !out; H.panel(false); if (H.job) finish(); H.mode = 'heel'; if (out) put() }      // the dog stays home while the guide walks a new hunter through
    deer.extra.length = 0; if (!H.on || !on) { D.group.visible = false; if (!pan.hidden) H.panel(false); return } deer.extra[0] = A; T += dt; if (dt <= 0) return; leave(); fly(dt); const m = D.m, d = dist(D, me);
    if (seen && Math.hypot(me.x - seen.x, me.z - seen.z) > 12 && !(H.mode === 'stay')) { if (H.job) finish(); put() } seen = { x: me.x, z: me.z }; if (H.mode === 'heel' && !H.job && (d > 95 || d > 55 && !A.inView)) put();      // you went somewhere by the map, or it was left far behind
    talk -= dt; if (delay > 0) { delay -= dt; halt(H.job?.b || me); stand('eager') } else if (H.job) WORK[H.job.kind](H.job, dt); else if (H.mode === 'stay') { still += dt; halt(); stand(still > 40 ? 'lie' : still > 1 ? 'sit' : 'stand') } else { heel(dt); wind(dt) } if (H.job && /trail|hogs|fetch/.test(H.job.kind)) spook(H.job.kind === 'trail' ? 9 : 14);
    D.pose(D.deep && pose !== 'carry' ? 'swim' : want && /^(sit|lie|nap|bay)$/.test(pose) ? 'stand' : pose); steer(dt); tired = clamp(tired + (m.speed > 3 ? dt / 14 : m.speed > 1.6 ? dt / 60 : -dt / 22), 0, 1); D.pant = clamp(tired * 1.6 - .25, 0, 1); const glad = H.job?.kind === 'pet' || H.job?.found || cap; D.wag += ((glad ? 1 : H.job?.kind === 'hogs' ? .45 : D.name === 'eager' ? .8 : D.name === 'lie' || D.name === 'nap' ? .03 : D.name === 'sit' ? .25 + .003 * H.who.bond : .34 + .004 * H.who.bond) - D.wag) * Math.min(1, dt * 3);
    const wet = D.deep; D.update(Math.min(dt, .05)); if (D.wet > .9 && !D.deep && D.depth(D.x, D.z) < .02 && (H.shook ||= 0) < T && !H.job?.got) { H.shook = T + 30; D.shake(); D.wet = .3; voice('dogshake', .8); for (let i = 0; i < 40; i++) gun.fx.spawn(5, D.x, deer.ground(D.x, D.z) + .35, D.z, rnd(-2.2, 2.2), rnd(.2, 2.2), rnd(-2.2, 2.2), { life: .7, size: .018, color: [.5, .53, .54] }) } if (map.waterAt(D.x, D.z) !== null && m.speed > .4 && (H.ring = (H.ring || 0) - dt) < 0) { H.ring = .3; woods.ripple(D.x, D.z, wet ? 1 : .6) }
    if ((puff -= dt) < 0 && D.pant > .4 && d < 7 && !want) { puff = 2.2; voice('dogpant', .8 * D.pant) } H.x = D.x; H.z = D.z;
    if ((tick -= dt) < 0) { tick = .35; const b = busy() ? null : best(), k = b?.join(); if (k !== now?.join()) { now = b; act.hidden = !b; if (b) act.textContent = b[1] } }
  };
  H.chart = canvas => { if (!H.on) return; const c = canvas.getContext('2d'), x = (D.x + 250) * 2, y = (D.z + 250) * 2; c.beginPath(); c.arc(x, y, 9, 0, 7); c.fillStyle = '#f3dfae'; c.strokeStyle = '#2b1a10'; c.lineWidth = 4; c.fill(); c.stroke(); c.font = '700 24px "Zilla Slab",serif'; c.textAlign = 'left'; c.textBaseline = 'middle'; c.lineWidth = 6; c.strokeStyle = '#f3dfae'; c.strokeText(H.who.name, x + 14, y); c.fillStyle = '#2b1a10'; c.fillText(H.who.name, x + 14, y) };
  Object.defineProperty(H, 'body', { get: () => A }); H.pen = pen; H.K = K; H.free = free; return H;
}
