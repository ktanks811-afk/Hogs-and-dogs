// The deer calls in the hunter's hands: which one is up, the hand or hands on it, what it plays, and what the deer make of it.
//   const calls = createCalls({ $, renderer, scene, cam, gun, deer, sound, life, me, say, yards, wayOf, wind, onhold })
//     life: career.js (what is owned)     wind() -> [x, z]     onhold(): called before a call comes up, so aiming stops
//   calls.toggle(on)   the panel, and with it the call in the hand      calls.pick('grunt')   calls.play(n or pattern id)   calls.next()   calls.on
//   calls.ready()      after a hunt starts: fetches what is owned, so the first call is not late       calls.update(dt) each frame, before gun.update
// Sounds and patterns are call-sound.js (real recordings: their credits have to show in the game, here and on the Trophies screen). Models are guns/calls/<id>.json.
// Who answers which call is CALLS in deer-society.js. How a hand takes hold is take() in hunter-motion.js; GRIP below is in each model's own space (metres, call along +Z).
import * as THREE from 'three';
import { CallSound, PLAYS, CREDITS, breath, bout } from './call-sound.js'; import { openModel } from './woods-mesh.js'; import { Spring } from './hunter-motion.js'; import { item } from './career.js'; import { hencall, PUSH } from './turkey-call.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z), { clamp, damp, smoothstep } = THREE.MathUtils, ease = (a, b, x) => smoothstep(x, a, b);
export const ORDER = ['hencall', 'grunt', 'can', 'wheeze', 'antlers'];
const CREDIT = { hyelp: 'hen', hcluck: 'cluck', hcut: 'hen', hgob: 'tom', contact: 'buck', tending: 'buck', roar: 'buck', doe: 'doe', fawn: 'fawn', bleat: 'bleat', estrus: 'bleat', spar: 'antlers', fight: 'antlers', threat: 'wheeze', snort: 'alarm' };
const SHORT = { hyelp: 'Any time. A hen calling', hcluck: 'Soft. When he is close', hcut: 'Loud. Carries farthest', hgob: 'Stirs up a boss bird', contact: 'Any time. One soft grunt', tending: 'The rut. A buck behind a doe', roar: 'Rut only. Scares most deer', doe: 'Any time. Calls does and bucks', fawn: 'Brings does in', bleat: 'Any time. Calms deer', estrus: 'The rut. Brings bucks in', spar: 'Fall. Two bucks testing', fight: 'The rut. Carries farthest', threat: 'Rut only. For big bucks', snort: 'Settles deer you spooked' };
const SECS = { hyelp: 2.5, hcluck: 2.6, hcut: 4.5, hgob: 1.3, contact: .5, tending: 4.1, roar: 2.4, doe: 2.2, fawn: 2.6, bleat: 1.3, estrus: 6, spar: 6, fight: 6.6, threat: 4.2, snort: .7 };
export const credit = k => { const c = CREDITS[k]; return `${c.what}: ${c.by}, ${c.license}` };

// distance to a tube, box or beam, so the fingers close on it
const tube = (r, z0, z1) => p => Math.max(Math.hypot(p.x, p.y) - r, z0 - p.z, p.z - z1), oval = (rx, ry, y0, z0, z1) => p => { const y = p.y - y0, k = Math.hypot(p.x / rx, y / ry) || 1e-6; return Math.max(Math.hypot(p.x, y) * (1 - 1 / k), z0 - p.z, p.z - z1) };
const GRIP = {
  hencall: { D: V(0, 1, .10), N: V(-1, 0, 0), at: V(.0205, -.004, .046), pre: {}, solid: p => Math.max(Math.abs(p.x) - .0175, Math.abs(p.y) - .0150, -p.z, p.z - .096) },
  grunt: { D: V(-.74, .06, .67), N: V(.16, .98, -.08), at: V(.004, -.0200, .088), pre: {}, solid: tube(.0185, 0, .16) },
  wheeze: { D: V(-.80, .04, .60), N: V(.14, .98, -.06), at: V(.004, -.0235, .068), pre: {}, solid: oval(.026, .019, -.004, 0, .125) },
  can: { D: V(0, 1, .10), N: V(-1, 0, 0), at: V(.0335, -.004, .034), pre: {}, solid: tube(.0325, 0, .069) } };
