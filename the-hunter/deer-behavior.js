// What a whitetail does, on top of how it moves (deer-motion.js).
//   const b = new DeerBehavior(motion, { sex: 'buck' });
//   b.start('graze');  b.start('natural');  b.stop();  b.update(dt);     // update runs motion.update for you
// 'natural' lets the deer choose for itself. Every act is a short script: it sets goals for the head, ears, tail and trunk,
// springs carry the body there, and `yield` waits that many seconds.
export const ACTS = { natural: 'On its own', graze: 'Graze', alert: 'Alert', stomp: 'Stomp', flee: 'Flee', groom: 'Groom', bed: 'Bed down' };
export const RUT = { rub: 'Rub a tree', scrape: 'Scrape', trail: 'Trail a doe', curl: 'Lip curl', threat: 'Threaten' };
// calls a person can ask for: label, who gives it
export const CALLS = { snort: ['Snort', 'both'], contact: ['Doe grunt', 'doe'], bleat: ['Bleat', 'doe'], tending: ['Grunt', 'buck'], wheeze: ['Snort-wheeze', 'buck'] };
export const SAYS = { graze: 'Grazing', scan: 'Checking for danger', alert: 'Alert', stomp: 'Stomping', flee: 'Fleeing', groom: 'Grooming', bed: 'Lying down', bedded: 'Bedded, chewing cud', doze: 'Dozing', rise: 'Getting up', wander: 'Moving to feed', stand: 'Standing', rub: 'Rubbing a tree', scrape: 'Pawing a scrape', trail: 'Trailing a doe', curl: 'Testing scent', threat: 'Threatening a rival' };
const OFF = { n1: 0, n2: 0, n3: 0, hd: 0, yaw: 0, tilt: 0, busy: 0, ground: 0, clear: 0, roll: 0, arch: 0, sway: 0, earF: 0, earB: 0, tail: 0, wave: 0, flare: 0, tuck: 0, chew: 0, open: 0, tongue: 0, lick: 0, lip: 0, shut: 0, stiff: 0 };
const GRASS = { n1: -.58, n2: -.44, n3: -.30, hd: 0, busy: 1, ground: 1, dropF: .165, dropH: .015 };

// how the mouth moves with each call: [seconds, how far the jaw drops, upper lip, tongue]
const MOUTH = {
  bleat: [[0, .35], [.05, .82, .12, .12], [.26, .68, .10, .15], [.40, .42], [.52, 0]], contact: [[0, .30], [.08, .42], [.34, .30], [.50, 0]],
  tending: [[0, .34], [.06, .44, .10], [.24, .32], [.38, 0]], grunt: [[0, .30], [.06, .38, .08], [.20, .24], [.32, 0]],
  snort: [[0, .26, .22], [.13, .05, .05], [.30, 0]], wheeze: [[0, .20, .15], [.17, .05], [.33, .20, .15], [.50, .05], [.66, .36, .45], [1.6, .28, .40], [2.2, 0]],
  crop: [[0, .46, .20, .55], [.15, .06, .05, .1], [.24, 0]], lick: [[0, .30, 0, .5, .6], [.14, .34, 0, 1, 1], [.34, .16, 0, .5, .8], [.46, .30, 0, 1, 1], [.68, .12, 0, .2, .6], [.80, 0]], groom: [[0, .30, 0, .3], [.10, .36, 0, .62], [.30, .16, 0, .35], [.42, .05]],
  yawn: [[0, .25], [.35, .9, .25, .2], [1.1, 1.05, .35, .3], [1.6, .5, .1, .1], [1.9, 0]] };
