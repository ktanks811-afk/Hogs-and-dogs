// What every place outside the Alabama woods shares: the same questions answered as WoodsMap (see woods-map.js), with one flat water level,
// a hunting camp, two stands, a road, trails and named spots. place-swamp.js and place-farm.js fill in the land itself.
//
//   class Swamp extends Place { constructor() { super({ course, level, road, trails, stands, ... }) } }
//   _shore(x, z)     metres to the nearest water's edge: negative in the water, positive on land
//   _raw(x, z)       the land with no water cut into it
//   map.ducks        ponds and sloughs that hold ducks: [{ x, z, r, kind, n }]
//   map.blocks       solid boxes a walker can't pass: [{ x, z, a, w, d }]   (half sizes)
import { WoodsMap, setCourse, S, mix, noise, hash, rng, smooth, Lines, SIZE, EDGE, HALF } from './woods-map.js';

export const CAMP = { x: 183, z: 163, a: .22, r: 10.5 };
export const inside = (o, x, z, rag = 2) => { const c = Math.cos(o.a || 0), s = Math.sin(o.a || 0), dx = x - o.x, dz = z - o.z, u = Math.abs(dx * c + dz * s) / o.w, v = Math.abs(-dx * s + dz * c) / o.l; return (1 - (o.round ? Math.hypot(u, v) : Math.pow(u ** 6 + v ** 6, 1 / 6))) * Math.min(o.w, o.l) + rag * noise(x * .07, z * .07, 5) + rag * .35 * noise(x * .3, z * .3, 6) };
export const pick = (r, t) => { for (let i = 0; i < t.length; i += 2) if ((r -= t[i + 1]) < 0) return t[i]; return t[t.length - 2] };
const slopeOf = f => z => (f(z + .5) - f(z - .5));

export class Place extends WoodsMap {
  constructor(o) {
    setCourse({ x: o.course, slope: slopeOf(o.course) }); super(true); Object.assign(this, o.look); this.level = o.level; this.blocks = []; this.ducks = [];
    this.road = smooth(o.road); const T = this.trails = o.trails.map(p => smooth(p)); this._road = new Lines([this.road], 14); this._trail = new Lines(T, 6);
    const y = this._raw(CAMP.x, CAMP.z) + .5, c = Math.cos(CAMP.a), s = Math.sin(CAMP.a), at = (u, v) => [CAMP.x + u * c + v * s, CAMP.z - u * s + v * c]; this.camp = { ...CAMP, y, at, fire: at(2.3, 5.9), stumps: [at(3.9, 6.3), at(1.0, 7.0)], wood: at(-4.6, .4) };
    this.stands = o.stands; this.grid = new Map(); this._layout?.(); this._plant(); this._extras();
    this.spots = [{ id: 'gate', name: o.gate, kind: 'start', x: 199, z: 186, look: [196, 120] }, { id: 'camp', name: 'Hunting camp', kind: 'camp', x: at(3.6, 9.4)[0], z: at(3.6, 9.4)[1], look: at(.9, 2) }, ...this.stands.map(s => ({ ...s, kind: 'stand' })), ...o.spots];
    for (const s of this.spots) if (!['stand', 'start', 'camp'].includes(s.kind)) {          // step aside if a tree blocks the view
      let best = 1e9, to; for (let i = -6; i <= 6; i++) for (let j = -6; j <= 6; j++) { const x = s.x + i, z = s.z + j, L = Math.hypot(s.look[0] - x, s.look[1] - z), ux = (s.look[0] - x) / L, uz = (s.look[1] - z) / L; let c = Math.hypot(i, j) * .1 + (this.waterAt(x, z) !== null ? 6 : 0); for (const t of this.near(x, z, 11)) { const f = (t.x - x) * ux + (t.z - z) * uz, n = Math.abs((t.x - x) * uz - (t.z - z) * ux), w = t.h * (t.h < 8 ? .33 : .03) + .8; if (Math.hypot(t.x - x, t.z - z) < 1.6 + (t.h < 8 ? 1 : 0)) c += 5; if (f > 0 && n < w + f * .25) c += 4 / (1 + f) } if (c < best) { best = c; to = [x, z] } } s.x = to[0]; s.z = to[1];
    }
    this.sign = { ...o.sign, rub: this.rubs.map(t => [t.x, t.z]), scrape: this.scrapes.map(s => [s.x, s.z]), trail: T };
  }