function shed(beam, burr, left) {      // a fist round the beam just above the burr, thumb up
  const B = beam.slice(0, 5).map(b => V(b[0], b[1], left ? -b[2] : b[2])), a = B[0], d = B[1].clone().sub(a).normalize(), c = a.clone().addScaledVector(d, .052), N = V(1, 0, 0), t = V(0, 0, 0), s = V(0, 0, 0); N.addScaledVector(d, -N.dot(d)).normalize(); const D = N.clone().cross(d).normalize(); if (D.z * (left ? -1 : 1) < 0) D.negate();
  const solid = p => { let m = 9; for (let i = 0; i < B.length - 1; i++) { s.subVectors(B[i + 1], B[i]); const u = clamp(t.subVectors(p, B[i]).dot(s) / s.lengthSq(), 0, 1); m = Math.min(m, t.copy(B[i]).addScaledVector(s, u).distanceTo(p)) } return m - burr * .92 }; return { D, N, at: c.addScaledVector(N, -burr * .98), pre: {}, solid };
}

export function createCalls({ $, renderer, scene, cam, gun, deer, turkeys, sound, life, me, say, yards, wayOf, wind, onhold }) {
  const voice = new CallSound('./sounds/calls/', Object.values(PLAYS).flat().flatMap(p => p.clips?.map(c => c[1]) || ['bleat'])), props = {}, loading = {}, C = { on: false, id: life.owns('grunt') ? 'grunt' : 'hencall', playing: null, props, voice }, mine = () => ORDER.filter(id => life.owns(id)); let up = null, t = 0, told = 0, lastHm = null, wait = 0;

  // ---------- the models ----------
  const load = id => loading[id] ||= (id === 'hencall' ? Promise.resolve({ scene: hencall() }) : openModel(`guns/calls/${id}.json`)).then(async f => {
    const o = f.scene.getObjectByName('rifle') || f.scene, n = k => o.getObjectByName(k), group = new THREE.Group(), P = { id, group, o, n, extras: o.userData, t: 0, p: 0 }; o.traverse(m => { if (m.isMesh) for (const k of ['map', 'normalMap']) if (m.material[k]) m.material[k].anisotropy = 4 });
    const morph = m => m.isMesh ? m : m.children.find(q => q.isMesh);
    if (id === 'antlers') { P.sides = ['right', 'left'].map((k, i) => { const g = new THREE.Group(); g.add(n(k)); group.add(g); return g }); P.gap = new Spring(5.5, .3); P.twist = new Spring(3.2, .35); P.roll = new Spring(4.2, .3); P.gap.x = 1; P.tool = { group, both: true, Right: { node: P.sides[0], grip: shed(P.extras.beam, P.extras.burr, false) }, Left: { node: P.sides[1], grip: shed(P.extras.beam, P.extras.burr, true) } } }
    else { group.add(o); P.tool = { group, Left: { node: o, grip: GRIP[id] } }; if (id === 'grunt') { P.hose = morph(n('hose')); P.reed = morph(n('reed')); P.bend = new Spring(2.6, .3); P.slide = new Spring(4, .8); P.slide.x = -.02 } if (id === 'can') { P.fall = 0; P.rest = n('weight').position.z } }
    props[id] = P; await renderer.compileAsync(group, cam, scene).catch(() => { }); return P;
  }).catch(e => { delete loading[id]; console.warn('call', id, e.message) });
  C.ready = () => { voice.preload(); if (sound.ctx) voice.unlock(sound.ctx); mine().reduce((p, id) => p.then(() => load(id)), Promise.resolve()) };

  // ---------- where the call is, in the hunter's own space: +Z ahead, +X left ----------
  function pose(P, dt) {
    const hm = gun.hm, e = hm.eye, G = P.group, T = C.playing, s = T ? t - T.at : 0; P.t += dt; let br = 0, kind = ''; if (T?.play.notes && s >= 0) [br, kind] = breath(T.play.notes, s); P.p = br; const lips = damp(P.lips || 0, T ? 1 : 0, T ? 11 : 5, dt), idle = Math.sin(P.t * 1.3) * .0025; P.lips = lips;
    if (P.id === 'grunt' || P.id === 'wheeze') {      // from the chest up to the mouth, just under the picture, and out ahead
      const w = P.id === 'wheeze'; G.position.set(e.x + (w ? .012 : .020) * (1 - lips) + .004, e.y - (w ? .125 : .150) + (w ? .035 : .055) * lips + idle, e.z + (w ? .30 : .20) - (w ? .135 : .10) * lips); G.rotation.set((w ? -.10 : -.05) + .16 * lips - .03 * br, (w ? .30 : .26) * (1 - lips) + .05, (w ? -.1 : -.05) + .02 * Math.sin(P.t * 1.1), 'YXZ');
      if (P.id === 'grunt') { P.bend.x += (.12 + .5 * br - P.bend.x) * (1 - Math.exp(-dt * 14)); P.hose.morphTargetInfluences[0] = P.bend.x + (br > .02 ? Math.sin(P.t * 71) * .012 * br : 0); if (P.reed?.morphTargetInfluences) P.reed.morphTargetInfluences[0] = br > .02 ? br * (.5 + .5 * Math.sin(P.t * 190)) : 0; P.slide.x += (([-.02, 0, .02][T?.play.tone ?? 0]) - P.slide.x) * (1 - Math.exp(-dt * 12)); P.n('slide').position.z = .100 + P.slide.x }
    } else if (P.id === 'hencall') {      // the thumb works the pin, one push a note
      const q = T?.play.pushes.some(k => s > k - .05 && s < k + .11); P.push = damp(P.push || 0, q ? 1 : 0, q ? 38 : 26, dt); P.n('pin').position.z = PUSH.top - PUSH.travel * P.push; G.position.set(e.x + .100, e.y - .150 + .012 * lips + idle, e.z + .35); G.rotation.set(-.10 + .05 * P.push, .12, .16 + .03 * P.push, 'YXZ'); P.o.rotation.x = Math.PI / 2; P.o.position.y = .035;
    } else if (P.id === 'can') {      // tipped over, the weight slides and pushes the air through the reed
      const tip = T?.play.tips.some(q => s > q - .22 && s < q + 1.35), a = P.a = damp(P.a ?? .28, tip ? -2.35 : .28, tip ? 9 : 5, dt), over = -Math.cos(a) > .15; P.fall = clamp(P.fall + dt * (over ? 1 / 1.0 : -3), 0, 1); P.n('weight').position.z = P.rest - P.extras.travel * P.fall; G.position.set(e.x + .085, e.y - .150 + idle, e.z + .36); G.rotation.set(0, 0, a, 'YXZ'); P.o.rotation.x = Math.PI / 2; P.o.position.y = .035;
    } else {      // two sheds, held at the burr, tines towards each other
      G.position.set(e.x, e.y - .30 + .05 * lips + idle, e.z + .47); const hits = T?.hits; while (hits && P.k < hits.length && hits[P.k][0] <= s) { const [, what, k] = hits[P.k++]; if (what === 'clash') { P.gap.x = Math.min(P.gap.x, .3); P.gap.v = -5 - 9 * k; P.twist.v += (Math.random() - .5) * 9 * k; P.roll.v += (Math.random() - .5) * 7 * k } else { P.twist.v += (Math.random() - .5) * 5 * k; P.roll.v += (Math.random() - .5) * 5 * k; P.gap.v += (Math.random() - .4) * 1.6 * k } }
      P.open = damp(P.open ?? 1, T ? .16 : 1, T ? 6 : 3, dt); const g = P.gap.step(dt), tw = P.twist.step(dt), ro = P.roll.step(dt), w = P.open + g * .8; P.sides.forEach((m, i) => { const k = i ? 1 : -1; m.position.set(k * (.215 + .085 * w), .02 + k * tw * .05, k * ro * .035 + .02 * k); m.rotation.set(tw * .20, (i ? Math.PI - .12 : .12) + ro * .16, -.42 + tw * .10, 'YXZ') });
    }
  }
  function hold(id) { const P = props[id]; if (!P) { load(id); return } if (up === P && gun.hm === lastHm && gun.hm.tool === P.tool && !P.tool.gone) return; if (gun.hm !== lastHm) { for (const k in props) for (const s of ['Left', 'Right']) if (props[k].tool[s]) delete props[k].tool[s].g; lastHm = gun.hm } P.lips = 0; pose(P, 0); if (gun.hold(P.tool)) up = P }

  // ---------- playing one ----------
  C.play = which => {
    if (!C.on || C.playing || !props[C.id] || up?.id !== C.id || !life.owns(C.id)) return false; const L = PLAYS[C.id], play = typeof which === 'number' ? L[which] : L.find(p => p.id === which); if (!play) return false; if (sound.ctx) voice.unlock(sound.ctx);
    const lead = C.id === 'antlers' ? .32 : .34, P = up, secs = SECS[play.id]; P.k = 0; C.playing = { play, at: t + lead, until: t + lead + secs, hits: play.hits && bout(play.hits) }; if (voice.ctx) { const T = voice.ctx.currentTime + lead; if (play.clips) for (const [s, n, rate, gain] of play.clips) voice.say(n, { gain, rate, at: T + s }); else for (const s of play.tips) voice.say('bleat', { gain: .85, at: T + s + .16 }) }
    $('callby').textContent = `Recorded by ${CREDITS[CREDIT[play.id]].by}, ${CREDITS[CREDIT[play.id]].license}`; marks(); heard(play, lead + secs); return true;
  };
  function heard(play, secs) {
    const from = { x: me.x, z: me.z }, got = []; let done = false; const herd = play.turkey ? turkeys : deer, r = herd.called({ id: play.id, ...from, secs, wind: wind(), high: !!me.stand }, (a, act) => { got.push([a, act]); if (done) tell(a, act) }), rank = { run: 0, off: 1, come: 2, gobble: 2.5, look: 3 };
    const him = a => a.noun ? a.noun.toLowerCase() : a.fawn ? 'fawn' : a.buck ? 'buck' : 'doe', where = a => `${yards(Math.hypot(a.x - me.x, a.z - me.z))} yards ${wayOf(a.x - me.x, a.z - me.z)}`; let best = 9; const tell = (a, act) => { if (rank[act] >= best && !(act === 'come' && best === 3)) return; best = rank[act]; told = 0; say(act === 'gobble' ? `A ${him(a)} answered, ${where(a)}` : act === 'come' ? `A ${him(a)} is coming, ${where(a)}` : act === 'look' ? `A ${him(a)} heard you, ${where(a)}` : act === 'run' ? `That scared a ${him(a)} off` : `A ${him(a)} did not like that, ${where(a)}`, 4.2) };
    wait = secs + 1.2; C.then = () => { done = true; if (got.length) { const g = got.sort((p, q) => (rank[p[1]] === 2 ? -1 : rank[p[1]]) - (rank[q[1]] === 2 ? -1 : rank[q[1]]))[0]; tell(...g) } if (r.over) setTimeout(() => say('You are calling too much. Let the woods go quiet.', 4), got.length ? 3200 : 0); else if (!got.length) told = 3.2 };
  }

  // ---------- the panel ----------
  const btn = (text, small, fn) => { const b = document.createElement('button'); b.append(text); if (small) { const s = document.createElement('small'); s.textContent = small; b.append(s) } b.onclick = fn; return b }; let tabs = [], pats = [];
  function fill() { const L = mine(); if (!L.includes(C.id)) C.id = L[0]; tabs = L.map(id => { const b = document.createElement('button'), i = document.createElement('img'); i.src = `img/${id}.jpg`; i.alt = ''; b.append(i); b.title = item(id).name; b.setAttribute('aria-label', item(id).name); b.dataset.id = id; b.onclick = () => C.pick(id); return b }); $('calltabs').replaceChildren(...tabs); $('calltabs').hidden = L.length < 2; pats = PLAYS[C.id].map((p, i) => { const b = btn(p.name, SHORT[p.id], () => { C.play(i) }); if (!i) b.dataset.first = ''; return b }); $('callpats').replaceChildren(...pats); marks() }
  function marks() { for (const b of tabs) b.setAttribute('aria-pressed', b.dataset.id === C.id); PLAYS[C.id].forEach((p, i) => { const on = C.playing?.play === p; pats[i]?.toggleAttribute('data-on', on); pats[i]?.setAttribute('aria-disabled', !!C.playing && !on) }) }
  const quiet = () => { voice.hush(); C.playing = null };
  C.pick = id => { if (!life.owns(id) || id === C.id && C.on) return; if (C.playing) quiet(); C.id = id; $('callby').textContent = ''; fill(); if (C.on) hold(id) };
  C.next = () => { const L = mine(); C.pick(L[(L.indexOf(C.id) + 1) % L.length]) };
  C.toggle = (on = !C.on) => { if (on === C.on || on && !mine().length) return; C.on = on; $('calls').hidden = !on; $('callby').textContent = ''; $('callbtn').setAttribute('aria-pressed', on); if (on) { onhold?.(); C.ready(); fill() } else { if (C.playing && t < C.playing.at) C.then = null; quiet(); marks(); gun.hold(null); up = null } };
  C.refresh = () => { $('callbtn').hidden = !mine().length; if (C.on) fill() };
  C.update = dt => { t += dt; if (gun.hm && gun.hm !== lastHm) up = null; if (C.on && (!up || up.id !== C.id)) hold(C.id); const P = gun.hm?.tool && (up || Object.values(props).find(q => q.tool === gun.hm.tool)); if (P) { pose(P, dt); P.group.updateMatrixWorld(true) } if (C.playing && t > C.playing.until) { C.playing = null; marks() } if (C.then && (wait -= dt) <= 0) { const f = C.then; C.then = null; f() } if (told && (told -= dt) <= 0) { told = 0; say('No answer. Give it a minute before you call again.', 3) } };
  return C;
}
// every recording the calls use, for the Trophies screen
export const credits = () => Object.values(CREDITS).map(c => ({ text: `${c.what}: ${c.by}, ${c.at.replace(/^posted /, '')}, ${c.license}`, url: c.url }));