export class DeerBehavior {
  constructor(motion, { sex = 'doe', random = Math.random } = {}) { Object.assign(this, { m: motion, sex, r: random, name: null, says: null, script: null, wait: 0, goal: { ...motion.pose }, vel: {}, rate: {}, fold: { LF: 0, RF: 0, LH: 0, RH: 0 }, folding: {}, haste: 1, prop: null }); for (const k in motion.pose) { this.vel[k] = 0; this.rate[k] = 5; } }
  // ---- control ----
  start(name) { if (name === this.name && this.script) return; const down = this.m.isDown; this.name = name; this.prop = null; this.haste = name === 'flee' ? 1.7 : 1; this.m.turn = 0; if (!this.keep) this.m.targetSpeed = 0;
    this.script = this.run(name, down); this.wait = 0; }
  stop() { if (!this.name && !this.script) return; this.m.targetSpeed = 0; this.m.turn = 0; this.talk = null; const down = this.m.isDown; this.name = null; this.prop = null; this.haste = 1; if (down) { this.script = this.run(null, true); this.wait = 0; } else { this.script = null; this.says = null; this.rest(); } }
  get busy() { return !!this.script; }
  rest(w = 5) { this.aim({ ...OFF, dropF: 0, dropH: 0 }, w); for (const k in this.m.legs) this.m.legs[k].stand = 0; }
  aim(goals, w = 5) { for (const k in goals) { this.goal[k] = goals[k]; this.rate[k] = w; } }
  // calls: the sound is played by deer-sound.js through onsay; the body moves whether or not there is sound
  say(k, o) { if (this.onsay) this.onsay(k, o); }
  *blow(n = 1) { for (let i = 0; i < n; i++) { this.aim({ hd: -.44, open: 0 }, 14); yield .10; this.utter('snort', { gain: i ? .85 : 1 }); this.aim({ hd: -.27, n1: .24 }, 24); yield .16; this.aim({ hd: -.34, n1: .28 }, 8); yield this.rnd(.55, 1.5); } }
  mouth(k) { this.talk = { k: MOUTH[k], i: 0, t: 0, w: k === 'yawn' ? 7 : k === 'lick' || k === 'groom' ? 15 : 26 }; }
  utter(k, o) { this.say(k, o); if (MOUTH[k]) this.mouth(k); }
  rnd(a, b) { return a + (b - a) * this.r(); }
  *run(name, down) { if (down) yield* this.rise(); if (!name) { this.script = null; this.says = null; this.rest(); return; } if (!down) this.rest(name === 'flee' ? 9 : 5);
    if (this.m.v > .05 && name !== 'flee') { this.m.targetSpeed = 0; while (this.m.v > .02 || Object.values(this.m.legs).some(L => L.step || !L.planted)) yield .05; }
    if (name === 'natural') { for (;;) yield* this.choose(); } for (;;) { yield* this[name](true); } }
  update(dt) {
    if (this.talk) { const T = this.talk; while (T.i < T.k.length && T.t >= T.k[T.i][0]) { const [, open, lip = 0, tongue = 0, lick = 0] = T.k[T.i++]; this.aim({ open, lip, tongue, lick }, T.w); } T.t += dt; if (T.i >= T.k.length) this.talk = null; }
    this.wait -= dt; let guard = 0; while (this.script && this.wait <= 0 && guard++ < 50) { const s = this.script, n = s.next(); if (s !== this.script) continue; if (n.done) { this.script = null; break; } this.wait += Math.max(.001, n.value); }
    const P = this.m.pose, n = Math.max(1, Math.ceil(dt / .008)), h = dt / n; for (const k in P) { const w = this.rate[k]; for (let i = 0; i < n; i++) { this.vel[k] += ((this.goal[k] - P[k]) * w * w - 2 * w * this.vel[k]) * h; P[k] += this.vel[k] * h; } }
    for (const k in this.fold) { const f = this.fold[k], c = this.m.legs[k].fold, s = dt / (this.folding[k] || .6); this.m.legs[k].fold = c + Math.max(-s, Math.min(s, f - c)); }
    this.m.update(dt);
  }
  // ---- what comes next, when nobody is telling the deer ----
  *choose() { const x = this.r() * (this.sex === 'buck' ? 1.45 : 1); this.count = (this.count || 0) + 1;
    if (this.count === 1 || x < .46) yield* this.graze(); else if (x < .62) yield* this.wander(); else if (x < .74) yield* this.groom(); else if (x < .84) yield* this.look(); else if (x < .92) { yield* this.alert(); if (this.r() < .4) yield* this.flee(); }
    else if (x < 1) yield* this.bed(); else if (x < 1.18) yield* this.trail(); else if (x < 1.28) yield* this.curl(); else if (x < 1.36) yield* this.scrape(); else yield* this.threat(); this.rest(4); yield this.rnd(.4, 1.4); }

