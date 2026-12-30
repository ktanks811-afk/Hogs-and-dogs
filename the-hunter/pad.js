// Game controllers (Xbox, PlayStation, Switch and others that report the browser's standard layout), for the hunt and for every menu.
//   const pad = createPad({ $, view, calm })      polls by itself; does nothing until a controller is used
//   pad.hunt = { aim(on), fire(), zoom(factor), rifle(), swap(), down(), map(), menu(), skip(), film(), steady() }      what the buttons do in the hunt; set once the woods are loaded
//   pad.walk [x, y]   pad.look(dt) -> [yaw, pitch] speeds in radians a second   pad.run   pad.on   pad.rumble(strong, weak, ms)   pad.tell(text)
// Menus need nothing special: any visible .sheet, #card or [data-screen] is a screen (the last one in the page is on top), and every button, checkbox, list and slider in it can be reached.
//   data-first marks where a screen starts, data-back what the back button presses, data-start what the start button presses. Without them the known ids below are used.
// Buttons are read by place, so "south" is A on Xbox and Cross on PlayStation. A browser shows a controller only after one of its buttons is pressed.
const NAMES = {
  xbox: { south: 'A', east: 'B', west: 'X', north: 'Y', l1: 'LB', r1: 'RB', l2: 'LT', r2: 'RT', start: '☰', say: 'Xbox controller' },
  ps: { south: '✕', east: '○', west: '□', north: '△', l1: 'L1', r1: 'R1', l2: 'L2', r2: 'R2', start: '☰', say: 'PlayStation controller' },
  nintendo: { south: 'B', east: 'A', west: 'Y', north: 'X', l1: 'L', r1: 'R', l2: 'ZL', r2: 'ZR', start: '+', say: 'Switch controller' },
  other: { south: 'A', east: 'B', west: 'X', north: 'Y', l1: 'L1', r1: 'R1', l2: 'L2', r2: 'R2', start: '☰', say: 'Controller' }
};
const PLACE = ['south', 'east', 'west', 'north', 'l1', 'r1', 'l2', 'r2', 'select', 'start', 'l3', 'r3', 'up', 'down', 'left', 'right'];
const kindOf = id => /054c|sony|dualsense|dualshock|playstation/i.test(id) ? 'ps' : /057e|nintendo|switch|joy-?con/i.test(id) ? 'nintendo' : /045e|xbox|xinput/i.test(id) ? 'xbox' : 'other';
const DEAD = .14, round = (x, y, power) => { const l = Math.hypot(x, y); if (l < DEAD) return [0, 0]; const k = Math.min(1, (l - DEAD) / (.96 - DEAD)) ** power / l; return [x * k, y * k] };      // a round dead zone, then a curve that is fine near the middle

