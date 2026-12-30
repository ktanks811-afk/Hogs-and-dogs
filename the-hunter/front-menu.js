// The front page's sign and boards. It knows nothing about 3D: it tells `film` where to look and calls `act` when the player picks something.
//   const page = createFrontMenu({ root, save, act, jobs, sky, lines, turned })
//   save()          the game's saved object: { career: { name, money, provisional }, kills, face }
//   act             { hunt, hunter, missions, trophies, log, store }: what the boards do
//   jobs()          the missions to show: [{ name, what, pay }]      level()   the player's level      again()   true once this visit has had a hunt      lines   one sentence for each time of day
//   sky             { times: [[id, label]], time(), setTime(id), skies: [[id, label]], sky(), setSky(id), name(), sound(on) }
//   page.fill()     after the save changes        page.live()   the 3D picture is ready
import { STORE } from './career.js';
const el = (tag, cls, ...kids) => { const e = document.createElement(tag); if (cls) e.className = cls; e.append(...kids.filter(k => k !== null && k !== undefined)); return e }, dollars = n => '$' + Number(n || 0).toLocaleString('en-US');

export function createFrontMenu({ root, save, act, jobs, level, again, sky, lines, turned }) {
  const $ = s => root.querySelector(s); let place = 'home', F = null;
  const pic = (id, alt = '') => { const i = el('img'); i.src = `img/${id}.jpg`; i.alt = alt; i.loading = 'lazy'; return i }, says = t => el('p', '', t);
  const who = () => { const s = save(), c = s?.career; return c && !c.provisional ? { name: String(c.name || 'Hunter'), money: c.money, kills: [...(s.kills || [])].sort((a, b) => b.rating - a.rating), face: s.face, owned: c.owned || [] } : null };
  const board = (text, small, to, cls = '') => { const b = el('button', 'board ' + cls, el('span', '', text), small ? el('small', '', small) : null); b.type = 'button'; b.onclick = to; if (/hunt|go/.test(cls)) b.dataset.first = b.dataset.start = ''; if (cls === 'back') b.dataset.back = ''; return b };

  // ---------- what each place says ----------
  const PLACE = {
    hunter: () => { const w = who(), faces = el('div', 'faces'); if (w) { if (w.face) { const i = el('img'); i.src = w.face; i.alt = ''; faces.append(i) } } else faces.append(...['ridge', 'field', 'timber', 'oldtimer'].map(i => pic(i))); return [w ? w.name : 'Your hunter', faces, says(w ? `${w.kills.length} tagged, ${dollars(w.money)} in your pocket.` : 'Make your own: face, hair, clothes, where you grew up, and your first gear.'), board(w ? 'Change look' : 'Make your hunter', '', act.hunter, 'go'), w && act.gear ? board('Your gear', '', act.gear) : null] },
    missions: () => ['Missions', el('ol', 'wall jobs', ...jobs().map(j => el('li', '', el('span', '', j.name, el('small', '', j.what + '.')), el('b', '', dollars(j.pay))))), board('See all missions', '', act.missions, 'go')],
    trophies: () => { const w = who(), k = w?.kills || [], list = el('ol', 'wall', ...k.slice(0, 3).map(d => el('li', '', el('b', '', String(d.rating)), el('span', '', d.name, el('small', '', d.points ? `${d.points} points, ${d.insideSpreadIn} in wide, ${d.weightLb} lb` : d.tuskIn ? `${d.tuskIn} in tusks, ${d.weightLb} lb` : `${d.weightLb} lb`))))); return ['Trophy room', k.length ? list : says('Nothing on the wall yet. Every deer you tag is weighed, scored and rated. The best ones hang here.'), board('Walk in', '', act.trophies, 'go'), k.length ? board('Full list', '', act.log) : null] },
    store: () => { const w = who(), row = el('div', 'goods', ...['bolt3006', 'pump12', 'compound', 'pistol10', 'optic-long', 'suppressor', 'grunt', 'rubber'].map(id => { const s = STORE.find(s => s[0] === id); return s && el('div', '', pic(id), el('b', '', s[2]), el('small', '', w?.owned.includes(id) ? 'Yours' : dollars(s[3]))) })); row.tabIndex = 0; row.setAttribute('aria-label', 'Some of what is for sale'); return ['Camp store', row, says(w ? `You have ${dollars(w.money)} to spend.` : 'Tag deer, earn money, and buy guns and gear from the cabinet by the cabin.'), board('Open the store', '', act.store, 'go')] },
  };
  const boards = $('.boards'), panel = $('.panel');
  function fill() {
    const w = who(), best = w?.kills[0]; boards.replaceChildren(...[
      board(again() ? 'Back to the hunt' : 'Hunt', '', act.hunt, 'hunt'),
      ...[['hunter', 'Your hunter', w ? dollars(w.money) : 'New'], ['missions', 'Missions', w ? `Level ${level()}` : ''], ['trophies', 'Trophy room', best ? `Best: ${best.rating}` : ''], ['store', 'Camp store', '']].map(([id, name, small]) => { const b = board(name, small, () => go(id)); b.dataset.place = id; return b })]);
    if (place !== 'home') show(place);
  }
  function show(id) { const [title, ...rest] = PLACE[id](), back = board('Back', '', () => go('home'), 'back'), h = el('h2', '', title); h.tabIndex = -1; panel.replaceChildren(h, ...rest.filter(Boolean), back); return h }
  function go(id) {
    const was = place; place = id; root.dataset.place = id; if (id === 'home') { panel.replaceChildren(); boards.querySelector(`[data-place=${was}]`)?.focus({ preventScroll: true }) } else show(id).focus({ preventScroll: true }); hint(''); F?.go(id);
  }
  root.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Escape' && place !== 'home') return go('home'); if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return; const L = [...root.querySelectorAll(place === 'home' ? '.boards .board' : '.panel .board')], i = L.indexOf(document.activeElement); L[(i + (e.key === 'ArrowDown' ? 1 : -1) + L.length) % L.length]?.focus(); e.preventDefault() });

  // ---------- the sky: starts at the player's own hour ----------
  const timeB = $('#f-time'), skyB = $('#f-sky'), soundB = $('#f-sound'), line = $('.now'); let loud = false; const heard = on => { loud = on; soundB.setAttribute('aria-pressed', loud); soundB.textContent = loud ? 'Sound on' : 'Sound off' };
  const tell = () => { const a = sky.times.find(t => t[0] === sky.time())[1], b = lines[sky.time()]; timeB.textContent = a; skyB.textContent = sky.name(); timeB.setAttribute('aria-label', `Time of day: ${a}. Change it`); skyB.setAttribute('aria-label', `Weather: ${sky.name()}. Change it`); line.textContent = (sky.date ? sky.date() + '. ' : '') + (who() && !again() ? `Welcome back, ${who().name}. ${b}` : b) }; timeB.style.display = skyB.style.display = 'none';
  const after = (L, id) => L[(L.findIndex(q => q[0] === id) + 1) % L.length][0]; timeB.onclick = () => { sky.setTime(after(sky.times, sky.time())); tell() }; skyB.onclick = () => { sky.setSky(after(sky.skies, sky.sky())); tell() };
  soundB.onclick = () => { heard(!loud); sky.sound(loud) };

  // ---------- touching the woods ----------
  const view = $('.view'), tip = $('.tip'); let hold = null, tipFor = 0; const hint = (t, ms = 5000) => { clearTimeout(tipFor); tip.textContent = t || tip.textContent; tip.dataset.on = t ? '1' : ''; if (t) tipFor = setTimeout(() => { tip.dataset.on = '' }, ms) };
  const at = e => { const r = view.getBoundingClientRect(), w = view.offsetWidth, h = view.offsetHeight; return turned() ? [e.clientY - r.top, r.right - e.clientX, w, h] : [e.clientX - r.left, e.clientY - r.top, w, h] };      // the game turns its whole box a quarter on an upright phone
  view.addEventListener('pointerdown', e => { if (!F) return; const [x, y] = at(e); hold = { x, y, far: 0 }; F.hold(true); try { view.setPointerCapture(e.pointerId) } catch { } });
  view.addEventListener('pointermove', e => { if (!hold) return; const [x, y, w] = at(e), dx = x - hold.x, dy = y - hold.y; hold.far += Math.hypot(dx, dy); hold.x = x; hold.y = y; if (hold.far > 8) F.pan(dx / w * 1.1, dy / w * .8) });
  const drop = e => { if (!hold) return; const h = hold; hold = null; F.hold(false); if (e.type !== 'pointerup' || h.far > 8) return; const [x, y, w, H] = at(e), r = F.touch(x / w * 2 - 1, 1 - y / H * 2); if (r === 'look') hint('It sees you. Tap again and it runs.', 4500); else if (r === 'run') hint('Gone. Walk softer next time.', 3500) }; view.addEventListener('pointerup', drop); view.addEventListener('pointercancel', drop);

  root.dataset.place = 'home'; fill(); tell();
  return { fill, go, tell, hint, heard, get place() { return place }, set place(p) { place = p; root.dataset.place = p; if (p === 'home') panel.replaceChildren(); else show(p) }, live(f) { F = f; root.dataset.live = ''; setTimeout(() => { if (place === 'home' && F.deer.length) hint(`Tap ${/deer|doe|buck/i.test(lines.animal) ? 'a deer' : lines.animal}. It will see you.`, 7000) }, 2500) } };
}