  // ---- ground ----
  bed() { return this.level - .34 }                      // the water is level everywhere; its bottom is worked out in heightAt
  creekD(x, z) { const s = this._shore(x, z); return s > 0 ? 3.4 + s : Math.max(0, 3.4 + s * .3) }
  _level(x, z, h) {                                      // the camp pad, then road and trails worn into the ground
    let f = S(-4.5, .5, CAMP.r - Math.hypot(x - CAMP.x, z - CAMP.z)); if (f) h = mix(h, this.camp.y + .05 * noise(x * .3, z * .3, 8), f);
    const rd = this._road.dist(x, z); if (rd < 7) { h = mix(this._raw(this._road.px, this._road.pz) + (this.roadUp || 0), h, S(1.9, 7, rd)); h -= .10 * (1 - S(1.6, 3.2, rd)) + .07 * Math.exp(-(((rd - .85) / .26) ** 2)); h += .1 * Math.exp(-(((rd - 3.4) / .8) ** 2)) }
    const td = this._trail.dist(x, z); if (td < 1) h -= .05 * (1 - S(.1, .8, td)); return h;
  }
  heightAt(x, z) { const s = this._shore(x, z); let h = this._level(x, z, this._raw(x, z)); if (s < 7) h = mix(this.level - this._deep(x, z, s), h, S(-.6, this.bank || 5, s)); return h }