  // ---- calm ----
  flick() { this.m.life.tail = this.m.time; }   // quick side-to-side tail wag
  *wander() { const m = this.m; this.says = 'wander'; this.rest(3); m.targetSpeed = this.rnd(.85, 1.2); for (let i = 0, n = 2 + this.r() * 3; i < n; i++) { m.turn = this.rnd(-.45, .45); if (this.sex === 'doe' && this.r() < .16) this.utter('contact'); yield this.rnd(.8, 1.8); } m.turn = 0;
    m.targetSpeed = 0; yield 1.1; yield* this.look(); }
  *look() { this.says = 'scan'; this.aim({ n1: .12, n2: .04, hd: -.14, busy: .9, earF: .7, chew: 0 }, 7); for (let i = 0; i < 3; i++) { this.aim({ yaw: this.rnd(-.75, .75) }, 8); yield this.rnd(.9, 2.2); } this.aim({ yaw: 0, earF: 0 }, 5); }
  // head down cropping, a step, up again fast to look round while chewing, tail flick, and down
  *graze(on) { const m = this.m; let side = this.r() < .5 ? 1 : -1;
    for (let bout = 0, n = on ? 1 : 2; bout < n; bout++) { this.says = 'graze'; m.foot('LF', side * .10); m.foot('RF', -side * .10, .34, .42); yield .25; this.aim({ ...OFF, ...GRASS, yaw: this.rnd(-.25, .25) }, 3.6); yield 1.25;
      for (let i = 0, c = 5 + this.r() * 5; i < c; i++) { this.aim({ yaw: this.rnd(-.42, .42) }, 3.5); this.utter('crop'); yield .22; this.aim({ chew: .6 }, 16); yield .06; this.aim({ hd: GRASS.hd + .16, n3: GRASS.n3 + .04 }, 15); yield .13; this.aim({ hd: GRASS.hd, n3: GRASS.n3 }, 7); yield this.rnd(.25, .7);
        if (this.r() < .34) { m.targetSpeed = .5; m.turn = this.rnd(-.8, .8); yield this.rnd(.9, 1.7); m.targetSpeed = 0; m.turn = 0; side = -side; m.legs.LF.stand = side * .10; m.legs.RF.stand = -side * .10; yield .9; } }
      this.says = 'scan'; this.aim({ ...OFF, dropF: 0, dropH: 0, n1: .12, n2: .04, hd: -.12, busy: 1, earF: .8, chew: .9 }, 6.5); this.aim({ yaw: this.rnd(-.7, .7) }, 6); yield this.rnd(1.2, 2.4); this.aim({ yaw: this.rnd(-.8, .8), earF: this.rnd(.2, .9) }, 8); yield this.rnd(1, 2.6); this.flick(); yield .5; if (this.r() < .55) yield* this.lick(); } }
  *lick() { this.aim({ chew: 0 }, 10); yield .15; this.mouth('lick'); yield 1; }   // tongue up over the nose, twice
  *groom() { const s = this.r() < .5 ? 1 : -1; this.says = 'groom'; this.aim({ busy: 1, yaw: s * 3.0, n1: -.42, n2: -.22, n3: -.10, hd: -.10, tilt: -s * .15, arch: 0, roll: s * .03, earB: .5 }, 3.8); yield 1.3; for (let i = 0; i < 7; i++) { this.mouth('groom'); this.aim({ hd: .02, n1: -.36 }, 11); yield .24; this.aim({ hd: -.16, n1: -.45 }, 11); yield .26; if (i === 3) { this.aim({ yaw: s * 2.75, n1: -.6 }, 4); yield .5; } } this.rest(4); yield 1.2; }

  // ---- danger ----
  *alert(on) { const s = this.r() < .5 ? 1 : -1, at = s * this.rnd(.15, .6); this.says = 'alert'; const high = { n1: .30, n2: .10, n3: .02, hd: -.36, busy: 1, earF: 1, earB: 0, chew: 0, yaw: at, tail: .10 }; this.aim({ ...OFF, dropF: 0, dropH: 0, ...high }, 10); yield this.rnd(2, 3.2);
    this.aim({ n1: -.45, n2: -.2, hd: .30 }, 5); yield .75; this.aim(high, 13); yield this.rnd(1, 1.8);   // pretends to feed, then snaps back up
    this.aim({ sway: .02 * s, yaw: at + .25 * s, tilt: .1 * s }, 5); yield .7; this.aim({ sway: -.02 * s, yaw: at - .2 * s, tilt: -.1 * s }, 5); yield .7; this.aim({ ...high, sway: 0, tilt: 0 }, 6); yield .6;   // sways to judge distance
    yield* this.stomp(); yield* this.blow(2 + Math.floor(this.r() * 2)); this.aim({ stiff: 1, tail: .42 }, 6); this.m.targetSpeed = .62; yield 2.6; this.m.targetSpeed = 0; yield 1.6; if (on) { this.aim({ tail: 0, stiff: 0 }, 4); yield .8; } }
  *stomp() { this.says = 'stomp'; this.aim({ n1: .28, n2: .10, n3: .02, hd: -.34, busy: 1, earF: 1, tail: .38 }, 9); yield .5; let k = this.r() < .5 ? 'LF' : 'RF'; for (let i = 0; i < 3; i++) { this.m.stomp(k); yield this.rnd(1.15, 1.7); if (i === 1) yield* this.blow(1); if (this.r() < .4) k = k === 'LF' ? 'RF' : 'LF'; } this.says = 'alert'; }
  // does nearly always run with the flag up; bucks often clamp the tail and slip away
  *flee(on) { const m = this.m, flag = this.flag ?? (this.r() < (this.sex === 'doe' ? .9 : .45)); this.says = 'flee'; this.aim({ ...OFF, dropF: 0, dropH: 0, busy: 1, flare: flag ? 1 : 0, tuck: flag ? 0 : 1 }, 9); this.utter('snort'); m.targetSpeed = 10.5; yield 1.5; if (this.r() < .6) this.utter('snort', { gain: .8 });
    for (let i = 0; on || i < 4; i++) { m.turn = this.rnd(-.5, .5); yield this.rnd(.3, .8); m.turn = 0; m.jump(this.rnd(.40, .75)); while (m.plan) yield .05; yield this.rnd(.5, 1.1); }   // every few strides, one high bound
    m.targetSpeed = 0; yield 2.6; this.aim({ flare: 0, tuck: 0, tail: .3 }, 3); yield* this.look(); }

