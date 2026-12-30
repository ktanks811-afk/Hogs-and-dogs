// The calendar and the clock. Nobody picks the hour or the season any more: a day runs from first light to dark while you hunt, then the date moves on.
//   stamp(save)                 once, when the save is read: sets save.time and save.season from save.cal = { d: days since 15 October, m: game minutes since 5:30, y: season number }
//   dateLine(save)              "November 14, Fall"      for the front page
//   createAlmanac({ save, keepIt, woods, hunt, say, night, $, HUNTING })      night(): the game's own way to end the day and start the next
// Alabama's deer season: opens 15 October, the rut builds from mid December and peaks from 10 January, and the season closes 10 February. Then the next one opens.
const DAY = 750, YEAR = 119, RATE = DAY / (20 * 60), SKIP = 3;      // a day of hunting lasts 20 minutes; each night moves the date on 3 days, so a season is about 40 hunts
const seasonOf = d => d < 61 ? 'fall' : d < 87 ? 'prerut' : 'rut', timeOf = m => m < 45 ? 'dawn' : m < 105 ? 'sunrise' : m < 330 ? 'morning' : m < 600 ? 'midday' : 'evening';
const date = d => new Date(Date.UTC(2026, 9, 15 + d)), MON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const NAMES = { fall: 'Fall', prerut: 'Before the rut', rut: 'Rut' }, SAYS = { sunrise: 'The sun is coming up', morning: 'Morning. The deer are moving', midday: 'Midday. The deer bed down', evening: 'Evening. The deer are up and feeding' };
export function stamp(save) {
  let c = save.cal; if (!c || !Number.isFinite(c.d) || !Number.isFinite(c.m)) c = save.cal = { d: { fall: 20, prerut: 61, rut: 87 }[save.season] ?? 20, m: 60, y: 1 };
  c.d = Math.min(YEAR - 1, Math.max(0, Math.floor(c.d))); c.m = Math.min(DAY, Math.max(0, c.m)); c.y = c.y || 1; save.season = seasonOf(c.d); save.time = timeOf(c.m); return c;
}
export const dateLine = save => { const c = stamp(save), t = date(c.d); return `${MON[t.getUTCMonth()]} ${t.getUTCDate()}, ${NAMES[save.season]}` };
const hour = m => { const n = 330 + Math.floor(m / 5) * 5, h = Math.floor(n / 60); return `${(h + 11) % 12 + 1}:${String(n % 60).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}` };
export function createAlmanac({ save, keepIt, woods, hunt, say, night, $ }) {
  const c = stamp(save), tag = document.createElement('small'), dark = document.createElement('div'); tag.id = 'almanac';
  dark.style.cssText = 'position:absolute;inset:0;background:#000;color:#f3dfae;display:grid;place-items:center;text-align:center;font:600 22px/1.4 "Zilla Slab",Georgia,serif;opacity:0;pointer-events:none;transition:opacity 1.2s;z-index:5'; $('hud').after(dark);
  const short = () => { const t = date(c.d); return `${MON[t.getUTCMonth()].slice(0, 3)} ${t.getUTCDate()}` }, show = () => { tag.textContent = `${short()} · ${hour(c.m)} · ${NAMES[save.season]}`; if (!tag.parentElement) $('hud').append(tag) }; tag.style.cssText = 'position:absolute;left:50%;bottom:max(8px,var(--sb,0px));transform:translateX(-50%);font:600 14px/1 "Zilla Slab",Georgia,serif;color:#f7ecd2;text-shadow:0 1px 4px #000,0 0 10px #000;pointer-events:none;white-space:nowrap';
  let busy = false, kept = 0, last = performance.now(); const wait = s => new Promise(r => setTimeout(r, s * 1000));
  async function sleep() {
    busy = true; const was = save.season; c.d += SKIP; c.m = 0; let open = false; if (c.d >= YEAR) { c.d = 0; c.y++; open = true } stamp(save); keepIt();
    dark.innerHTML = ''; dark.append(open ? `The season closed. A new one opens: ${dateLine(save)}.` : `Dark. You sleep at camp.`, document.createElement('br'), open ? `Season ${c.y}, first light.` : `${dateLine(save)}, first light.${save.season !== was ? ' ' + (save.season === 'rut' ? 'The rut is on.' : 'The bucks are starting to move.') : ''}`);
    dark.style.pointerEvents = 'auto'; dark.style.opacity = 1; await wait(1.3); try { await night() } catch (e) { console.error('night', e) } show(); await wait(1.6); dark.style.opacity = 0; dark.style.pointerEvents = 'none'; last = performance.now(); busy = false;
  }
  setInterval(() => { const now = performance.now(), dt = Math.min(2, (now - last) / 1000); last = now; show(); if (busy || !hunt.playing || hunt.room?.on || hunt.kennel?.on || save.guide?.on) return;
    const down = $('down'), hold = down && !down.hidden; c.m = Math.min(hold ? DAY - 1 : DAY, c.m + dt * RATE); const t = timeOf(c.m);
    if (t !== save.time) { save.time = t; try { woods.setTime(t) } catch (e) { console.error(e) } if (SAYS[t]) say(SAYS[t], 4); keepIt() } else if ((kept += dt) > 20) { kept = 0; keepIt() }
    if (c.m >= DAY) sleep();
  }, 1000);
  return { get cal() { return c }, sleep, show, set(d, m) { c.d = d; c.m = m; stamp(save); woods.setTime(save.time) } };
}
