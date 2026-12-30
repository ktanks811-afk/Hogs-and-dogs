// A light layer of polish over the whole game. It adds no models and no textures, so it costs a phone next to nothing.
//   createPolish(hunt)      once, after window.hunt is made
// Look: a soft dark edge round the picture and a fade from black when a hunt begins.   Menus: buttons press in, menus and the deer card ease in, a quiet tick on a tap.
// Feel: the phone buzzes with the shot (Android; iPhone has no vibration for web pages).   Sound: a gunshot rolls back off the hills, songbirds by day, crickets at first light and evening.
// Animals: where the map has coyotes, one howls far off now and then at first light and in the evening.
const R = (a, b) => a + (b - a) * Math.random(), LOW = ['dawn', 'evening'];
export function createPolish(hunt) {
  const { sound, gun, save, cam } = hunt, still = matchMedia('(prefers-reduced-motion: reduce)').matches, hud = document.getElementById('hud'); if (!hud) return;

  // ---------- look and menus ----------
  const css = document.createElement('style'); css.textContent = `#pol-edge,#pol-fade{position:absolute;inset:0;pointer-events:none}#pol-edge{background:radial-gradient(ellipse at center,transparent 56%,rgba(0,0,0,.14) 80%,rgba(0,0,0,.36) 100%);opacity:0;transition:opacity .6s}#pol-fade{background:#000;opacity:0}
@media(prefers-reduced-motion:no-preference){button{transition:scale .09s ease-out,filter .12s}button:active:not(:disabled){scale:.96;filter:brightness(1.2)}.sheet:not([hidden]){animation:pol-in .2s ease-out}#card:not([hidden]){animation:pol-pop .28s cubic-bezier(.2,1.3,.4,1)}}
@keyframes pol-in{from{opacity:0}}@keyframes pol-pop{from{opacity:0;scale:.9}}`; document.head.append(css);
  const edge = document.createElement('div'), fade = document.createElement('div'); edge.id = 'pol-edge'; fade.id = 'pol-fade'; hud.before(edge, fade);

  // ---------- sound ----------
  let noise = null, bugs = null, was = false, bird = R(3, 8), howl = R(60, 150), last = performance.now();
  const ctx = () => sound.on && sound.ctx && sound.ctx.state === 'running' && sound.out ? sound.ctx : null;
  const tick = () => { const c = ctx(); if (!c) return; const o = c.createOscillator(), g = c.createGain(), t = c.currentTime; o.type = 'triangle'; o.frequency.setValueAtTime(1500, t); o.frequency.exponentialRampToValueAtTime(700, t + .04); g.gain.setValueAtTime(.045, t); g.gain.exponentialRampToValueAtTime(.0005, t + .05); o.connect(g).connect(sound.out); o.start(t); o.stop(t + .06) };
  document.addEventListener('pointerdown', e => { const b = e.target.closest?.('button'); if (b && !b.disabled && !/^(fire|aim)$/.test(b.id)) tick() }, { passive: true });
  // the shot comes back off the far hillsides: two dull rolls of noise, later and softer
  const echo = loud => { const c = ctx(); if (!c || loud < .5) return; if (!noise) { noise = c.createBuffer(1, c.sampleRate * 1.6 | 0, c.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1 }
    for (const [wait, level, cut, pan] of [[R(.30, .42), .16, 900, R(-.7, .7)], [R(.75, 1.05), .09, 520, R(-.7, .7)]]) { const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), t = c.currentTime + wait; s.buffer = noise; f.type = 'lowpass'; f.frequency.value = cut; g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(level * Math.min(1.2, loud), t + .05); g.gain.exponentialRampToValueAtTime(.0001, t + 1.3);
      let end = g; if (c.createStereoPanner) { end = c.createStereoPanner(); end.pan.value = pan; g.connect(end) } s.connect(f).connect(g); end.connect(sound.out); s.start(t); s.stop(t + 1.4) } };
  const shot = gun.onShot; gun.onShot = o => { shot?.(o); try { echo(o.loud ?? 1); if (!still && navigator.vibrate && (o.loud ?? 1) > .2) navigator.vibrate(Math.round(30 + 40 * Math.min(1, o.kick ?? 1))) } catch (e) { } };
  // crickets: two voices, each a high tone that trills and comes in short chirps
  const crickets = c => { const out = c.createGain(); out.gain.value = 0; out.connect(sound.out); for (const [hz, trill, chirp, pan] of [[4250, 31, 1.7, -.5], [4680, 27, 2.3, .55]]) { const o = c.createOscillator(), a = c.createGain(), b = c.createGain(), l1 = c.createOscillator(), d1 = c.createGain(), l2 = c.createOscillator(), d2 = c.createGain(); o.frequency.value = hz; l1.frequency.value = trill; l2.type = 'square'; l2.frequency.value = chirp; a.gain.value = .5; b.gain.value = .5; d1.gain.value = .5; d2.gain.value = .5; l1.connect(d1).connect(a.gain); l2.connect(d2).connect(b.gain); let end = b; if (c.createStereoPanner) { end = c.createStereoPanner(); end.pan.value = pan; b.connect(end) } o.connect(a).connect(b); end.connect(out); o.start(); l1.start(); l2.start() } return out };
  // a songbird phrase: a few short whistles that slide in pitch
  const song = c => { const g = c.createGain(), n = 2 + Math.random() * 4 | 0, base = R(2600, 4600), level = R(.008, .022); let t = c.currentTime + .05, end = g; if (c.createStereoPanner) { end = c.createStereoPanner(); end.pan.value = R(-.9, .9); g.connect(end) } end.connect(sound.out); g.gain.value = 0;
    for (let i = 0; i < n; i++) { const o = c.createOscillator(), len = R(.05, .13), f = base * R(.8, 1.3); o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * R(.75, 1.35), t + len); g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(level, t + len * .3); g.gain.exponentialRampToValueAtTime(.0001, t + len); o.connect(g); o.start(t); o.stop(t + len + .02); t += len + R(.03, .12) } };

  setInterval(() => { const now = performance.now(), dt = Math.min(1, (now - last) / 1000), on = !!hunt.playing; last = now;
    if (on !== was) { was = on; edge.style.opacity = on ? 1 : 0; if (on && !still) { fade.style.transition = 'none'; fade.style.opacity = 1; requestAnimationFrame(() => requestAnimationFrame(() => { fade.style.transition = 'opacity 1.4s ease-out'; fade.style.opacity = 0 })) } }
    const c = ctx(); if (!c) return; const low = LOW.includes(save.time); if (!bugs && on && low) bugs = crickets(c); if (bugs) bugs.gain.setTargetAtTime(on && low ? .011 : 0, c.currentTime, .8); if (!on) return;
    if (!low && (bird -= dt) < 0) { bird = R(4, 13); song(c) }
    if (low && (howl -= dt) < 0) { howl = R(120, 300); if (sound.has('howl')) { const a = R(0, 6.28), d = R(150, 220); sound.play('howl', { x: cam.position.x + Math.cos(a) * d, y: cam.position.y, z: cam.position.z + Math.sin(a) * d }, { gain: 1.6 }) } }
  }, 250);
}
