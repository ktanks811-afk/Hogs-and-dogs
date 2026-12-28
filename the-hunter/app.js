// Starts The Hunter as a web app: keeps the game's files on the phone, moves to a new version before a hunt starts
// (never in the middle of one), offers to install, and quiets the sound while the app is in the background.
const $ = id => document.getElementById(id), sw = navigator.serviceWorker, soon = (p, ms) => Promise.race([p, new Promise(r => setTimeout(r, ms))]);
let reg = null, moving = false;

// a newer version that has finished downloading takes over, then the page starts again on it
async function newer() {
  await soon(reg.update().catch(() => { }), 3000); const w = reg.installing || reg.waiting; if (!w || !reg.active) return false;
  if (w.state === 'installing') await soon(new Promise(r => w.addEventListener('statechange', r, { once: true })), 5000); if (w.state !== 'installed') return false;
  moving = true; const over = new Promise(r => sw.addEventListener('controllerchange', () => r(true), { once: true })); w.postMessage('take over');
  if (await soon(over, 4000)) { location.reload(); return true } return moving = false;
}
async function files() {
  if (!sw) return false; try {
    const had = !!sw.controller, claimed = new Promise(r => sw.addEventListener('controllerchange', r, { once: true })); reg = await soon(sw.register('./sw.js', { updateViaCache: 'none' }), 4000); if (!reg) return false;
    if (had) return await newer(); await soon(claimed, 4000);
  } catch (e) { console.warn('offline copy', e) } return false;
}

// ---------- install: a button where the browser offers one, the steps on an iPhone or iPad ----------
const installed = matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches || navigator.standalone === true, apple = 'standalone' in navigator && navigator.maxTouchPoints > 1;
// the opening screen says it too, because a player can make a hunter from there without seeing the hunt's own menu
const front = $('front'), say = (tag, text) => { const e = document.createElement(tag); e.className = 'install'; e.textContent = text; front?.append(e); return e };
if (!installed && apple) { $('addhow').hidden = false; say('p', $('addhow').textContent) }
addEventListener('beforeinstallprompt', e => { e.preventDefault(); if (installed) return; front?.querySelector('.install')?.remove(); const L = [$('add'), say('button', 'Install the game')], gone = () => { L[0].hidden = true; L[1].remove() }; L[0].hidden = false; for (const b of L) b.onclick = () => { gone(); e.prompt() } });
addEventListener('appinstalled', () => { $('add').hidden = true; front?.querySelector('.install')?.remove() });

// ---------- sound and updates when the player leaves and comes back (never while they are making their hunter) ----------
const wake = () => { const c = window.hunt?.sound?.ctx; if (c && c.state !== 'running' && c.state !== 'closed') c.resume().catch(() => { }) };
document.addEventListener('visibilitychange', () => { if (document.hidden) { window.hunt?.sound?.ctx?.suspend().catch(() => { }); return } wake(); if (reg && !moving && window.hunt && $('gotext').textContent === 'Start hunting' && !window.hunt.newlife?.on) newer().catch(() => { }) });
addEventListener('pointerdown', wake, true); addEventListener('gesturestart', e => e.preventDefault());

// ---------- another place to hunt: its files come over the first time it is picked, so that needs a signal ----------
const BEEN = 'the-hunter-places', been = () => { try { return JSON.parse(localStorage.getItem(BEEN)) || [] } catch { return [] } }, spots = () => [...$('places')?.children || []], ready = () => $('gotext').textContent === 'Start hunting';
new MutationObserver((_, o) => { if (!ready()) return; o.disconnect(); const here = spots().find(b => b.getAttribute('aria-pressed') === 'true')?.textContent, L = been(); if (here && !L.includes(here)) try { localStorage.setItem(BEEN, JSON.stringify([...L, here])) } catch { } }).observe($('gotext'), { childList: true, characterData: true, subtree: true });
$('places')?.addEventListener('click', e => { const b = e.target.closest('button'); if (!b || navigator.onLine || b.getAttribute('aria-pressed') === 'true' || been().includes(b.textContent)) return; e.stopImmediatePropagation(); e.preventDefault(); $('placeis').textContent = `${b.textContent}: you need a signal the first time you hunt here.` }, true);

if (!await files()) { navigator.storage?.persist?.().catch(() => { }); import('./game.js').catch(e => { console.error(e); $('gotext').textContent = 'Could not load. Tap to try again.'; $('go').disabled = false; $('go').onclick = () => location.reload() }) }
