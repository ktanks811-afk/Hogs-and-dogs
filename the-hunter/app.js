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
if (!installed && apple) { $('addhow').hidden = false }
addEventListener('beforeinstallprompt', e => { e.preventDefault(); if (installed) return; const b = $('add'); b.hidden = false; b.onclick = async () => { b.hidden = true; e.prompt() } });
addEventListener('appinstalled', () => { $('add').hidden = true });

// ---------- sound and updates when the player leaves and comes back (never while they are making their hunter) ----------
const wake = () => { const c = window.hunt?.sound?.ctx; if (c && c.state !== 'running' && c.state !== 'closed') c.resume().catch(() => { }) };
document.addEventListener('visibilitychange', () => { if (document.hidden) { window.hunt?.sound?.ctx?.suspend().catch(() => { }); return } wake(); if (reg && !moving && window.hunt && $('gotext').textContent === 'Start hunting' && !window.hunt.newlife?.on) newer().catch(() => { }) });
addEventListener('pointerdown', wake, true); addEventListener('gesturestart', e => e.preventDefault());

if (!await files()) { navigator.storage?.persist?.().catch(() => { }); import('./game.js').catch(e => { console.error(e); $('gotext').textContent = 'Could not load. Tap to try again.'; $('go').disabled = false; $('go').onclick = () => location.reload() }) }
