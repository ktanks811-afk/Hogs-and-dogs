// The hunter's gear: everything they own, what is in their hands, on their back and in the pack, and what is fitted to each weapon.
//   const gear = createInventory({ $, store, life, save, calm, carry, second, fit, rounds, playing, held, onopen, onclose })
//     life: career.js (life.has: owned and with you. life.take: bring it or leave it at camp. life.back: the second weapon)
//     carry(id): take a weapon in the hands     second(id or ''): the weapon on the back     fit(slot, value): put something on the weapon in the hands     rounds(id) -> [left, holds] or null
//     held(id): a line that says why it has to come along, or nothing     onopen(), onclose()
//   gear.open()   gear.close()   gear.on
// The turning picture is the store's own studio, borrowed with store.lend(). Names come from STORE (career.js), RIFLES and GEAR (first-person.js), so anything new shows up here by itself.
import { STORE, item } from './career.js'; import { RIFLES, GEAR, FIT } from './first-person.js'; import { accepts } from './store.js';

const CSS = `#mygear{display:grid;grid-template-columns:49% minmax(0,1fr);padding:0;background:none;overflow:hidden;outline:none}
#mygear .list0{display:flex;flex-direction:column;gap:8px;background:var(--wood);padding:max(12px,var(--st)) 12px 0 max(16px,var(--sl));min-height:0}#mygear header h2{white-space:nowrap}#mygear .with{margin:-4px 0 0;color:var(--dim);font-size:15px;line-height:1.2}
#mygear .tabs{display:flex;gap:6px}#mygear .tabs button{flex:1 1 auto;padding:0 9px;font-size:15px;white-space:nowrap}
#mygear .cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(112px,1fr));gap:8px;overflow:auto;touch-action:pan-x pan-y;overscroll-behavior:contain;align-content:start;grid-auto-rows:max-content;padding:4px 4px max(14px,var(--sb));margin:0 -4px;flex:1}
#mygear .cards button{padding:0 0 7px;overflow:hidden;display:flex;flex-direction:column;justify-content:flex-start;text-align:left;font-size:15px;min-height:0}#mygear .cards img{display:block;flex:none;width:100%;height:clamp(50px,17cqh,120px);object-fit:cover;background:#3a2415}#mygear .cards b,#mygear .cards span{display:block;padding:6px 8px 0;font-weight:600;line-height:1.1}#mygear .cards span{padding-top:3px;color:var(--dim)}
#mygear .cards [data-with] span{color:var(--orange)}#mygear .cards button:not([data-with]) img{opacity:.5}#mygear .cards button[aria-pressed=true]{box-shadow:0 0 0 3px var(--orange)}#mygear .cards button[aria-pressed=true] span{color:#5a3b22}#mygear .cards [data-with][aria-pressed=true] span{color:#9c3600}#mygear .cards p{grid-column:1/-1;margin:2px 0 0;color:var(--dim);font-size:15px}
#mygear .show{position:relative;pointer-events:none;min-height:0}#mygear .stage{position:absolute;inset:0;pointer-events:auto;touch-action:none;cursor:grab}#mygear .head{position:absolute;left:18px;right:max(16px,var(--sr));top:max(14px,var(--st))}#mygear .head h2{font-size:clamp(26px,3.6cqw,42px);font-weight:700}#mygear .head p{margin:4px 0 0;color:#ead9b0;max-width:38em}
#mygear .foot{position:absolute;left:18px;right:max(16px,var(--sr));bottom:max(14px,var(--sb));display:flex;flex-wrap:wrap;align-items:flex-end;justify-content:flex-end;gap:8px}#mygear .foot dl{display:grid;grid-template-columns:auto clamp(44px,7cqw,120px) auto;gap:3px 10px;margin:0 auto 0 0;font-size:15px;line-height:1.2;align-items:center}#mygear .foot dt{color:var(--dim)}#mygear .foot dd{white-space:nowrap}#mygear .foot dd:has(i){height:6px;background:#1a0f09aa;border-radius:3px;overflow:hidden}#mygear .foot i{display:block;height:100%;background:var(--cream)}
#mygear .say{flex:1 0 100%;margin:0;text-align:right;font-weight:600;text-shadow:0 1px 4px #000}#mygear .foot button{pointer-events:auto;min-height:48px;padding:0 16px;font-size:16px;white-space:nowrap}#mygear .acts{display:flex;flex-direction:column;gap:7px}#mygear .acts .main{background:var(--orange);color:var(--deep)}
#game[data-pad] #mygear .shut::after{content:var(--east);display:inline-block;min-width:24px;height:24px;margin-left:9px;padding:0 5px;border-radius:12px;background:var(--cream);color:var(--deep);font:700 14px/24px system-ui,sans-serif;text-align:center;vertical-align:middle}#game[data-pad] #mygear :is(.foot,.cards) button:focus{outline:0;box-shadow:0 0 0 4px var(--cream)}`;
const GUNS = ['rifle', 'shotgun', 'pistol', 'bow'], TABS = { guns: 'Weapons', parts: 'Attachments', call: 'Calls', field: 'Field gear' }, PLAIN = { bare: 1, open: 1, none: 1 };      // PLAIN: what a slot looks like with nothing in it; taking the part off does that
const weapon = id => RIFLES.find(r => r.id === id), partOf = id => { const g = GEAR.find(([s, v]) => v === id || v === true && s === id); return g && { slot: g[0], value: g[1], name: g[2], what: g[3] } };

