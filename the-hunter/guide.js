// The guided first hunt: Walt, an old hunter from camp, walks a new player to their first deer and teaches the game on the way. One small card, one thing at a time.
//   const G = createGuide({ $, save, keepIt, pad, touch, outdoors, map, woods, deer, gun, calls, breaks, me, cam, view, yards, camp, go, setSky, playing, travel, restart })
//   G.offer()      a brand-new hunter was just made: the next hunt in the woods is guided       G.toggle()   start it again, or end it (the hunter's card on the setup screen)
//   G.prepare()    before a hunt starts: a calm, clear morning before the rut                    G.began()    once it has started
//   G.person(p)    deer are a little slower to notice a guided hunter                            G.update(dt) each frame of the hunt     G.on
// Everything it teaches is the real game: the deer is one of the herd (DOE) that is led to the right place, its tracks are laid along the road, the wind is held, and any animal that is tagged counts.
// Kept in save.guide: { on, step, was, done }. was: the weather the player had picked. Texts and steps are STEPS below.
import * as THREE from 'three';
import { WEATHERS } from './weather.js';

const DOE = 'a', WIND = .5;      // .5: blows from the green field to the shooting house and on, away from the deer
const REACH = { rifle: 40, glassless: 32, pump12: 28, close: 17 };      // metres from the stand to where the deer feeds, by what the hunter carries
const CSS = `#guide{position:absolute;left:max(14px,var(--sl));top:calc(max(10px,var(--st)) + 46px);width:min(43cqw,370px);min-height:70px;display:grid;grid-template-columns:52px minmax(0,1fr);gap:0 10px;align-items:start;background:var(--cream);color:var(--deep);border-radius:10px;padding:8px 10px 9px 9px;pointer-events:none}#guide img{width:52px;height:52px;border-radius:7px;object-fit:cover;object-position:50% 20%;display:block}
#guide b{display:block;font-size:14px;line-height:1.15;color:#6d4a2c}#guide p{margin:1px 0 0;font-size:16px;font-weight:600;line-height:1.2}#guide button{position:absolute;right:0;top:-8px;pointer-events:auto;min-height:44px;padding:0 12px;background:none;color:#8a3a00;font-size:15px}
#gway{display:flex;align-items:center;gap:7px;margin-top:5px;font-weight:700;font-size:15px;color:#9c3600;font-variant-numeric:tabular-nums}#gway i{width:0;height:0;border:7px solid transparent;border-top:0;border-bottom:15px solid #d95a00}
#gmark{position:absolute;left:0;top:0;border:3px solid var(--orange);border-radius:50%;box-shadow:0 0 0 1.5px #2b1a1099,inset 0 0 0 1.5px #2b1a1099;pointer-events:none}
#hud[data-guide] :is(#jchip,#hint,#won,#track){display:none}#hud[data-guide]:not([data-scope],[data-film]) #say{left:auto;right:max(14px,var(--sr));top:calc(max(10px,var(--st)) + 56px);transform:none;max-width:calc(57cqw - 48px);text-align:right}#hud[data-guide] #wind{top:calc(max(10px,var(--st)) + 160px)}#hud[data-guide]:has(#packed:not([hidden])) #guide p,#hud[data-guide]:has(#calls:not([hidden])) #guide img{display:none}#hud[data-guide]:has(#packed:not([hidden])) #guide{display:none}
#hud[data-guide]:has(#calls:not([hidden])) #guide{top:max(10px,var(--st));width:min(30cqw,250px);grid-template-columns:minmax(0,1fr)}#hud[data-guide]:has(#calls:not([hidden])) #where{visibility:hidden}
#hud[data-guide][data-aim] #guide{top:max(12px,var(--st));width:min(calc(50cqw - 50cqh - 22px),260px);grid-template-columns:minmax(0,1fr)}#hud[data-guide][data-aim] #guide :is(img,button){display:none}#hud[data-guide][data-aim] #guide p{font-size:15px}
#hud [data-taught]{--g:var(--orange);animation:taught 1.2s steps(1) infinite}#hud #fire[data-taught]{--g:var(--cream)}@keyframes taught{0%{box-shadow:0 0 0 3px var(--g)}50%{box-shadow:0 0 0 7px var(--g)}}@media(prefers-reduced-motion:reduce){#hud [data-taught]{animation:none;box-shadow:0 0 0 5px var(--g)}}}`;

