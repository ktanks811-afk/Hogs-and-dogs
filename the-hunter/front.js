// The opening screen: the trail sign (front-menu.js) over a living film of the place you hunt (front-scene.js, front-views.js), drawn by the game's own renderer into #view.
//   const front = createFront({ $, view, save, career, missions, calm, phone, TIMES, WEATHERS, worn, act, ... })     works at once, over a still picture
//   front.join({ renderer, scene, ... })     once the woods and the animals are loaded: the film starts
//   front.on          it is the screen the player comes back to            front.leave()   over to the hunt's own menu
//   front.cover()     something else takes the screen (the store, the cabin, the hunter's mirror)      front.back()   and gives it back
//   front.draw(dt)    each frame while front.live; front.size() after the window changes
// It opens by itself, except after `#setup` in the address or window.NOFRONT = true (for tests), and right after driving to another place.
import { dateLine } from './almanac.js'; import { createFrontMenu } from './front-menu.js';

const LINES = {
  woods: { animal: 'a deer', dawn: 'Bucks are slipping back to bed.', sunrise: 'Deer are out in the green field.', morning: 'Does are feeding along the creek.', midday: 'Most deer are bedded in the thick stuff.', evening: 'Deer are moving toward the field.' },
  swamp: { animal: 'a hog', dawn: 'Wood ducks are starting to stir.', sunrise: 'Ducks are out on the slough.', morning: 'Hogs are rooting on the oak ridge.', midday: 'The sounder is lying up in the palmetto.', evening: 'Hogs are heading for the levee field.' },
  farm: { animal: 'an animal', dawn: 'Coyotes are trotting home.', sunrise: 'Mallards are down on the pond.', morning: 'Hogs are cleaning up the cut corn.', midday: 'It is quiet out there. Try the ditch.', evening: 'Deer are stepping into the wheat.' },
};
const SKIP = 'the-hunter-went', once = () => { try { const v = sessionStorage.getItem(SKIP); sessionStorage.removeItem(SKIP); return !!v } catch { return false } };
export const straightToMenu = () => { try { sessionStorage.setItem(SKIP, '1') } catch { } };      // the next page load starts at the hunt's menu