export function createInventory({ $, store, life, save, carry, second, fit, rounds, held, out, onopen, onclose }) {
  const G = { on: false }, el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e };
  const style = el('style', '', CSS), box = el('section', 'sheet'); document.head.append(style); box.id = 'mygear'; box.hidden = true; box.tabIndex = -1; box.setAttribute('aria-label', 'Your gear');
  const left = el('div', 'list0'), top = el('header'), shut = el('button', 'shut', 'Back'), along = el('p', 'with'), tabs = el('div', 'tabs'), cards = el('div', 'cards'), right = el('div', 'show'), stage = el('div', 'stage'), head = el('div', 'head'), name = el('h2'), what = el('p'), foot = el('div', 'foot'), said = el('p', 'say'), facts = el('dl'), acts = el('div', 'acts');
  shut.dataset.back = ''; said.setAttribute('role', 'status'); top.append(el('h2', '', 'Your gear'), shut); left.append(top, along, tabs, cards); head.append(name, what); foot.append(said, facts, acts); right.append(stage, head, foot); box.append(left, right); $('store').after(box);
  let tab = 'guns', pick = {}, turn = 0, shown = '';

  // ---------- what there is, and where it is ----------
  const mine = t => t === 'guns' ? STORE.filter(s => GUNS.includes(s[1]) && life.owns(s[0]) && weapon(s[0])).map(s => s[0])
    : t === 'parts' ? GEAR.filter(([s, v]) => !PLAIN[v] && (typeof v === 'boolean' ? life.owns(s) : life.owns(v)) && (item(typeof v === 'boolean' ? s : v) || accepts(save.rifle, s, v) && (v !== 'irons' || save.rifle === 'lever3030'))).map(([s, v]) => typeof v === 'boolean' ? s : v).sort((a, b) => fits(b) - fits(a))
      : STORE.filter(s => s[1] === t && life.owns(s[0])).map(s => s[0]);
  const fits = id => { const g = partOf(id); return !!g && accepts(save.rifle, g.slot, g.value) && (id !== 'irons' || save.rifle === 'lever3030') }, fitted = id => { const g = partOf(id); return fits(id) && save.fit[g.slot] === g.value }, onYou = id => weapon(id)?.type === 'pistol' ? 'On your hip' : 'On your back';
  const placed = id => { const n = out(id); return n ? id === 'cam' ? `${n} in the woods` : 'In the woods' : '' };      // cameras on trees and a blind that is standing
  const with_ = id => weapon(id) ? id === save.rifle || id === life.back : partOf(id) ? fitted(id) : life.has(id);
  const state = id => weapon(id) ? id === save.rifle ? 'In your hands' : id === life.back ? onYou(id) : 'At camp' : partOf(id) ? fitted(id) ? 'On' : fits(id) ? 'Off' : 'Doesn’t fit' : placed(id) || (life.has(id) ? id === 'rubber' ? 'On your feet' : id === 'nose' ? 'Used' : 'With you' : 'At camp');
  const titleOf = id => weapon(id)?.name || partOf(id)?.name || item(id).name, textOf = id => { const t = partOf(id)?.what || item(id)?.what || ''; return t + (/[.!]$/.test(t) ? '' : '.') };

  // ---------- the screen ----------
  function sum() { const n = t => mine(t).filter(life.has).length, c = n('call'), f = n('field'), some = (k, one, many) => k ? [`${k} ${k > 1 ? many : one}`] : []; along.textContent = `With you: ${[titleOf(save.rifle), ...(life.back ? [titleOf(life.back)] : []), ...some(c, 'call', 'calls'), ...some(f, 'piece of field gear', 'pieces of field gear')].join(', ')}` }
  function fill() {
    tabs.replaceChildren(...Object.entries(TABS).map(([k, t]) => { const b = el('button', '', t); b.setAttribute('aria-pressed', k === tab); b.dataset.tab = k; b.onclick = () => { tab = k; said.textContent = ''; fill(); cards.scrollTop = 0; tabs.querySelector(`[data-tab=${k}]`).focus({ preventScroll: true }) }; return b }));
    const ids = mine(tab); if (!ids.includes(pick[tab])) pick[tab] = ids.find(with_) || ids[0]; const here = pick[tab];
    cards.replaceChildren(...ids.map(id => { const b = el('button'), i = el('img'); i.src = `img/${id}.jpg`; i.alt = ''; i.onerror = () => { i.style.visibility = 'hidden' }; b.append(i, el('b', '', titleOf(id)), el('span', '', '')); b.dataset.id = id; b.onclick = () => { pick[tab] = id; said.textContent = ''; mark(); look() }; return b }));
    const kinds = { guns: GUNS, parts: ['optic', 'muzzle', 'rig'], call: ['call'], field: ['field'] }[tab], more = STORE.some(s => kinds.includes(s[1]) && !life.owns(s[0])); if (!ids.length) cards.append(el('p', '', { parts: 'Nothing to fit yet. Scopes, slings and more are at the camp store.' }[tab] || 'Nothing here yet. Have a look at the camp store.')); else if (more) cards.append(el('p', '', 'There is more at the camp store.'));
    mark(); look();
  }
  function mark() {
    const id = pick[tab]; sum(); for (const b of cards.querySelectorAll('button')) { const k = b.dataset.id; b.setAttribute('aria-pressed', k === id); b.toggleAttribute('data-first', k === id); b.toggleAttribute('data-with', with_(k)); b.lastElementChild.textContent = state(k) }
    const focus = acts.contains(document.activeElement), did = []; const add = (t, main, fn) => { const b = el('button', main ? 'main' : '', t); b.onclick = fn; did.push(b) };
    name.textContent = id ? titleOf(id) : TABS[tab]; what.textContent = id ? textOf(id) + (tab === 'parts' && !fits(id) ? ` Doesn’t fit your ${titleOf(save.rifle)}.` : '') : ''; facts.replaceChildren();
    if (!id) { acts.replaceChildren(); return }
    if (weapon(id)) {
      const n = rounds(id), rows = store.facts(id).map(q => q[0] === 'Holds' && n ? ['Loaded', n[0] / n[1], `${n[0]} of ${n[1]}`] : q); facts.append(...rows.flatMap(([k, v, t]) => { const bar = el('dd'), i = el('i'); i.style.width = Math.round(Math.min(1, Math.max(.04, v)) * 100) + '%'; bar.append(i); return [el('dt', '', k), bar, el('dd', '', t || '')] }));
      const side = weapon(id).type === 'pistol' ? 'hip' : 'back';
      if (id !== save.rifle) { add('Take in your hands', true, () => { carry(id); did_(`The ${titleOf(id)} is in your hands.`) }); if (id === life.back) add('Leave at camp', false, () => { second(''); did_(`The ${titleOf(id)} stays at camp.`) }); else add(`Carry on your ${side}`, false, () => { second(id); did_(`The ${titleOf(id)} is on your ${side}. Swap to it any time.`) }) }
    } else if (partOf(id)) {
      const g = partOf(id); if (fitted(id)) { if (id !== 'scope') add(id === 'irons' ? 'Put the scope back' : 'Take it off', true, () => { fit(g.slot, FIT[g.slot]); did_(id === 'irons' ? 'The scope is back on.' : 'Taken off.') }) } else if (fits(id)) add(id === 'irons' ? 'Use the iron sights' : 'Put it on', true, () => { fit(g.slot, g.value); did_('Fitted.') });
    } else if (life.has(id)) add('Leave at camp', !1, () => { const no = held?.(id); if (no) return did_(no); life.take(id, false); did_(id === 'turkeyshot' ? 'Your shotgun is back to its own shells.' : `${titleOf(id)} left at camp.`) }); else add('Take it with you', true, () => { life.take(id, true); did_(`${titleOf(id)} is coming with you.`) });
    acts.replaceChildren(...did); if (focus) (did[0] || cards.querySelector('[aria-pressed=true]'))?.focus({ preventScroll: true });
  }
  const did_ = t => { mark(); look(); said.textContent = t };
  function look() {      // a weapon is shown the way it would be carried; a part on the weapon it is on, or by itself when it doesn't fit
    const id = pick[tab], me = ++turn; if (!id) { shown = ''; return store.show(null) } const gun = weapon(id) ? id : tab === 'parts' && fits(id) ? save.rifle : '', set = gun && G.setup(gun), key = gun ? gun + JSON.stringify(set) : id; if (key === shown) return; shown = key;
    store.show(gun || id, set || undefined).then(ok => { if (ok && me === turn && weapon(id)) mark() }, () => { if (me === turn) { shown = ''; said.textContent = 'The picture did not load. Tap it again.' } });
  }
  G.open = () => { if (G.on || store.on) return; G.on = true; onopen?.(); box.hidden = false; store.lend({ stage, close: G.close }); said.textContent = ''; shown = ''; pick = { guns: save.rifle }; tab = 'guns'; fill(); box.focus({ preventScroll: true }) };
  G.close = () => { if (!G.on) return; G.on = false; turn++; box.hidden = true; store.unlend(); onclose?.() };
  shut.onclick = G.close; G.setup = () => save.fit; return G;
}
