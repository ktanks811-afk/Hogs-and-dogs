// What the four deer calls sound like. Nothing here needs three.js, so the game can use it as it is.
//   const s = new CallSound(); button.onclick = () => s.unlock();      // phones only allow sound after a tap
//   s.say('grunt')   s.say('snort-wheeze')                             // play a real recording once; names are in CLIPS
//   s.tone = 0 | 1 | 2                                                 // grunt tube slide: buck, doe, fawn
//   s.blow('grunt', p)   s.blow('snort', p)   s.blow('wheeze', p)      // breath, 0 to 1, as often as it changes; 0 stops
//   s.clash(k)   s.tick(k)                                             // antlers: a hit, or tines slipping past each other
// Every sound is a recording of real whitetails. Show CREDITS wherever they play: most of the licenses need it.
// CC BY-NC means free use with credit, but NOT in a game that is sold or shows ads. CREDITS.md says what to replace first.
const CLIPS = ['grunt', 'grunt-short', 'grunt-long', 'grunt-roar', 'doe-1', 'doe-2', 'fawn-1', 'fawn-2', 'fawn-3', 'bleat', 'snort-wheeze', 'snort-1', 'snort-2', 'snort-3', 'alarm-1', 'rattle-spar', 'rattle-fight', ...[1, 2, 3, 4, 5, 6, 7].map(i => 'clash-' + i), ...[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map(i => 'tick-' + i)];
// A held button plays the start of a recording, then goes round its steady middle. from, len: that loop in seconds, as make.py cut it.
const HOLDS = { 'grunt-hold': { from: .28, len: .6046, gain: 1 }, 'doe-hold': { from: .35, len: .7842, gain: .8 }, 'fawn-hold': { from: .20, len: 0.8378, gain: .8 }, 'wheeze-hold': { from: .20, len: 2.9946, gain: .8 } };
const TONES = ['grunt-hold', 'doe-hold', 'fawn-hold'], link = n => `https://www.inaturalist.org/observations/${n}`;
export const CREDITS = {
  buck: { what: 'Buck grunt', by: 'Don Abrams', at: 'Alabama, 2026', license: 'CC BY-NC 4.0', url: link(343195262), did: 'The contact grunt is the recording itself. The longer tending grunt and the roar are the same grunt stretched, and the roar is also lowered.' },
  doe: { what: 'Doe grunt', by: 'Shannon @DirtNKids', at: 'Texas, 2023', license: 'CC BY-NC 4.0', url: link(163107914), did: 'A doe calling up her fawn.' },
  fawn: { what: 'Fawn mew', by: 'sofi v', at: 'Wisconsin, 2026', license: 'CC BY 4.0', url: link(366565665), did: 'A fawn, with the birds filtered out.' },
  bleat: { what: 'Bleat', by: 'Misti West', at: 'Pennsylvania, 2022', license: 'CC BY-NC 4.0', url: link(142529167), did: 'A young deer that had lost its mother, lowered and stretched to the length of a grown doe’s bleat.' },
  wheeze: { what: 'Snort-wheeze', by: 'Joanne Siderius', at: 'British Columbia, 2024', license: 'CC BY-NC 4.0', url: link(252317761), did: 'A buck marking a scrape, whole and in one piece.' },
  alarm: { what: 'Alarm snort', by: 'Kristi Zoebelein', at: 'Alabama, 2024', license: 'CC0', url: link(250326501), did: 'As recorded.' },
  hen: { what: 'Hen turkey yelps', by: 'michelle_lopez and truthseqr', at: 'Texas and California', license: 'CC0', url: link(252651053), did: 'Wild hens, background noise turned down.' },
  cluck: { what: 'Turkey clucks and purrs', by: 'annegp', at: 'Virginia', license: 'CC0', url: link(165915070), did: 'A feeding flock.' },
  tom: { what: 'Gobbles', by: 'truthseqr', at: 'California', license: 'CC0', url: link(346698737), did: 'Wild gobblers.' },
  putt: { what: 'Turkey alarm putts', by: 'jewels45', at: 'British Columbia', license: 'CC0', url: link(389697892), did: 'As recorded.' },
  antlers: { what: 'Antlers', by: 'bubolzpreserve', at: 'posted 2019', license: 'CC BY-NC 4.0', url: link(19992247), did: 'Whitetail bucks sparring. Light sparring is one unbroken stretch of it. For the hard fight, the long pauses are cut out and the hardest crash is put first.' },
};
export const LICENSES = { 'CC BY-NC 4.0': 'https://creativecommons.org/licenses/by-nc/4.0/', 'CC BY 4.0': 'https://creativecommons.org/licenses/by/4.0/', CC0: 'https://creativecommons.org/publicdomain/zero/1.0/' };

// Open hardwoods: a few soft early echoes off trunks, then a short dark tail.
function woods(ctx) {
  const R = ctx.sampleRate, n = Math.round(R * 1.3), b = ctx.createBuffer(2, n, R);
  for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); let lp = 0; for (let i = 0; i < n; i++) { const t = i / R; lp += ((Math.random() * 2 - 1) - lp) * (.10 + .35 * Math.exp(-t * 5)); d[i] = t < .03 ? 0 : lp * Math.exp(-t * 5.2) * .5; } for (let k = 0; k < 14; k++) d[Math.round(R * (.03 + .25 * Math.random()))] += (Math.random() - .5) * .8; }
  return b;
}
export class CallSound {
  constructor(base = './sounds/', only = null) { this.base = base; this.names = only ? [...new Set(only)] : [...CLIPS, ...Object.keys(HOLDS)];      // only: just these recordings, the way the game uses it
     this.tone = 0; this.clips = {}; this.voices = new Set(); this.held = {}; this.snorts = 0; this.loaded = false; }
  unlock(ctx) {
    if (this.ctx) { if (this.ctx.state !== 'running') this.ctx.resume?.(); return this.ready; }
    const K = globalThis.AudioContext || globalThis.webkitAudioContext; if (!ctx && !K) return Promise.resolve();
    if (!ctx && globalThis.navigator?.audioSession) navigator.audioSession.type = 'playback';           // iPhone: play even with the ring switch on silent
    const a = this.ctx = ctx || new K(); if (!ctx) a.resume();
    const lim = a.createDynamicsCompressor(); lim.threshold.value = -10; lim.ratio.value = 6; lim.attack.value = .004; lim.release.value = .12;
    this.out = a.createGain(); this.out.gain.value = .8; const echo = a.createConvolver(), wet = a.createGain(); echo.normalize = true; echo.buffer = woods(a); wet.gain.value = .30; this.out.connect(lim); this.out.connect(echo).connect(wet).connect(lim); lim.connect(a.destination);
    this.meter = a.createAnalyser(); this.meter.fftSize = 512; this.out.connect(this.meter);
    const get = async name => { try { const b = await this.#file(name); return await new Promise((y, n) => a.decodeAudioData(b, y, n)); } catch (e) { console.warn('call sound', name, e); } };
    return this.ready = Promise.all(this.names.map(async n => { this.clips[n] = await get('call-' + n); })).then(() => { this.loaded = true; });
  }
  // Fetch the files early (they are about 600 KB), so the first press of a button is not silent. Safe before a tap.
  preload() { for (const n of this.names) this.#file('call-' + n).catch(() => { }); }
  #file(name) { const f = this.files ||= {}; if (name.startsWith('call-t-')) return f[name] ||= (f.turkeys ||= fetch(new URL('../turkeys.json', new URL(this.base, document.baseURI))).then(r => r.json())).then(q => Uint8Array.from(atob(q.packed[name.slice(7)]), c => c.charCodeAt(0)).buffer).catch(e => { delete f[name]; delete f.turkeys; throw e }); return f[name] ||= fetch(`${this.base}${name}.mp3`).then(r => { if (!r.ok) throw Error(r.status); return r.arrayBuffer(); }).catch(e => { delete f[name]; throw e; }); }
  #voice(name, at, rate = 1) {
    const a = this.ctx, b = this.clips[name]; if (!b) return null; const s = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain(), v = { s, f, g, rate };
    s.buffer = b; s.playbackRate.value = rate; f.type = 'lowpass'; f.Q.value = .5; f.frequency.value = 12000; s.connect(f).connect(g).connect(this.out); s.start(at); this.voices.add(v); s.onended = () => { this.voices.delete(v); g.disconnect(); }; return v;
  }
  #end(v, t, tau = .03) { v.g.gain.setTargetAtTime(0, t, tau); try { v.s.stop(t + tau * 8); } catch { } this.voices.delete(v); }
  // Play a recording once. gain 1 is as loud as a call gets.
  say(name, { gain = 1, rate = 1, at } = {}) { if (!this.ctx) return null; const t = at ?? this.ctx.currentTime, v = this.#voice(name, t, rate); if (v) { v.g.gain.value = gain; } return v; }
  // Hold a call at breath p (0 to 1). More breath is louder, brighter and a little higher. A snort is one burst, so each new breath gives one.
  blow(kind, p, at) {
    if (!this.ctx) return; const t = at ?? this.ctx.currentTime, h = this.held[kind], q = Math.min(1, Math.max(0, p));
    if (q < .02) { if (h) { if (kind !== 'snort') this.#end(h.v, t); delete this.held[kind]; } return; }
    if (kind === 'snort') { if (!h && q > .25) this.held.snort = { v: this.say('snort-' + (1 + this.snorts++ % 3), { gain: .5 + .7 * q, at: t }) }; return; }
    const name = kind === 'wheeze' ? 'wheeze-hold' : TONES[this.tone]; let v = h?.v;
    if (h && h.name !== name) { this.#end(v, t); v = null; }
    if (!v) { v = this.#voice(name, t); if (!v) return; const H = HOLDS[name]; v.s.loop = true; v.s.loopStart = H.from; v.s.loopEnd = H.from + H.len; v.g.gain.setValueAtTime(0, t); this.held[kind] = { v, name }; }
    v.g.gain.setTargetAtTime(HOLDS[name].gain * (.12 + 1.0 * q ** 1.4), t, .012); v.f.frequency.setTargetAtTime(1500 + 9500 * q ** 1.5, t, .02); v.s.playbackRate.setTargetAtTime(.93 + .13 * q, t, .02);
  }
  hush() { if (!this.ctx) return; for (const v of [...this.voices]) this.#end(v, this.ctx.currentTime); this.held = {}; }
  // One real hit, picked at random and never the same one twice running.
  #hit(kind, n, gain, rate, at) { let i = 1 + Math.floor(Math.random() * n); if (i === this.last?.[kind]) i = i % n + 1; (this.last ||= {})[kind] = i; return this.say(`${kind}-${i}`, { gain, rate, at }); }
  clash(k = 1, at) { this.#hit('clash', 7, .35 + .9 * k, .95 + .1 * Math.random(), at); }
  tick(k = .4, at) { this.#hit('tick', 11, .12 + .65 * k, .95 + .15 * Math.random(), at); }
  loudness() { if (!this.meter) return 0; const d = this.buf ||= new Float32Array(this.meter.fftSize); this.meter.getFloatTimeDomainData?.(d); let e = 0; for (const x of d) e += x * x; return Math.sqrt(e / d.length); }
}

// What a hunter plays on each call. clips: [time, recording, speed, loudness]. notes: how the call is blown, for the hands and the reed: [start, length, breath, which].
export const PLAYS = {
  hencall: [
    { id: 'hyelp', name: 'Yelps', turkey: true, says: 'A hen looking for company.', when: 'Any time', clips: [[0, 't-yelp-2', 1, .85]], pushes: [0, .33, .66, 1.0, 1.35, 1.7, 2.05] },
    { id: 'hcluck', name: 'Cluck and purr', turkey: true, says: 'A hen that is content and feeding.', when: 'When he is close', clips: [[0, 't-cluck-1', 1, .7], [.75, 't-cluck-2', 1, .7], [1.4, 't-purr-1', 1, .8]], pushes: [0, .75, 1.4, 1.6, 1.8, 2.0] },
    { id: 'hcut', name: 'Cutting', turkey: true, says: 'A fired-up hen. Loud and fast.', when: 'When he is far off or not answering', clips: [[0, 't-cluck-1', 1.08, 1.1], [.2, 't-cluck-2', 1.1, 1.1], [.36, 't-cluck-3', 1.06, 1.15], [.62, 't-cluck-1', 1.12, 1.1], [.78, 't-cluck-2', 1.08, 1.1], [1.0, 't-cluck-3', 1.1, 1.15], [1.35, 't-yelp-1', 1.05, 1.05]], pushes: [0, .2, .36, .62, .78, 1.0, 1.35, 1.7, 2.05, 2.4, 2.75, 3.1] },
    { id: 'hgob', name: 'Gobble', turkey: true, says: 'Another gobbler on his ground.', when: 'To stir up a boss bird', clips: [[0, 't-gobble-1', 1.03, .9]], pushes: [0, .12, .24, .36, .48, .6, .72, .84] },
  ],
  grunt: [
    { id: 'contact', name: 'Contact grunt', tone: 0, says: 'One short grunt. “A buck is over here.”', when: 'All season, to turn a deer that is walking by', clips: [[0, 'grunt', 1, .85]], notes: [[0, .42, .55]] },
    { id: 'tending', name: 'Tending grunts', tone: 0, says: 'Grunts in step with a buck trailing a doe. The last one runs long.', when: 'The rut', clips: [[0, 'grunt-short', 1, .6], [.62, 'grunt', 1.04, .66], [1.24, 'grunt-short', .97, .62], [1.84, 'grunt', 1.02, .72], [2.5, 'grunt-short', 1.03, .7], [3.08, 'grunt-long', .97, .95]], notes: [[0, .28, .5], [.62, .38, .55], [1.24, .28, .5], [1.84, .38, .6], [2.5, .28, .55], [3.08, .92, .78]] },
    { id: 'roar', name: 'Buck roar', tone: 0, says: 'A buck that has lost his patience. The loudest thing on this table.', when: 'The rut only. It is too aggressive at other times', clips: [[0, 'grunt', .92, .95], [.62, 'grunt-roar', 1, 1.2]], notes: [[0, .42, .7], [.62, 1.7, 1]] },
    { id: 'doe', name: 'Doe grunt', tone: 1, says: 'A doe keeping in touch with her group.', when: 'All season', clips: [[0, 'doe-1', 1, .7], [1.5, 'doe-2', 1, .7]], notes: [[0, .55, .45], [1.5, .65, .5]] },
    { id: 'fawn', name: 'Fawn mew', tone: 2, says: 'Three small, high notes. “Where are you?”', when: 'When you are hunting does', clips: [[0, 'fawn-1', 1, .6], [1, 'fawn-2', 1, .65], [2, 'fawn-3', 1, .7]], notes: [[0, .5, .34], [1, .42, .38], [2, .46, .42]] },
  ],
  can: [
    { id: 'bleat', name: 'One bleat', says: 'A doe saying hello. One slow tip of the can.', when: 'All season. It calms deer', tips: [0] },
    { id: 'estrus', name: 'Estrus bleats', says: 'A doe ready to breed, calling three times.', when: 'The rut', tips: [0, 2.3, 4.6] },
  ],
  antlers: [
    { id: 'spar', name: 'Light sparring', says: 'Tines tickling. Young bucks testing each other, no anger in it.', when: 'Early season', clips: [[0, 'rattle-spar', 1, .8]], hits: 'spar' },
    { id: 'fight', name: 'Hard fight', says: 'A crash, then grinding and twisting. Two big bucks over a doe.', when: 'Before the rut and during it', clips: [[0, 'rattle-fight', 1, 1.15]], hits: 'fight' },
  ],
  wheeze: [
    { id: 'threat', name: 'Snort-wheeze', says: 'Three sharp snorts, then a long hiss. “Leave, or fight me.”', when: 'The rut, for a big buck that will not come closer', clips: [[0, 'snort-wheeze', 1, 1]], notes: [[.01, .14, .85, 'snort'], [.18, .14, .9, 'snort'], [.38, .15, .95, 'snort'], [.56, 3.5, .8, 'wheeze']] },
    { id: 'snort', name: 'Alarm snort', says: 'One loud blow. A deer that has smelled trouble.', when: 'After you have already spooked one, so it takes you for a deer', clips: [[0, 'alarm-1', 1, 1.5]], notes: [[0, .5, 1, 'snort']] },
  ],
};
const ease = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// Breath at time t of a note: a quick start, a slight swell, then it runs out.
export function breath(notes, t) { for (const [s, l, p, w] of notes) if (t >= s && t < s + l) { const u = t - s, k = w === 'wheeze' ? ease(0, .06, u) * (1 - .55 * ease(.25, 1, u / l)) * (1 - ease(l - .35, l, u)) : w === 'snort' ? ease(0, .015, u) * (1 - ease(l * .35, l, u)) : ease(0, .05, u) * (.88 + .12 * Math.sin(Math.PI * u / l)) * (1 - ease(l - .10, l, u)); return [p * k, w]; } return [0, notes.at(-1)[3]]; }
// The hits heard in the two rattling recordings, measured by rattle.py, so the antlers can move with them: [time, 'clash' | 'tick', strength]
const HITS = {spar: [[0.03, 'clash', 0.77], [0.95, 'tick', 0.59], [1.07, 'tick', 0.21], [1.3, 'clash', 0.91], [1.94, 'clash', 0.72], [2.22, 'tick', 0.46], [2.27, 'tick', 0.27], [2.49, 'tick', 0.32], [2.73, 'tick', 0.45], [2.82, 'clash', 1.0], [2.88, 'clash', 0.76], [2.97, 'clash', 0.74], [3.02, 'tick', 0.43], [4.07, 'tick', 0.43], [4.4, 'tick', 0.32], [4.59, 'tick', 0.33]], fight: [[0.08, 'clash', 0.84], [0.19, 'clash', 0.77], [0.24, 'tick', 0.43], [0.53, 'tick', 0.41], [0.71, 'tick', 0.53], [0.77, 'tick', 0.3], [0.85, 'tick', 0.38], [0.93, 'tick', 0.27], [1.03, 'tick', 0.31], [1.1, 'tick', 0.22], [1.87, 'clash', 1.0], [1.94, 'clash', 0.7], [2.64, 'clash', 0.63], [2.69, 'tick', 0.34], [2.91, 'clash', 0.64], [2.98, 'tick', 0.43], [3.3, 'clash', 0.64], [3.44, 'tick', 0.45], [3.59, 'tick', 0.19], [3.66, 'tick', 0.25], [3.93, 'tick', 0.35], [3.98, 'tick', 0.34], [4.2, 'clash', 0.87], [4.25, 'clash', 0.91], [4.38, 'tick', 0.25], [4.47, 'tick', 0.25], [4.62, 'tick', 0.29], [4.71, 'tick', 0.2], [4.79, 'tick', 0.26], [5.17, 'clash', 1.0], [5.22, 'tick', 0.58], [5.49, 'tick', 0.49], [5.56, 'tick', 0.36], [5.73, 'tick', 0.17], [5.79, 'tick', 0.38], [5.99, 'tick', 0.45], [6.09, 'clash', 0.99], [6.14, 'clash', 0.71], [6.23, 'clash', 0.79], [6.28, 'tick', 0.46]]};
export const bout = kind => HITS[kind];