  // ---- resting: knees first going down, rump first getting up ----
  *bed(on) { const m = this.m, [front, rear] = m.lie.map(d => d + .022), F = (o, T) => { for (const k in o) { this.fold[k] = o[k]; this.folding[k] = T; } }; this.side = this.r() < .5 ? 1 : -1;
    this.says = 'bed'; this.aim({ ...OFF, ...GRASS, dropF: .10 }, 3.2); yield 1.5; for (const [k, w] of [['LH', 0], ['RH', .42]]) m.foot(k, .17, .4, w); yield 1.0; this.aim({ ground: 0, n1: -.18, n2: -.12, n3: -.1, hd: .2 }, 3); this.haste = 1;
    F({ LF: 1 }, .75); this.aim({ dropF: .27 }, 4.2); yield .42; F({ RF: 1 }, .75); yield .85; F({ LH: 1, RH: 1 }, 1.0); this.aim({ dropH: rear, dropF: front, n1: 0, n2: 0, n3: 0, hd: 0 }, 4.0); yield .5; this.aim({ roll: this.side * .13 }, 3); yield 1.3; this.aim({ dropH: rear, dropF: front }, 5);
    this.says = 'bedded'; for (let i = 0; on || i < 3; i++) { this.aim({ busy: 1, chew: .9, earF: 0, n1: -.05, n2: -.05, hd: .06, shut: 0, yaw: this.rnd(-.6, .6) }, 4); yield this.rnd(3, 5); this.aim({ yaw: this.rnd(-.9, .9), chew: .9 }, 6); yield this.rnd(2, 4);
      if (i % 3 === 1) { this.says = 'doze'; this.aim({ chew: 0, shut: .82, n1: -.22, n2: -.15, hd: .10, yaw: this.side * .5 }, 1.6); yield this.rnd(4, 6); this.aim({ shut: 0, n1: .1, hd: -.1, earF: 1 }, 9); yield 1.0; this.aim({ hd: .12, shut: .7, earF: 0, earB: .5 }, 4); this.mouth('yawn'); yield 1.9; this.aim({ hd: 0, shut: 0, earB: 0 }, 6); yield .4; yield* this.lick(); this.says = 'bedded'; } }
    yield* this.rise(); }
  *rise() { const h = this.haste, F = (o, T) => { for (const k in o) { this.fold[k] = o[k]; this.folding[k] = T / h; } }; this.says = 'rise'; this.aim({ ...OFF, busy: 1, n1: -.30, n2: -.12, hd: .15 }, 5 * h); this.aim({ dropF: Math.min(this.goal.dropF, .40) }, 5 * h); yield .4 / h;
    F({ LH: 0, RH: 0 }, .85); this.aim({ dropH: .0 }, 4.6 * h); this.aim({ dropF: .27 }, 4.2 * h); yield .95 / h; F({ LF: 0 }, .5); yield .30 / h; F({ RF: 0 }, .5); this.aim({ dropF: 0, n1: .05, n2: 0, hd: -.05 }, 5 * h); yield .75 / h;
    while (this.m.isDown) yield .05; for (const k in this.m.legs) this.m.legs[k].stand = 0; if (h > 1) return; yield .5; this.aim({ arch: -.13, n1: .22, hd: -.1, tail: .35 }, 3); yield 1.3; this.aim({ arch: 0, n1: 0, hd: 0, tail: 0 }, 4); this.flick(); yield .8; }