export function createFront({ $, view, save, career, missions, calm, phone, TIMES, WEATHERS, worn, marks, act, hunted, setTime, setSky, sound }) {
  const root = $('front'), place = save.place, stillOf = `url("${new URL(`img/front-${place}.jpg`, document.baseURI).href}")`; root.style.setProperty('--still', stillOf);
  const F = { on: false, live: false, film: null }; let covered = false, game = null, rooted = [];
  // before there is a hunter, the page opens at the player's own time of day; after that, at the hour they hunt
  if (!career.made && !save.kills.length) { const h = new Date().getHours(); save.time = h < 9 ? 'sunrise' : h < 12 ? 'morning' : h < 15 ? 'midday' : 'evening'; marks() }
  const cap = s => s[0].toUpperCase() + s.slice(1), film = () => F.live ? F.film : null;
  const page = createFrontMenu({ root, save: () => save, turned: () => view.turned, jobs: () => missions.list(), level: () => missions.level, again: hunted, act, lines: LINES[place] || LINES.woods,
    sky: { date: () => dateLine(save), times: Object.keys(TIMES).map(t => [t, TIMES[t].label || cap(t)]), time: () => save.time, setTime(t) { save.time = t; marks(); film()?.change(setTime) }, skies: Object.entries(WEATHERS), sky: () => save.weather, name: () => WEATHERS[save.weather], setSky(s) { save.weather = s; marks(); if (F.film) setSky() }, sound(on) { const s = sound(); if (!s) return; if (on) s.unlock().catch(() => { }); else { game?.weather.quiet(); s.mute() } } } });

  // ---------- the hunt's own things step out of the picture while the film runs ----------
  function stage() { const { gun, legs, deer, me } = game; if (rooted.length) return; rooted = [gun.root].map(o => [o, o.visible]); gun.root.visible = false; legs.update(0, me, false); deer.away() }
  function unstage() { for (const [o, v] of rooted) o.visible = v; rooted = [] }
  F.size = () => { if (F.film) F.film.frame(view.W, view.H, .17, 0) };
  function run() { if (!F.film || !F.on || covered) return; stage(); F.size(); F.film.wake(page.place); F.live = true; root.dataset.live = '' }
  function rest() { if (!F.film || !F.live) return; F.live = false; F.film.sleep(); delete root.dataset.cut; unstage() }

  F.open = (at = 'home') => { F.on = true; covered = false; root.hidden = false; $('menu').hidden = true; page.place = at; page.fill(); page.tell(); page.heard(!!sound()?.on); F.say(''); if (F.film) root.dataset.again = ''; run(); if (F.film) root.querySelector('[data-first]')?.focus({ preventScroll: true }) };
  F.cover = () => { if (!F.on || covered) return; covered = true; rest(); root.hidden = true };
  F.back = () => { if (F.on) F.open(page.place) };
  F.close = () => { if (!F.on) return; F.on = false; covered = false; rest(); root.hidden = true };
  F.leave = () => { F.close(); $('menu').hidden = false; $('go').focus({ preventScroll: true }) };
  F.say = t => { const w = root.querySelector('.wait'); w.textContent = t; w.hidden = !t };
  F.told = f => { if (!F.film) F.say(`Waking the ${place === 'farm' ? 'fields' : place}, ${Math.round(f * 100)}%`) };
  F.draw = dt => F.film.update(dt);
  // a phone that cannot keep up loses the hair and the blur before anything else
  F.lighten = () => { if (!F.film || F.film.plain) return false; F.film.plain = true; game.woods.look.lens(false); return true };

  // ---------- the film ----------
  F.join = async o => {
    game = o; const [{ createFrontScene }, { addViews, CASTS }] = await Promise.all([import('./front-scene.js'), import('./front-views.js')]);
    const f = createFrontScene({ ...o, calm, phone }); f.cast(CASTS[place] || CASTS.woods); addViews(f, place); f.oncut = async swap => { root.dataset.cut = ''; await new Promise(r => setTimeout(r, calm ? 0 : 330)); swap(); await new Promise(r => setTimeout(r, 60)); delete root.dataset.cut };
    F.film = f; if (F.on) F.say('Almost there'); if (!F.on || covered) return page.live(f);
    stage(); F.size(); f.wake('home'); try { await o.renderer.compileAsync(o.scene, o.cam) } catch { } if (!F.on || covered) { f.sleep(); unstage(); return page.live(f) } F.say(''); page.live(f); f.sleep(); unstage(); run();
  };
  // the player's own hunter at the fire, holding what they hunt with: made when they go and look, gone when they leave, because it is a lot to keep in memory
  let meeting = 0; F.meet = async () => {
    const f = F.film; if (!f || f.man) return; const my = ++meeting, { make, load } = game;
    try {
      const [{ HunterMotion }, { Attachments, kitFiles }] = await Promise.all([import('./hunter-motion.js'), import('./attachments.js')]), P = await make.person(), names = Object.values(kitFiles(save.fit, save.rifle)).filter(Boolean);
      const [, g, ...k] = await Promise.all([P.wear(worn()), load(`guns/${save.rifle}.json`), ...names.map(n => load(`guns/kit/${n}.json`).catch(() => null))]), rifle = g.scene.getObjectByName('rifle'); rifle.traverse(m => { m.frustumCulled = false }); const kit = new Attachments(rifle); for (const a of k) if (a) kit.add(a.scene); if (save.fit.optic === 'irons') kit.useIrons(true); kit.sling = !!save.fit.sling;
      const hm = new HunterMotion(P.rig, rifle); hm.t = 1; if (my !== meeting || !F.live || page.place !== 'hunter') return P.dispose(); f.meet({ P, hm, kit }); f.go('hunter');
    } catch (e) { console.warn('hunter at the fire', e) }
  };
  F.part = () => { meeting++; F.film?.meet(null) };
  new MutationObserver(() => { if (root.dataset.place === 'hunter' && F.live) F.meet() }).observe(root, { attributes: true, attributeFilter: ['data-place', 'data-live'] });

  if (!window.NOFRONT && !/setup/.test(location.hash) && !once()) F.open(); return F;
}