  // ---- things ----
  _clear(x, z, pad) { return this.roadD(x, z) < 3.1 + pad || this.trailD(x, z) < .75 + pad * .4 || this.edgeOf(x, z) > -1.2 - pad || this.campD(x, z) < 1.5 || this.stands.some(s => Math.hypot(x - s.x, z - s.z) < (s.kind === 'house' ? 3.6 : 1.6)) || this._lane(x, z) || (this.keepOff || []).some(b => Math.hypot(x - b.x, z - b.z) < b.r + pad) || this.blocks.some(b => Math.hypot(x - b.x, z - b.z) < Math.hypot(b.w, b.d) + 2 + pad) }
  _add(x, z, kind, s) { const [r, h] = SIZE[kind]; this.trees.push({ x, z, y: 0, kind, s, r: r * s, h: h * s, a: hash(x * 97, z * 89, 3) * 6.283 }) }
  _planted() {                                           // after the last _add
    const g = [199, 186], dx = CAMP.x - g[0], dz = CAMP.z - g[1], L = Math.hypot(dx, dz); this.trees = this.trees.filter(t => { const u = ((t.x - g[0]) * dx + (t.z - g[1]) * dz) / L, n = Math.abs((t.x - g[0]) * dz - (t.z - g[1]) * dx) / L; return Math.abs(t.x) < EDGE && Math.abs(t.z) < EDGE && !(u > 0 && u < L && n < 3.2) });
    for (const t of this.trees) { t.y = this.heightAt(t.x, t.z); t.keep = hash(t.x * 31, t.z * 37, 61); const k = Math.floor(t.x / 10) * 4096 + Math.floor(t.z / 10); let a = this.grid.get(k); if (!a) this.grid.set(k, a = []); a.push(t) }
  }
  _extras() {
    const r = rng(this.seed || 91), H = (x, z) => this.heightAt(x, z), Lg = this.logs = []; this.rocks = [];
    const free = (x, z, len, a) => { for (let t = -.5; t <= .5; t += .125) { const px = x + Math.cos(a) * len * t, pz = z + Math.sin(a) * len * t; if (this.near(px, pz, .75).length || this.campD(px, pz) < 2 || this.roadD(px, pz) < 2.6 || this.edgeOf(px, pz) > -1 || this.openAt?.(px, pz) || this._shore(px, pz) < -11 || this.stands.some(s => Math.hypot(px - s.x, pz - s.z) < 4)) return false } return true };
    const lay = (x, z, a, len, rad) => { const c = Math.cos(a) * len / 2, s = Math.sin(a) * len / 2, y0 = H(x - c, z - s), y1 = H(x + c, z + s), y = Math.max((y0 + y1) / 2, H(x, z) - rad * .5, this._shore(x, z) < -1 ? this.level - rad * .9 : -9); Lg.push({ x, z, a, len, r: rad, y: y + rad * .72, pitch: this._shore(x, z) < -1 ? .03 : Math.atan2(y1 - y0, len) }) };      // a log in the water floats low
    for (let n = 0; n < 2500 && Lg.length < (this.logN || 80); n++) { const x = (r() - .5) * 2 * HALF, z = (r() - .5) * 2 * HALF, a = r() * 6.283, len = 4 + r() * 9, rad = .12 + r() * .19; if (this.trailD(x, z) > 1.2 && free(x, z, len, a)) lay(x, z, a, len, rad) }
    this.stumps = this.camp.stumps.map(([x, z], i) => ({ x, z, y: H(x, z), a: i * 2.4 + 1, r: .25 })); for (let i = 20; i < this.road.length - 20 && this.stumps.length < 14; i += 11) { const x = this.road[i][0] + (i % 2 ? 1 : -1) * (4.2 + 3 * hash(i, 1, 95)), z = this.road[i][1] + 2 * hash(i, 2, 95); if (this.near(x, z, 1).length || this.roadD(x, z) < 3 || this._shore(x, z) < 3 || this.campD(x, z) < 1 || this.openAt?.(x, z) || Math.abs(x) > 245 || Math.abs(z) > 245) continue; this.stumps.push({ x, z, y: H(x, z), a: hash(i, 3, 95) * 6.28, r: .25 }) }
    for (let k = 0; k < 11; k++) { const a = k / 11 * 6.283, [fx, fz] = this.camp.fire, x = fx + Math.cos(a) * .56, z = fz + Math.sin(a) * .56; this.rocks.push({ x, z, y: H(x, z) + .03, s: .15 + .05 * hash(k, 3, 94), a: a * 3, ring: true }) }
    this.rubs = []; for (const t of this.trees) if (this.rubs.length < 12 && Math.abs(t.x) < 230 && Math.abs(t.z) < 230 && t.r < .09 && t.r > .022 && ['sapling', 'youngpine', 'cedar', 'holly'].includes(t.kind) && this.trailD(t.x, t.z) < 3 && !this.rubs.some(q => Math.hypot(q.x - t.x, q.z - t.z) < 14)) { t.rub = true; this.rubs.push(t) }
    this.scrapes = []; for (const T of this.trails) for (const f of [.2, .45, .75]) { const p = T[Math.floor(T.length * f)]; if (this._shore(...p) > 3 && Math.abs(p[0]) < 240 && Math.abs(p[1]) < 240) this.scrapes.push({ x: p[0] + .7, z: p[1] + .5, y: H(p[0] + .7, p[1] + .5), r: .42 + r() * .2, a: r() * 6.283 }) }
    for (const w of this.wallows || []) this.scrapes.push({ ...w, y: H(w.x, w.z), a: 0 });      // bare mud
    this._logs = new Map(); for (const l of Lg) for (let t = -.5; t <= .5; t += .05) { const k = Math.round((l.x + Math.cos(l.a) * l.len * t) / 4) * 4096 + Math.round((l.z + Math.sin(l.a) * l.len * t) / 4); let a = this._logs.get(k); if (!a) this._logs.set(k, a = new Set()); a.add(l) }
  }
}
export { S, mix, noise, hash, rng, SIZE, EDGE, HALF };
