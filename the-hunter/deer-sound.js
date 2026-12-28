// What a whitetail sounds like. Plays recorded calls and hoof sounds in time with deer-behavior.js and deer-motion.js.
//   const sound = new DeerSound('sounds.json');           // list of clips; more lists can follow. A list may carry its clips inside itself as base64 under `packed`: an artifact holds 512 files at most
//   button.onclick = () => sound.unlock();                 // phones only allow sound after a tap
//   const voice = sound.voice(motion, brain, { size, sex, years });   // one per deer
//   each frame, after brain.update(dt):  voice.update(dt);  sound.listen(camera);
// A call can also be asked for by hand: voice.say('snort').
export const LOUD = { snort: 1, wheeze: 1.2, grunt: 1.7, tending: 1.8, contact: 1.5, bleat: 1.9, bawl: 1, sniff: 1.2, step: .55, stomp: 1.5, paw: .8, rub: 1.1, crop: .8, clash: 1.4, hoggrunt: .8, squeal: .7, woof: 1, howl: 1.1, yip: 1, bark: .7, quack: .7, woodduck: .6, wings: .6, splash: .6, dogbark: .8, houndbark: .85, houndbay: .9, dogwhine: .35, dogpant: .22, dogshake: .5, whistle: .5 };   // against each other, from field descriptions
export const FAR = { snort: 7, bawl: 7, wheeze: 4, stomp: 3, clash: 6, hoggrunt: 3, squeal: 8, woof: 6, howl: 26, yip: 24, bark: 12, quack: 9, woodduck: 8, wings: 5, splash: 4, dogbark: 12, houndbark: 14, houndbay: 20, dogwhine: 3, dogpant: 1.5, dogshake: 2, whistle: 6 };   // metres at which a call starts to fade; the rest use 2
export class DeerSound {
  constructor(...lists) { this.lists = lists; this.clips = {}; this.last = {}; this.on = false; this.ctx = null; this.playing = 0; }
  async unlock() {
    this.on = true; if (this.ctx) { await this.ctx.resume(); return; }
    const C = window.AudioContext || window.webkitAudioContext; if (!C) return; if (navigator.audioSession) navigator.audioSession.type = 'playback';   // iPhone: play even with the ring switch on silent
    this.ctx = new C(); this.ctx.resume(); const lim = this.ctx.createDynamicsCompressor(); lim.threshold.value = -8; lim.ratio.value = 8; this.out = this.ctx.createGain(); this.out.connect(lim).connect(this.ctx.destination);
    await Promise.all(this.lists.map(async list => { const base = new URL(list, document.baseURI), names = await (await fetch(base)).json(); await Promise.all(Object.entries(names.clips).map(async ([k, files]) => { this.clips[k] = (await Promise.all(files.map(async f => { try { const p = names.packed?.[f], b = p ? Uint8Array.from(atob(p), c => c.charCodeAt(0)).buffer : await (await fetch(new URL(f, base))).arrayBuffer(); return await new Promise((y, n) => this.ctx.decodeAudioData(b, y, n)); } catch (e) { console.error('sound', f, e); } }))).filter(Boolean); })); }));
  }
  mute() { this.on = false; if (this.ctx) this.ctx.suspend(); }
  has(k) { return !!(this.clips[k] && this.clips[k].length); }
  // position: metres in the scene. rate: 1 = as recorded; bigger deer are pitched lower
  play(k, position, { gain = 1, rate = 1, wait = 0 } = {}) {
    if (!this.on || !this.ctx || !this.has(k) || this.playing > 20) return 0;
    const set = this.clips[k]; let i = Math.floor(Math.random() * set.length); if (set.length > 1 && i === this.last[k]) i = (i + 1) % set.length; this.last[k] = i;
    const s = this.ctx.createBufferSource(), g = this.ctx.createGain(), p = this.ctx.createPanner(); s.buffer = set[i]; s.playbackRate.value = rate; g.gain.value = (LOUD[k] ?? .5) * gain; p.panningModel = 'equalpower'; p.distanceModel = 'inverse'; p.refDistance = FAR[k] || 2; p.rolloffFactor = 1;
    if (p.positionX) { p.positionX.value = position.x; p.positionY.value = position.y; p.positionZ.value = position.z; } else p.setPosition(position.x, position.y, position.z);
    s.connect(g).connect(p).connect(this.out); this.playing++; s.onended = () => { this.playing--; p.disconnect(); }; s.start(this.ctx.currentTime + wait); return set[i].duration / rate;
  }
  listen(camera) { if (!this.ctx) return; const L = this.ctx.listener, e = camera.matrixWorld.elements, P = [e[12], e[13], e[14]], F = [-e[8], -e[9], -e[10]], U = [e[4], e[5], e[6]]; if (L.positionX) { [L.positionX.value, L.positionY.value, L.positionZ.value] = P; [L.forwardX.value, L.forwardY.value, L.forwardZ.value] = F; [L.upX.value, L.upY.value, L.upZ.value] = U; } else { L.setPosition(...P); L.setOrientation(...F, ...U); } }
  voice(motion, brain, about) { return new DeerVoice(this, motion, brain, about); }
}
class DeerVoice {
  constructor(sound, motion, brain, { size = 1, sex = 'doe', years = 3 } = {}) { Object.assign(this, { sound, m: motion, down: {}, sex }); this.pitch = Math.max(.86, Math.min(1.24, (sex === 'buck' ? 1 : 1.04) * (1.05 / size) ** .9 * (years < 2 ? 1.05 : 1))); this.at = motion.group.position.clone(); if (brain) brain.onsay = (k, o) => this.say(k, o); for (const k in motion.legs) this.down[k] = true; this.raked = {}; }
  mouth() { const h = this.m.b.head; h.updateWorldMatrix(true, false); const e = h.matrixWorld.elements; return this.at.set(e[12], e[13], e[14]); }
  say(k, { gain = 1, rate = 1, wait = 0 } = {}) { const body = k === 'rub' || k === 'crop' || k === 'sniff'; return this.sound.play(k, this.mouth(), { gain, wait, rate: rate * (body ? 1 : this.pitch) * (.97 + .06 * Math.random()) }); }
  // hooves: one sound each time a hoof meets the ground, louder the faster the deer is going
  update() { const m = this.m; for (const [k, L] of Object.entries(m.legs)) { const s = L.step; if (s && s.rake && this.raked[k] !== s && s.rake(s.on || 0)) { this.raked[k] = s; this.sound.play('paw', m.hoofAt(k, this.at), { rate: .94 + .12 * Math.random() }); }
      const d = L.planted; if (d && !this.down[k] && L.fold < .3) { const v = Math.min(1, m.v / 10), hard = this.hard === k; this.sound.play(hard ? 'stomp' : 'step', m.hoofAt(k, this.at), { gain: hard ? 1 : (.45 + 2.2 * v) * (L.front ? 1 : .8), rate: (.92 + .16 * Math.random()) / m.size ** .7 }); if (hard) this.hard = null; } this.down[k] = d; if (s && s.hard) this.hard = k; } }
}