  // ---- rut, bucks only ----
  *trail(on) { const m = this.m; this.says = 'trail'; this.aim({ ...OFF, ...GRASS, dropF: .06, hd: .22, clear: .10, n1: -.46, n2: -.32, n3: -.22, tail: .30, earB: .25 }, 4); yield .9; for (let i = 0; i < 6; i++) { m.targetSpeed = this.rnd(1.2, 1.75); m.turn = (i % 2 ? 1 : -1) * this.rnd(.2, .6); this.aim({ yaw: this.rnd(-.3, .3) }, 5); for (let g = 0; g < 2; g++) { this.utter('tending'); yield this.rnd(.45, .8); } } m.turn = 0; m.targetSpeed = 0; yield 1.2; yield* this.curl(); }
  *curl() { this.says = 'curl'; this.aim({ ...OFF, ...GRASS }, 4); yield 1.2; this.say('sniff'); yield .7; this.aim({ ...OFF, dropF: 0, dropH: 0, busy: 1, n1: .16, n2: .10, n3: .06, hd: .52, lip: 1, open: .40, earB: .45, shut: .35 }, 4.2); yield 1.2; for (let i = 0; i < 3; i++) { this.aim({ yaw: this.rnd(-.25, .25), hd: this.rnd(.46, .60) }, 2.4); yield 1.3; } this.rest(4); yield 1.2; }
  *scrape() { const m = this.m; this.says = 'scrape'; this.aim({ ...OFF, busy: 1, n1: -.34, n2: -.22, n3: -.16, hd: .16, dropF: .03, earB: .35, tail: .15 }, 4); yield .9; let k = this.r() < .5 ? 'LF' : 'RF'; for (let j = 0; j < 2; j++) { for (let i = 0; i < 4; i++) { m.paw(k); yield .84; } yield .4; k = k === 'LF' ? 'RF' : 'LF'; }
    this.aim({ ...OFF, ...GRASS }, 4); yield 2; m.foot('LH', .13); m.foot('RH', .13, .34, .4); this.aim({ ...OFF, dropF: 0, busy: 1, n1: .05, dropH: .09, tail: .55 }, 4); yield 3.2; m.legs.LH.stand = m.legs.RH.stand = 0; this.aim({ dropH: 0, tail: 0 }, 4); yield 1; }
  // forehead and antler bases against a young tree, in hard up-and-down strokes
  *rub() { this.says = 'rub'; this.prop = 'tree'; const m = this.m, low = { ...OFF, busy: 1, n1: -.58, n2: -.34, n3: -.20, hd: -.12, earB: .8, dropF: .05, shut: .3 }; m.foot('LF', .09); m.foot('RF', -.07, .34, .4); this.aim(low, 4); yield 1.3;
    for (let j = 0; j < 3; j++) { for (let i = 0, n = 5 + this.r() * 4; i < n; i++) { const t = this.rnd(-.10, .10); this.aim({ n1: low.n1 + .17, n2: low.n2 + .08, hd: low.hd - .05, tilt: t, yaw: t }, 11); this.say('rub', { rate: 1.05 }); yield .30; this.aim({ n1: low.n1 - .08, n2: low.n2 - .05, hd: low.hd + .05, tilt: -t, yaw: -t }, 11); this.say('rub', { rate: .95 }); yield .30; } this.aim({ n1: -.36, n2: -.2, hd: 0 }, 5); yield this.rnd(.8, 1.4); } }
  *threat() { const m = this.m, s = this.r() < .5 ? 1 : -1; this.says = 'threat'; this.aim({ ...OFF, busy: 1, n1: -.26, n2: -.16, n3: -.10, hd: .05, earB: 1, yaw: s * .45, stiff: 1, tuck: 1, dropF: 0 }, 4); yield 1.8; m.targetSpeed = .55; m.turn = -s * .35; yield 4; m.targetSpeed = 0; m.turn = 0; yield .9;
    this.aim({ n1: -.60, n2: -.32, n3: -.2, hd: -.35, yaw: s * .1 }, 6); yield .6; this.utter('grunt'); yield .55; this.utter('wheeze'); yield 2.3; for (let i = 0; i < 2; i++) { this.aim({ yaw: s * .3, tilt: .25 * s }, 8); yield .4; this.aim({ yaw: -s * .2, tilt: -.25 * s }, 8); yield .4; } yield .5; }
}