export function createPad({ $, view, calm }) {
  const game = $('game'), P = { on: false, kind: 'other', names: NAMES.other, walk: [0, 0], run: false, hunt: null }, down = {}, was = {}, eye = [0, 0], turn = [0, 0];
  let index = -1, axes = [0, 0, 0, 0], live = [], last = 0, nextLook = 0, aiming = false, screen = null, moved = false, ready = true, repeat = 0, dir = '', lock = null;

  // ---------- which kind of input is in use decides what the screen shows ----------
  function use(on) { if (P.on === on) return; P.on = on; if (on) { game.dataset.pad = P.kind; for (const k in P.names) game.style.setProperty('--' + k, JSON.stringify(P.names[k])) } else { delete game.dataset.pad; still() } }
  function still() { P.walk = [0, 0]; P.run = false; eye[0] = eye[1] = turn[0] = turn[1] = 0; if (aiming) { aiming = false; P.hunt?.aim(false) } }
  let hide = 0; P.tell = (text, secs = 3.5) => { const e = $('padsay'); e.textContent = text; e.hidden = false; clearTimeout(hide); hide = setTimeout(() => { e.hidden = true }, secs * 1000) };
  P.rumble = (strong, weak, ms) => { if (!P.on || calm) return; try { list()[index]?.vibrationActuator?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: Math.min(1, strong), weakMagnitude: Math.min(1, weak) })?.catch?.(() => { }) } catch { } };
  addEventListener('pointerdown', () => use(false), true);

  // ---------- reading it ----------
  let blocked = false; const list = () => { if (blocked) return []; try { return navigator.getGamepads?.() || [] } catch { blocked = true; return [] } };      // a page inside another page may not be allowed to look
  const busy = g => g.buttons.some(b => b.pressed || b.value > .5), usable = g => g && g.connected !== false && g.buttons.length >= 8 && g.axes.length >= 2;
  function choose() {
    const all = [...list()].filter(usable), now = all.find(g => g.index === index); if (now && !(all.length > 1 && !busy(now) && all.some(g => g !== now && busy(g)))) return now;
    const g = all.find(busy) || all.find(g => g.mapping === 'standard') || all[0]; if (index >= 0 && !now) { still(); P.tell('Controller disconnected'); use(false) } if (!g) { index = -1; return null }
    index = g.index; live = []; for (const k of PLACE) down[k] = true; P.kind = kindOf(g.id); P.names = NAMES[P.kind]; P.on = false; use(true); P.tell(`${P.names.say} connected`); return g;
  }
  function read(g) {
    PLACE.forEach((k, i) => { const b = g.buttons[i], v = b ? Math.max(b.value || 0, b.pressed && !b.value ? 1 : 0) : 0; was[k] = down[k]; down[k] = k === 'l2' || k === 'r2' ? v > (was[k] ? .28 : .5) : !!b && (b.pressed || v > .5) });      // a trigger lets go lower than it takes, so one pull is one shot
    axes = [0, 1, 2, 3].map(i => { const v = g.axes[i] || 0; if (Math.abs(v) < .25) live[i] = true; return live[i] ? v : 0 });      // an axis counts once it has been seen at rest
    if (PLACE.some(k => down[k] && !was[k]) || axes.some(v => Math.abs(v) > .35)) use(true);
  }
  const hit = k => down[k] && !was[k];

  // ---------- menus: move to the nearest button that way ----------
  const box = e => { const r = e.getBoundingClientRect(); return view.turned ? { x: r.top, y: innerWidth - r.right, w: r.height, h: r.width } : { x: r.left, y: r.top, w: r.width, h: r.height } };
  const open = () => [...game.querySelectorAll('.sheet,#card,[data-screen]')].filter(e => e.offsetWidth && !e.closest('[hidden]')).pop() || null, choices = () => [...screen.querySelectorAll('button,select,input:not([type=hidden]),a[href]')].filter(b => !b.disabled && b.offsetWidth && getComputedStyle(b).visibility !== 'hidden');
  const part = (name, ids) => { const e = screen.querySelector(`[data-${name}]`) || ids && screen.querySelector(ids); return e && !e.disabled && e.offsetWidth ? e : null }, slides = e => e?.matches?.('input[type=range],select');
  const slide = (e, by) => { if (e.tagName === 'SELECT') { const i = Math.min(e.options.length - 1, Math.max(0, e.selectedIndex + by)); if (i === e.selectedIndex) return; e.selectedIndex = i } else { const v = e.value, a = +(e.min || 0), b = +(e.max || 100), s = +e.step || (b - a) / 100, n = Math.max(1, Math.round((b - a) / s / 20)); by > 0 ? e.stepUp(n) : e.stepDown(n); if (v === e.value) return } for (const t of ['input', 'change']) e.dispatchEvent(new Event(t, { bubbles: true })) };
  const scroller = () => { for (let e = document.activeElement; e && e !== game && screen.contains(e); e = e.parentElement) if (e.scrollHeight > e.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(e).overflowY)) return e; return screen.id === 'menu' && $('picks') || screen };
  const focus = b => { if (!b) return; b.focus({ preventScroll: true }); b.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: calm ? 'auto' : 'smooth' }) };
  const first = all => all.find(b => b.matches('[data-first],#go,#keep,#close,#tclose')) || all.find(b => b.getAttribute('aria-pressed') === 'true') || all[0];
  function go(way) {
    const all = choices(), at = document.activeElement; moved = true; if (!all.includes(at)) return focus(first(all)); const side = way === 'left' || way === 'right'; if (side && slides(at)) return slide(at, way === 'left' ? -1 : 1); const a = box(at), sign = way === 'left' || way === 'up' ? -1 : 1; let best = null, q = 1e9;
    for (const far of side ? [0, 1] : [1]) if (!best) for (const b of all) { if (b === at) continue; const c = box(b), along = sign * (side ? c.x + c.w / 2 - a.x - a.w / 2 : c.y + c.h / 2 - a.y - a.h / 2), gap = side ? Math.max(0, c.y - a.y - a.h, a.y - c.y - c.h) : Math.max(0, c.x - a.x - a.w, a.x - c.x - c.w), off = side ? Math.abs(c.y + c.h / 2 - a.y - a.h / 2) : Math.abs(c.x + c.w / 2 - a.x - a.w / 2); if (along < 6 || !far && gap > a.h * 1.5) continue; const s = along + gap * 3 + off * .2; if (s < q) { q = s; best = b } }
    focus(best);
  }
  function menu(dt) {
    const all = choices(); if (P.on && !moved && document.activeElement !== first(all)) focus(first(all)); const [x, y] = axes, l = Math.hypot(x, y), stick = l < .5 ? '' : Math.abs(x) > Math.abs(y) ? (x < 0 ? 'left' : 'right') : y < 0 ? 'up' : 'down', way = ['up', 'down', 'left', 'right'].find(k => down[k]) || stick;
    if (!way) { dir = ''; ready = true } else if (ready) { if (way !== dir) { dir = way; repeat = .38; go(way) } else if ((repeat -= dt) < 0) { repeat = .12; go(way) } }
    if (screen.id === 'calls') { const e = round(axes[2], axes[3], 1.9); eye[0] = e[0]; eye[1] = e[1]; if (hit('l2')) { aiming = true; return P.hunt?.aim(true) } if (hit('r2')) return P.hunt?.fire(); if (hit('r1')) return P.hunt?.nextCall(); if (hit('east')) return P.hunt?.calls() }      // the deer calls: still looking around, and aiming puts them away
    const s = screen.id === 'calls' || Math.abs(axes[3]) < .2 ? 0 : axes[3]; if (s) scroller().scrollTop += s * 900 * dt;
    if (hit('south')) { const at = document.activeElement; if (all.includes(at)) at.click(); else focus(first(all)) }
    else if (hit('east') || screen.id === 'sheet' && (hit('north') || hit('select'))) (part('back', '#tclose,#keep,#close') || screen.id === 'menu' && P.hunt?.hunted() && part('start', '#go'))?.click?.();
    else if (hit('start')) part('start', '#go,#tclose,#close')?.click()
  }

  // ---------- the hunt ----------
  let west = 0; function hunt(dt) {
    const h = P.hunt; if (!h) return; if (h.film()) { P.walk = [0, 0]; if (hit('south') || hit('east')) h.skip(); if (!down.l2 && aiming) { aiming = false; h.aim(false) } return }
    P.walk = round(axes[0], axes[1], 1.15); const l = Math.hypot(...P.walk); if (hit('l3')) P.run = !P.run; if (l < .5) P.run = false; const e = round(axes[2], axes[3], 1.9); eye[0] = e[0]; eye[1] = e[1]; if (l > .1 || e[0] || e[1]) h.used();
    if (hit('l2')) { aiming = true; h.aim(true) } else if (aiming && !down.l2) { aiming = false; h.aim(false) } if (hit('r2')) h.fire();
    const z = (down.r1 || down.up ? 1 : 0) - (down.l1 || down.down ? 1 : 0); if (z) h.zoom(Math.exp(z * dt * 1.7));
    if (hit('r3') || hit('left') && !(!aiming && h.dog?.())) h.reload?.(); if (hit('right')) h.calls?.(); if (hit('down') && !h.film() && h.pack && !aiming) h.pack(); if (hit('south')) h.use?.(); if (hit('west')) west = .001; if (west && down.west && (west += dt) > .35) { west = 0; h.swap?.() } else if (west && !down.west) { west = 0; h.rifle() }      // a tap lowers the weapon, holding it takes the other one
    if (hit('east')) h.down(); else if (hit('north') || hit('select')) h.map(); else if (hit('start')) h.menu();
  }
  P.look = dt => { if (!P.on) return turn; const k = 1 - Math.exp(-dt * 26), n = P.hunt?.steady() ?? 1; turn[0] += (-eye[0] * 2.7 * n - turn[0]) * k; turn[1] += (-eye[1] * 1.8 * n - turn[1]) * k; if (!eye[0] && !eye[1] && Math.hypot(...turn) < .0005) turn[0] = turn[1] = 0; return turn };

  // With a controller nobody touches the screen, so the phone is asked not to go dark during a hunt.
  async function awake(want) { if (!want) { const l = lock; lock = null; if (l && l !== 1) l.release?.().catch(() => { }); return } if (lock || !navigator.wakeLock) return; lock = 1; try { const l = await navigator.wakeLock.request('screen'); if (lock !== 1) return l.release(); lock = l; l.addEventListener('release', () => { if (lock === l) lock = null }) } catch { setTimeout(() => { if (lock === 1) lock = null }, 5000) } }

  P.poll = dt => {
    const g = choose(); if (!g) { awake(false); return false } read(g); const s = open(); if (s !== screen) { screen = s; moved = false; ready = false; dir = ''; if (s) still() } awake(P.on && !s && !!P.hunt && !document.hidden);
    if (P.on) { if (screen) menu(dt); else hunt(dt) } return true;
  };
  const tick = t => { requestAnimationFrame(tick); if (document.hidden || index < 0 && t < nextLook) return; nextLook = t + 250; const dt = Math.min(.1, (t - last) / 1000); last = t; P.poll(dt) };
  addEventListener('gamepadconnected', () => { nextLook = 0 }); addEventListener('blur', still); if (!window.HOLD) requestAnimationFrame(tick);
  return P;
}