export function createGuide({ $, save, keepIt, pad, touch, outdoors, map, woods, deer, gun, calls, breaks, me, cam, view, yards, camp, go, setSky, playing, travel, restart, say: tell = () => {}, onchange = () => {} }) {
  const herd = deer.herd, house = map.stands.find(s => s.id === 'house'), home = !map.id && !!house;      // it is laid out for the first map
  { const g = save.guide; save.guide = g && typeof g === 'object' ? { on: !!g.on, step: typeof g.step === 'string' ? g.step : '', done: !!g.done, ...(WEATHERS[g.was] ? { was: g.was } : {}) } : null }
  const el = (tag, id, props = {}) => { const e = document.createElement(tag); if (id) e.id = id; Object.assign(e, props); return e }; document.head.append(el('style', '', { textContent: CSS }));
  const box = el('section', 'guide', { hidden: true }), words = el('p'), way = el('div', 'gway', { hidden: true }), arrow = el('i'), far = el('span'), skip = el('button', '', { textContent: 'Skip' }), mark = el('div', 'gmark', { hidden: true }), say = el('div'); box.setAttribute('role', 'status'); box.setAttribute('aria-label', 'Walt, your guide'); way.append(arrow, far); say.append(el('b', '', { textContent: 'Walt' }), words, way); box.append(el('img', '', { src: 'img/oldtimer.jpg', alt: '' }), say, skip); $('hud').append(box); $('tag').before(mark);
  const G = { get on() { return !!save.guide?.on && home }, get step() { return at?.id || '' } }; let at = null, t = 0, her = null, script = null, F = {}, shots = 0, tick = 0, called = 0, heard = {}, kills = 0;

  // ---------- how to say it for the hands that are playing ----------
  const by = (thumb, stick, keys) => pad.on ? stick(pad.names) : touch ? thumb : keys, weapon = () => gun.kind?.type === 'bow' ? 'bow' : gun.kind?.type || 'rifle', use = () => by('tap', N => `press ${N.south} to`, 'press G to'), of = a => a?.buck ? ['he', 'him'] : ['she', 'her'];
  const aimIt = () => by('Tap Aim', N => `Hold ${N.l2} to aim`, 'Press X to aim'), fireIt = () => by('tap Fire', N => `pull ${N.r2}`, 'press Space');

  // ---------- the way there: down the road, then to the spot ----------
  const D = (x, z) => Math.hypot(x - me.x, z - me.z), road = map.road, nearest = (x, z) => { let b = 0, q = 1e9; road.forEach((p, i) => { const d = Math.hypot(p[0] - x, p[1] - z); if (d < q) { q = d; b = i } }); return b };
  function along([x, z]) { if (D(x, z) < 26) return [x, z]; const i = nearest(me.x, me.z), j = nearest(x, z), s = Math.sign(j - i); if (!s) return [x, z]; let k = i; while (k !== j && Math.hypot(road[k][0] - road[i][0], road[k][1] - road[i][1]) < 13) k += s; return k === j && D(...road[j]) < 9 ? [x, z] : road[k] }
  const RAIL = map.camp?.at(9, -1.3), STAND = map.camp?.at(8.2, 6), PRINT = road[nearest(186, 98)], HOUSE = home ? [house.x, house.z] : null;
  const turnTo = p => { const a = Math.atan2(-(p[0] - me.x), -(p[1] - me.z)) - me.yaw; return Math.atan2(Math.sin(a), Math.cos(a)) };

  // ---------- one doe of the herd plays along ----------
  const lane = d => { const x = house.look[0] - house.x, z = house.look[1] - house.z, l = Math.hypot(x, z); return [house.x + x / l * d, house.z + z / l * d] }, reach = () => { const k = gun.kind || {}; return k.id === 'pump12' ? REACH.pump12 : k.type === 'bow' || k.type === 'pistol' || k.type === 'shotgun' ? REACH.close : /dot|irons/.test(gun.fit?.optic) ? REACH.glassless : REACH.rifle };
  // feeds at one place, side on to the stand, head up now and then
  function* feeding(a, p) {
    if (Math.hypot(a.x - p[0], a.z - p[1]) > 2.5) { a.say('Coming to feed'); yield* a.go(p, { speed: d => d > 45 ? 2.6 : 1.2, near: 1.5, max: 100, trails: false }) } let s = 1;
    for (;;) { const x = a.x - house.x, z = a.z - house.z; yield* a.face({ x: a.x - z * s, z: a.z + x * s }, .16); a.say('Feeding'); yield* a.act('graze', a.rnd(5, 8)); yield* a.calm(); a.say('Checking for danger'); a.b.pose('wary', 6, { yaw: a.rnd(-.5, .5) }); yield a.rnd(4, 6); if (Math.hypot(a.x - p[0], a.z - p[1]) > 5) { yield* a.go(p, { speed: 1, near: 1.2, max: 20, trails: false }) } else if (a.r() < .3) s = -s }
  }
  const fit = a => a && herd.deer.includes(a) && !a.fawn && !a.struck;
  function lead(dist) {      // keeps her at that distance from the stand, unless something real happens to her
    if (!fit(her)) { her = herd.deer.find(a => a.key === DOE && fit(a)) || herd.deer.filter(a => fit(a) && !a.duel).sort((a, b) => (a.buck - b.buck) || Math.hypot(a.x - house.x, a.z - house.z) - Math.hypot(b.x - house.x, b.z - house.z))[0] || null; script = null } const a = her; if (!a || a.fleeing > 0 || a.duel) { script = null; return }
    if (script && a.life === script && F.at === dist) return; if (a.life !== script && a.eyed > herd.time + 3) return;      // she is looking at something: let her
    F.at = dist; script = feeding(a, lane(dist)); a.live(script);
  }
  // where to hit: the middle of the lungs, low behind the front leg, on the living skeleton
  const V = new THREE.Vector3(), W = new THREE.Vector3();
  function vitals(a) { const S = a.body.skel, i = S.bones.indexOf(a.body.bone.chest); return V.set(.135, .69, 0).applyMatrix4(S.boneInverses[i]).applyMatrix4(S.bones[i].matrixWorld) }
  const sideOn = a => Math.abs(Math.sin(a.yaw - Math.atan2(-(me.z - a.z), me.x - a.x)));
  function ring() {
    const a = her, on = at?.ring && a && !a.down && !a.struck && gun.aim && !gun.film && a.inView && sideOn(a) > .72 && !(a.fleeing > 0) && !(a.m.pose?.ground > .3 && a.m.speed > .5); if (!on) { if (!mark.hidden) mark.hidden = true; return }
    const p = vitals(a), d = p.distanceTo(cam.position); W.copy(p).project(cam); if (W.z > 1) { mark.hidden = true; return } const r = Math.max(9, .125 * a.m.size / d / Math.tan(cam.fov * Math.PI / 360) * view.H / 2); mark.style.width = mark.style.height = r * 2 + 'px'; mark.style.transform = `translate(${((W.x + 1) / 2 * view.W - r).toFixed(1)}px,${((1 - W.y) / 2 * view.H - r).toFixed(1)}px)`; mark.hidden = false;
  }

  // ---------- the hunt, one thing at a time ----------
  // text: what Walt says now (a string, or a function asked again and again)    to: where the arrow points    lit: the button that glows    done: when it is time for the next one
  const lying = () => deer.fallen.find(a => !a.tagged), down = () => lying() || herd.deer.find(a => a.struck?.run), up = () => !!me.stand && !outdoors.climbing;
  const small = () => gun.scoped && gun.range && F.zoom < 7 && gun.zoom < gun.range[0] + (gun.range[1] - gun.range[0]) * .45;      // for the first few seconds in the scope: use the zoom
  const STEPS = [
    { id: 'look', text: () => `Morning, I’m Walt. ${by('Drag the right side of the screen', N => 'Use the right stick', 'Drag with the mouse')} to look around. Find the bottles on that rail.`, to: () => RAIL, bare: true, done: () => t > 1.5 && Math.abs(turnTo(RAIL)) < .3 },
    { id: 'walk', text: () => `Now walk over. ${by('Push up on the left side of the screen', N => 'Use the left stick', 'Hold W')} and follow the arrow.`, to: () => STAND, done: () => D(...STAND) < 3.2 || D(...RAIL) < 6.5 },
    { id: 'rail', text: () => gun.aim ? `Settle it on a bottle, then ${fireIt()}.` : shots > 2 ? 'Take your time. Let it settle before you shoot.' : `Let’s see if that ${weapon()} shoots straight. ${aimIt()} at a bottle on the rail.`, lit: () => gun.aim ? 'fire' : 'aim', start() { shots = 0; F.left = breaks.broken || 0 }, done: () => F.broke || shots > 3 },
    { id: 'road', text: () => `${F.broke ? 'That’ll do.' : 'Good enough.'} Deer cross the logging road up ahead. Follow the arrow and look for tracks.`, to: () => PRINT, start() { prints() }, done: () => D(...PRINT) < 5 },
    { id: 'read', text: () => $('act').hidden ? `Fresh tracks, right on this road. Stand still and look down at them.` : `There. ${by('Tap', N => `Press ${N.south} for`, 'Press G for')} “${$('act').textContent}”.`, to: () => F.print, close: 1.2, lit: () => 'act', done: () => heard.sign || heard.follow },
    { id: 'follow', text: () => `A doe, and she isn’t far. ${by('Tap', N => `Press ${N.south} for`, 'Press G for')} “Follow this deer” and her tracks will stand out.`, lit: () => '#read button', done: () => heard.follow || $('read').hidden && t > 1, end() { if (her && !outdoors.sign.follow) outdoors.sign.follow = her } },
    { id: 'wind', text: () => `Mind the wind. A deer that smells you is gone. ${touch && !pad.on ? 'Tap the wind arrow to see it blow.' : 'The arrow on the left shows where your scent goes.'} Today it blows from her to us. Good.`, lit: () => 'wind', done: () => F.puff ? t > F.puff + 2.5 : t > (touch && !pad.on ? 14 : 9) },
    { id: 'house', text: () => D(...HOUSE) < 8 ? $('act').hidden ? 'Walk up to the shooting house and face it.' : `Up you go. ${by('Tap', N => `Press ${N.south} for`, 'Press G for')} “Climb up”.` : D(...HOUSE) < 75 && me.v > (touch ? 3 : 2.6) ? `Slow down, they hear you running. ${by('Push the stick only a little', N => 'Push the stick only a little', 'Let go of Shift')}.` : `She’s in the green field. There’s a shooting house at the edge of it. Go quietly.`, to: () => HOUSE, lit: () => D(...HOUSE) < 8 ? 'act' : '', start() { lead(reach() + 42) }, keep() { lead(Math.min(92, reach() + 42)) }, done: () => up() && D(...HOUSE) < 3 },
    { id: 'call', text: () => calls.playing || called ? 'She heard that. Give her a moment.' : calls.on ? `Pick “Doe grunt”. Once is plenty.` : `There she is, out past where I’d shoot. Let’s bring her in. ${by('Tap Calls', N => 'Press right on the d-pad for your calls', 'Press C for your calls')}.`, lit: () => calls.on ? calls.playing || called ? '' : calls.id === 'grunt' ? '#callpats button:nth-child(4)' : '#calltabs [data-id=grunt]' : 'callbtn', start() { called = 0 }, up: true, keep() { if (calls.playing && !calls.playing.play.turkey) called ||= t; lead(called && t > called + 3 || t > 75 ? reach() : Math.min(92, reach() + 42)) }, done: () => down() || her && !(her.fleeing > 0) && (called || t > 75) && Math.hypot(her.x - house.x, her.z - house.z) < reach() + 18 },
    { id: 'shoot', ring: true, up: true, text: () => { if (her?.fleeing > 0 || F.wait > 0) return F.hurt ? 'That one will live. It happens to all of us. Sit still, another will come.' : shots ? 'Missed, and she’s off. Sit still. They come back.' : 'Something spooked her. Sit still. They come back.'; if (her && Math.hypot(her.x - house.x, her.z - house.z) > reach() + 12) return `Here ${of(her)[0]} comes. Let ${of(her)[1]} walk in. Don’t rush it.`; if (!gun.aim) return `${aimIt()} and wait until ${of(her)[0]} stands sideways to you.`; if (small()) return `Bring ${of(her)[1]} closer. ${by('Drag the zoom on the right up', N => `Hold ${N.r1} to zoom in`, 'Roll the mouse wheel to zoom in')}.`; return her && sideOn(her) < .72 ? `Wait. Let ${of(her)[1]} turn sideways.` : `Now. Behind the front leg, low, in the ring. When it’s steady, ${fireIt()}.` }, lit: () => !gun.aim ? 'aim' : small() ? 'zoom' : mark.hidden ? '' : 'fire', start() { F.zoom = 0; shots = 0; F.hurt = false; F.wait = 0 }, keep(dt) { F.wait = Math.max(0, (F.wait || 0) - dt); if (her?.struck && !her.struck.run) { F.hurt = true; F.wait = 9; her = null } if (gun.scoped) F.zoom += dt; lead(reach()) }, done: () => down() },
    { id: 'track', to: () => { const a = !me.stand && lying(), p = a && (a.mark || a); return p && [p.x, p.z] }, bare: true, text: () => { const a = lying(), [he, him] = of(a || down()); return a ? me.stand ? `Down. That was a good shot. ${by('Tap', N => `Press ${N.east} for`, 'Click')} “${$('down').textContent}” and go to ${him}.` : `Follow the arrow and walk right up to ${him}. Then ${he}’s yours to tag.` : `You hit ${him} well. They often run a little way. Wait, then follow the blood.` }, lit: () => me.stand && !outdoors.climbing ? 'down' : '', done: () => save.kills.length > kills && $('card').hidden, back: () => !down() && save.kills.length <= kills && t > 2 && 'shoot' },
    { id: 'camera', text: () => `You’ll remember that one. Last thing: stand by a tree, open your Pack${by('', N => ' (down on the d-pad)', ' (B)')} and hang a trail camera. It shows who walks by when you’re gone.`, lit: () => 'packbtn', done: () => heard.camera || t > 150 },
    { id: 'end', text: () => 'That’s hunting. Missions pay you, the cabinet at camp sells gear, and your best deer hang in the cabin. Good luck.', button: 'Thanks', done: () => t > 25 }];
  const AFTER = { read: 'road', follow: 'road', wind: 'road', call: 'house', shoot: 'house', track: 'house' };      // where to pick up after the game was closed

  // her tracks, laid down the road a little before the hunter came, and on into the field
  function prints() {
    if (!her) lead(reach() + 42); if (!her) return; const L = outdoors.sign.trails.get(her) || []; outdoors.sign.trails.set(her, L); const P = road.slice(Math.min(nearest(186, 112), nearest(168, 2)), Math.max(nearest(186, 112), nearest(168, 2)) + 1).map(p => [p[0] - .8, p[1]]); P.push([157, -20], lane(46)); let n = 0; const S = []; for (let i = 0; i + 1 < P.length; i++) { const [a, b] = [P[i], P[i + 1]], l = Math.hypot(b[0] - a[0], b[1] - a[1]), yaw = Math.atan2(-(b[1] - a[1]), b[0] - a[0]); for (; n < l; n += 1.15) S.push([a[0] + (b[0] - a[0]) * n / l + Math.sin(i * .7) * .2, a[1] + (b[1] - a[1]) * n / l, yaw]); n -= l }
    const now = outdoors.sign.time || 0; S.forEach(([x, z, yaw], i) => { if (map.near(x, z, .5).length) return; L.push({ x, z, yaw, t: now - 420 - (S.length - i), run: false, deer: her }) }); F.print = S.map(s => [s[0], s[1]]).sort((a, b) => Math.hypot(a[0] - PRINT[0], a[1] - PRINT[1]) - Math.hypot(b[0] - PRINT[0], b[1] - PRINT[1]))[0];
  }

  // ---------- moving through it ----------
  let glow = null; const light = q => { const e = q ? $(q) || $('hud').querySelector(q) : null; if (e === glow) return; glow?.removeAttribute('data-taught'); glow = e; e?.setAttribute('data-taught', '') }, put = (e, s) => { if (e.textContent !== s) e.textContent = s };
  function enter(id) { at?.end?.(); at = STEPS.find(s => s.id === id) || STEPS[0]; t = 0; heard = {}; if (at.id === 'shoot') kills = save.kills.length; at.start?.(); skip.textContent = at.button || 'Skip'; if (save.guide.step !== at.id) { save.guide.step = at.id; keepIt() } }
  const show = on => { box.hidden = !on; if (on) $('hud').dataset.guide = ''; else { delete $('hud').dataset.guide; mark.hidden = true; light('') } };
  function finish(done) { const g = save.guide; at = null; her = script = null; outdoors.steady = undefined; outdoors.sign.follow = null; show(false); const was = g?.was; save.guide = { on: false, step: '', done: done || !!g?.done }; if (was) { save.weather = was; if (playing()) setSky() } keepIt(); onchange() }
  skip.onclick = () => { const end = at?.id === 'end', early = !end && at?.id !== 'camera'; finish(!early); if (early) tell('You’re on your own. Walt is on the Menu screen if you want him back.', 5); $('view').focus({ preventScroll: true }) };
  G.offer = () => { if (save.guide || save.kills.length) return; save.guide = { on: true, step: '', done: false }; keepIt(); onchange() };
  G.toggle = () => { if (save.guide?.on) return finish(false); save.guide = { on: true, step: '', done: !!save.guide?.done }; keepIt(); onchange(); if (!home) return travel('woods'); at = null; restart() };
  G.prepare = () => { if (!G.on || at) return; const g = save.guide; g.was ||= save.weather; save.weather = 'clear'; save.season = 'prerut'; save.time = 'morning' };
  G.began = () => { if (!G.on) return; if (!at) { go(camp); her = null; F = {}; kills = save.kills.length; enter(AFTER[save.guide.step] || save.guide.step || 'look') } show(true) };
  G.person = p => G.on && p ? { ...p, soft: (p.soft ?? 1) * .5 } : p;
  outdoors.listen(what => { heard[what] = true }); $('wind').addEventListener('click', () => { if (at?.id === 'wind') F.puff ||= t + .01 });
  { const s = gun.onShot, b = breaks.onbreak; gun.onShot = o => { s?.(o); shots++; if (at?.id === 'shoot' && her && !her.struck) F.wait = 4 }; breaks.onbreak = n => { b?.(n); F.broke = true } }

  G.update = dt => {
    if (!G.on || !at) return; t += dt; ring(); if ((tick -= dt) > 0) return; tick = .12; outdoors.steady = WIND + 6.28319 * Math.round((woods.windAt - WIND) / 6.28319);
    if (save.kills.length > kills && $('card').hidden && !['track', 'camera', 'end'].includes(at.id)) enter('camera');      // any animal tagged on the way is a first one too
    at.keep?.(.12); const back = at.back?.(); if (back) enter(back); else if (at.done()) { const n = STEPS[STEPS.indexOf(at) + 1]; if (!n) return finish(true); enter(n.id) }
    const lost = at.up && !me.stand, p = lost ? HOUSE : at.to?.(); put(words, lost ? 'Get back up in the shooting house. They’d see you down here.' : at.text()); light(lost ? D(...HOUSE) < 8 ? 'act' : '' : at.lit?.() || '');
    way.hidden = !p || D(...p) < (at.close || 3); if (!way.hidden) { const q = at.bare ? p : along(p); arrow.style.transform = `rotate(${-turnTo(q)}rad)`; let l = D(...p); if (q !== p && Math.hypot(q[0] - p[0], q[1] - p[1]) > 1) { const i = nearest(...q), j = nearest(...p); l = D(...q) + Math.hypot(road[j][0] - p[0], road[j][1] - p[1]); for (let k = Math.min(i, j); k < Math.max(i, j); k++) l += Math.hypot(road[k + 1][0] - road[k][0], road[k + 1][1] - road[k][1]) } put(far, `${yards(l)} yard${yards(l) === 1 ? '' : 's'}`) }
  };
  G.enter = enter; G.finish = finish; G.vitals = vitals; Object.defineProperty(G, 'her', { get: () => her }); return G;
}
