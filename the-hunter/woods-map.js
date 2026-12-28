// The Alabama hunting property as plain data: ground height, trees, logs, trails and spots.
// No three.js in here, so deer AI and game rules can use it on their own.
//
//   import { WoodsMap } from './woods-map.js'
//   const map = new WoodsMap()
//   map.heightAt(x, z)          ground height in metres; +x is east, +z is south, y is up
//   map.trees                   [{ x, z, y, r, h, kind, s, a }]   r = trunk radius, h = height
//   map.logs                    [{ x, z, y, a, len, r }]          fallen trunks; a = heading
//   map.near(x, z, d)           trees within d metres (fast)
//   map.logAt(x, z)             height of a log's top above the ground here, 0 if there is none
//   map.waterAt(x, z)           creek surface height, or null on dry ground
//   map.zoneAt(x, z)            'plot' | 'bowplot' | 'bedding' | 'pines' | 'bottom' | 'creek' | 'hardwood'
//   map.trails, map.road        polylines [[x, z], ...]
//   map.stumps                  [{ x, z, y, a, r }]
//   map.camp                    the hunting camp: { x, z, y, a }, fire, stumps, wood, and at(right, front) to place things by the cabin
//   map.spots                   named places: stands, bedding, scrapes, rubs, crossings
//
// The playable square is 500 m a side, centred on 0,0 (62 acres). Woods carry on 110 m past it.

export const S = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) };
export const mix = (a, b, t) => a + (b - a) * t;
export function hash(x, y, s = 0) { let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(s | 0, 1274126177); h = Math.imul(h ^ (h >>> 13), 1274126177); h = Math.imul(h ^ (h >>> 15), 2246822519); return ((h ^ (h >>> 14)) >>> 0) / 4294967296 }
export function noise(x, y, s = 0) { const i = Math.floor(x), j = Math.floor(y); let u = x - i, v = y - j; u = u * u * u * (u * (u * 6 - 15) + 10); v = v * v * v * (v * (v * 6 - 15) + 10); return mix(mix(hash(i, j, s), hash(i + 1, j, s), u), mix(hash(i, j + 1, s), hash(i + 1, j + 1, s), u), v) * 2 - 1 }
export function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 } }

export function smooth(pts, step = 3) {            // Catmull-Rom through the points, resampled about every `step` metres
  const out = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)], n = Math.max(2, Math.round(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / step));
    for (let k = 0; k < n; k++) { const t = k / n, f = c => .5 * (2 * p1[c] + (p2[c] - p0[c]) * t + (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * t * t + (3 * p1[c] - p0[c] - 3 * p2[c] + p3[c]) * t * t * t); out.push([f(0), f(1)]) }
  }
  out.push(pts[pts.length - 1]); return out;
}
export class Lines {                                // distance to a set of polylines, through a coarse grid
  constructor(lines, reach) {
    this.reach = reach; this.g = new Map(); const c = this.c = 12;
    for (const l of lines) for (let i = 0; i < l.length - 1; i++) {
      const [ax, az] = l[i], [bx, bz] = l[i + 1], seg = [ax, az, bx - ax, bz - az];
      for (let x = Math.floor((Math.min(ax, bx) - reach) / c); x <= (Math.max(ax, bx) + reach) / c; x++) for (let z = Math.floor((Math.min(az, bz) - reach) / c); z <= (Math.max(az, bz) + reach) / c; z++) { const k = x * 4096 + z; let a = this.g.get(k); if (!a) this.g.set(k, a = []); a.push(seg) }
    }
  }
  dist(x, z) {
    this.px = x; this.pz = z; const a = this.g.get(Math.floor(x / this.c) * 4096 + Math.floor(z / this.c)); if (!a) return this.reach; let m = this.reach * this.reach;
    for (const [ax, az, dx, dz] of a) { const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))), ex = ax + dx * t - x, ez = az + dz * t - z, d = ex * ex + ez * ez; if (d < m) { m = d; this.px = x + ex; this.pz = z + ez } }
    return Math.sqrt(m);
  }
}

export const HALF = 250, EDGE = 360;
// the line the water follows, x at each z. The other places (places.js) bring their own with setCourse before their map is made
let course = { x: z => 18 + 36 * Math.sin(z * .0135 + .7) + 11 * Math.sin(z * .041 + 2) + 3 * Math.sin(z * .11), slope: z => 36 * .0135 * Math.cos(z * .0135 + .7) + 11 * .041 * Math.cos(z * .041 + 2) + 3 * .11 * Math.cos(z * .11) };
export const setCourse = c => { course = c }, creekX = z => course.x(z);
const creekSlope = z => course.slope(z);
const FORD = -152, CROSS = 62;                // the logging road's ford, and the deer crossing

// openings: centre, half sizes, a turn, and how square they are
const PLOT = { x: 128, z: -62, w: 24, l: 46, a: .12 };    // green field, about 0.95 acre, long side north to south for winter sun
const BOW = { x: -52, z: 74, w: 13, l: 27, a: .5 };       // hourglass bow plot, about a quarter acre
const BED = { x: -168, z: -112, w: 52, l: 62, a: .3 };    // four-year-old cutover grown up thick
const CAMP = { x: 183, z: 163, a: .22, r: 10.5 };        // hunting camp beside the logging road, on a pad cut into the slope
function local(o, x, z) { const c = Math.cos(o.a), s = Math.sin(o.a), dx = x - o.x, dz = z - o.z; return [dx * c + dz * s, -dx * s + dz * c] }
function inside(o, x, z) {                    // signed metres to the edge, + inside
  let [u, v] = local(o, x, z), w = o.w; if (o === BOW) w = o.w * (.52 + .48 * Math.min(1, (v / o.l * 1.5) ** 2));
  const q = Math.hypot(u / w, v / o.l) || 1e-6, box = Math.pow(Math.pow(Math.abs(u) / w, 4) + Math.pow(Math.abs(v) / o.l, 4), .25), k = o === BED ? q : box;
  return (1 - k) * Math.min(w, o.l) + (o === BED ? 9 : 2) * noise(x * .07, z * .07, 5) + (o === BED ? 2 : .7) * noise(x * .3, z * .3, 6);
}

export class WoodsMap {
  constructor(bare) {                      // bare: another place lays itself out (places.js)
    this.half = HALF; this.edge = EDGE; if (bare) return;
    this.road = smooth([[205, 262], [196, 215], [204, 160], [186, 105], [181, 50], [168, 4], [163, -45], [161, -100], [140, -138], [96, -160], [creekX(FORD) + 14, FORD - 1], [creekX(FORD) - 14, FORD + 2], [-60, -166], [-104, -190], [-150, -202], [-190, -196], [-262, -214]]);
    const T = this.trails = [
      // bedding, down the spur, through the saddle, over the creek and up to the green field
      [[-128, -88], [-112, -58], [-104, -24], [-86, 6], [-70, 36], [-44, 52], [-12, 58], [creekX(CROSS), CROSS], [62, 50], [80, 22], [98, -6], [112, -22]],
      // bow plot loop and the bench below the west ridge
      [[-112, -58], [-122, -16], [-128, 34], [-110, 74], [-76, 82], [-58, 92], [-36, 122], [-22, 168], [-34, 214], [-30, 262]],
      // along the creek bottom, joining the crossing to the ford
      [[62, 50], [creekX(20) + 20, 14], [creekX(-40) + 19, -42], [creekX(-100) + 17, -98], [creekX(-140) + 20, -146], [creekX(-200) + 16, -204], [creekX(-262) + 18, -262]],
      // pine block to the green field
      [[150, 212], [138, 160], [146, 108], [134, 60], [128, 18], [126, -14]],
      // north end of the field back round to the bedding side
      [[122, -108], [100, -132], [78, -190], [40, -236], [34, -262]],
    ].map(p => smooth(p));
    this._road = new Lines([this.road], 14); this._trail = new Lines(T, 6);
    this._y = {}; for (const [k, o] of Object.entries({ PLOT, BOW })) this._y[k] = this._raw(o.x, o.z);
    { this._y.CAMP = this._raw(CAMP.x, CAMP.z) + 1.4; const c = Math.cos(CAMP.a), s = Math.sin(CAMP.a), at = (u, v) => [CAMP.x + u * c + v * s, CAMP.z - u * s + v * c]; this.camp = { ...CAMP, y: this._y.CAMP, at, fire: at(2.3, 5.9), stumps: [at(3.9, 6.3), at(1.0, 7.0)], wood: at(-4.6, .4) } }      // at(right, front): a point measured from the cabin's middle
    this.stands = [
      { id: 'house', name: 'Shooting house', x: 151, z: -13, floor: 3.4, look: [122, -66], kind: 'house' },     // south-east corner: a north-west wind blows your scent off the field
      { id: 'ladder', name: 'Ladder stand', x: -43.2, z: 79.5, floor: 4.6, look: [-55, 68], kind: 'ladder' },
    ];
    this._plant(); this._extras();
    this.spots = [
      { id: 'gate', name: 'Logging road', kind: 'start', x: 199, z: 186, look: [196, 120] },
      { id: 'camp', name: 'Hunting camp', kind: 'camp', x: this.camp.at(3.6, 9.4)[0], z: this.camp.at(3.6, 9.4)[1], look: this.camp.at(.9, 2) },
      ...this.stands.map(s => ({ ...s, kind: 'stand' })),
      { id: 'field', name: 'Green field', kind: 'plot', x: 136, z: -20, look: [122, -80] },
      { id: 'bow', name: 'Bow plot', kind: 'plot', x: -44, z: 94, look: [-56, 62] },
      { id: 'crossing', name: 'Creek crossing', kind: 'crossing', x: creekX(CROSS) - 13, z: CROSS - 7, look: [creekX(CROSS) + 14, CROSS - 6] },
      { id: 'ford', name: 'Road ford', kind: 'crossing', x: creekX(FORD) + 17, z: FORD - 3, look: [creekX(FORD) - 10, FORD] },
      { id: 'bedding', name: 'Bedding thicket', kind: 'bedding', x: -122, z: -74, look: [-160, -108] },
      { id: 'saddle', name: 'Oak saddle', kind: 'funnel', x: -97, z: -17, look: [-78, 22] },
      { id: 'pines', name: 'Pine rows', kind: 'pines', x: 152, z: 142, look: [150, 60] },
      { id: 'bottom', name: 'Hardwood bottom', kind: 'bottom', x: creekX(-60) + 24, z: -58, look: [creekX(-110) + 14, -110] },
    ];
    for (const s of this.spots) if (s.kind !== 'stand' && s.kind !== 'start' && s.kind !== 'camp') {          // step aside if a tree blocks the view
      let best = 1e9, at; for (let i = -6; i <= 6; i++) for (let j = -6; j <= 6; j++) { const x = s.x + i, z = s.z + j, L = Math.hypot(s.look[0] - x, s.look[1] - z), ux = (s.look[0] - x) / L, uz = (s.look[1] - z) / L; let c = Math.hypot(i, j) * .1; for (const t of this.near(x, z, 11)) { const f = (t.x - x) * ux + (t.z - z) * uz, n = Math.abs((t.x - x) * uz - (t.z - z) * ux), w = t.h * (t.h < 8 ? .33 : .03) + .8; if (Math.hypot(t.x - x, t.z - z) < 1.6 + (t.h < 8 ? 1 : 0)) c += 5; if (f > 0 && n < w + f * .25) c += 4 / (1 + f) } if (c < best) { best = c; at = [x, z] } } s.x = at[0]; s.z = at[1];
    }
    // where deer do things: feed deer-behavior.js acts from these
    this.sign = {
      graze: [[122, -80], [131, -48], [118, -62], [138, -78], [-54, 60], [-50, 88]], bed: [[-170, -104], [-152, -128], [-186, -122], [-160, -86], [-178, -142]],
      rub: this.rubs.map(t => [t.x, t.z]), scrape: this.scrapes.map(s => [s.x, s.z]), trail: T,
    };
  }

  // ---- ground ----
  _raw(x, z) {                               // hills only, no creek channel or levelled ground
    const d = x - mix(creekX(z), 18 + 36 * Math.sin(z * .0135 + .7), S(15, 80, Math.abs(x - creekX(z)))), k = 1 / Math.sqrt(1 + creekSlope(z) ** 2), a = Math.abs(d) * mix(k, 1, S(8, 50, Math.abs(d))), west = d < 0;
    const warp = 14 * noise(x * .011, z * .011, 1) + 5 * noise(x * .03, z * .03, 2), e = Math.max(0, a + warp * S(20, 60, a));
    const top = west ? 27 - 9 * Math.exp(-(((z + 22) / 38) ** 2)) + 3 * Math.sin(z * .013) : 21 + 4 * Math.sin(z * .011 + 1.4);
    let h = top * S(24, west ? 175 : 205, e); h -= S(220, 420, a) * 9;
    const up = S(30, 95, a), dw = 22 * noise(x * .014, z * .014, 10), du = (x + .35 * z + dw) * .0042, dv = (z - .35 * x + dw * 1.4) * .0135, dr = noise(du + 3, dv, 3) + .35 * noise(du * 2.3, dv * 2.1, 11); h -= up * (1 - S(140, 240, a)) * 6.5 * Math.exp(-((dr / .24) ** 2));                        // draws feeding the creek
    h += up * (3.4 * noise(x * .013, z * .013, 4) + 1.1 * noise(x * .04, z * .04, 7)) + .28 * noise(x * .11, z * .11, 8) + .07 * noise(x * .4, z * .4, 9);
    // ridged fractal terrain: folding the noise at zero makes sharp crests, and each finer layer only grows where the one before it stood high. It gives the hillsides spurs and washes
    if (up > .01) { let amp = 1.5, f = .026, w = 1, r = 0; for (let k = 0; k < 3; k++) { let n = 1 - Math.abs(noise(x * f + dw * .02, z * f, 21 + k)) * 1.55; n = Math.max(0, n); n *= n; r += (n - .38) * amp * w; w = Math.min(1, n * 1.5); amp *= .42; f *= 2.1 } h += up * r }
    return h - z * .008 + 3;
  }
  bed(z) { return 3 - z * .008 - 1.25 + .1 * noise(z * .06, 1, 12) }          // creek bottom
  creekD(x, z) { return Math.abs(x - creekX(z)) / Math.sqrt(1 + creekSlope(z) ** 2) }
  heightAt(x, z) {
    let h = this._raw(x, z);
    let f = S(-14, 2, inside(PLOT, x, z)); if (f) h = mix(h, this._y.PLOT + (z - PLOT.z) * .022 + (x - PLOT.x) * .03 + .06 * noise(x * .15, z * .15, 8), f);
    f = S(-17, 1, inside(BOW, x, z)); if (f) h = mix(h, this._y.BOW + (x - BOW.x) * -.035 + .05 * noise(x * .15, z * .15, 8), f);
    f = S(-4.5, .5, CAMP.r - Math.hypot(x - CAMP.x, z - CAMP.z)); if (f) h = mix(h, this._y.CAMP + .05 * noise(x * .3, z * .3, 8), f);
    const rd = this._road.dist(x, z); if (rd < 7) { if (this.creekD(x, z) > 9) h = mix(this._raw(this._road.px, this._road.pz), h, S(1.9, 7, rd)); h -= .10 * (1 - S(1.6, 3.2, rd)) + .07 * Math.exp(-(((rd - .85) / .26) ** 2)); h += .1 * Math.exp(-(((rd - 3.4) / .8) ** 2)) }
    const td = this._trail.dist(x, z); if (td < 1) h -= .05 * (1 - S(.1, .8, td));
    const d = this.creekD(x, z);
    if (d < 16) {
      const w = 1.7 + .5 * noise(z * .05, 4, 13), low = Math.max(Math.exp(-(((z - CROSS) / 5) ** 2)), Math.exp(-(((z - FORD) / 5.5) ** 2)));   // banks worn down where deer and trucks cross
      const side = (x > creekX(z) ? 1 : -1) * Math.sin(z * .041 + 2), run = mix(1.5 + 1.3 * Math.max(0, side), 7.5, low);                                      // cut bank outside the bend, bar inside
      const t = S(w, w + run, d + .3 * noise(x * .5, z * .5, 14)), b = this.bed(z) + .18 * S(0, w, d) ; h = mix(b, h, t);
    }
    return h;
  }
  waterAt(x, z) { const y = this.bed(z) + .34; return this.creekD(x, z) < 5 && this.heightAt(x, z) < y ? y : null }
  campD(x, z) { return Math.hypot(x - CAMP.x, z - CAMP.z) - CAMP.r }           // metres outside the camp yard, negative inside
  slopeAt(x, z) { return Math.hypot(this.heightAt(x + 1, z) - this.heightAt(x - 1, z), this.heightAt(x, z + 1) - this.heightAt(x, z - 1)) / 2 }
  zoneAt(x, z) {
    if (inside(PLOT, x, z) > 0) return 'plot'; if (inside(BOW, x, z) > 0) return 'bowplot'; if (inside(BED, x, z) > 0) return 'bedding';
    const d = this.creekD(x, z); if (d < 3.4) return 'creek'; if (d < 40 + 10 * noise(x * .02, z * .02, 21)) return 'bottom';
    if (x > 84 + 10 * noise(z * .02, 3, 22) && z > 42 + 10 * noise(x * .02, 7, 23)) return 'pines';
    return 'hardwood';
  }
  edgeOf(x, z) { return Math.max(inside(PLOT, x, z), inside(BOW, x, z)) }       // metres inside a food plot, negative outside
  beddingAt(x, z) { return inside(BED, x, z) }
  roadD(x, z) { return this._road.dist(x, z) }
  trailD(x, z) { return this._trail.dist(x, z) }

  // ---- trees ----
  _plant() {
    // stocking: about 60 to 150 stems an acre in the overstorey, plus saplings
    const list = this.trees = [], C = 4.4, pick = (r, t) => { for (let i = 0; i < t.length; i += 2) if ((r -= t[i + 1]) < 0) return t[i]; return t[t.length - 2] };
    const clear = (x, z, pad) => this.roadD(x, z) < 3.1 + pad || this.trailD(x, z) < .75 + pad * .4 || this.creekD(x, z) < 3.6 || this.edgeOf(x, z) > -1.2 - pad || this.stands.some(s => Math.hypot(x - s.x, z - s.z) < (s.kind === 'house' ? 3.6 : 1.6)) || this._lane(x, z);
    const add = (x, z, kind, s, r, h) => list.push({ x, z, y: 0, kind, s, r: r * s, h: h * s, a: hash(x * 97, z * 89, 3) * 6.283 });
    for (let i = Math.floor(-EDGE / C); i < EDGE / C; i++) for (let j = Math.floor(-EDGE / C); j < EDGE / C; j++) {
      const x = (i + .5 + (hash(i, j, 1) - .5) * .92) * C, z = (j + .5 + (hash(i, j, 2) - .5) * .92) * C, u = hash(i, j, 3), v = hash(i, j, 4), sz = .8 + .42 * hash(i, j, 5), zone = this.zoneAt(x, z);
      if (Math.abs(x) > EDGE || Math.abs(z) > EDGE || zone === 'pines') continue;
      if (zone === 'bedding') { if (u < .035) add(x, z, 'snag', sz * .8, .2, 11); continue }
      const big = clear(x, z, .5), gap = noise(x * .035, z * .035, 31);
      if (zone === 'bottom') {
        if (big || u > .47 + .2 * gap) { if (!clear(x, z, 0) && u > .80) add(x, z, 'sapling', .7 + v * .8, .035, 4.2); continue }
        const k = pick(v, ['wateroak', .36, 'sweetgum', .26, 'beech', .13, 'whiteoak', .11, 'loblolly', .08, 'sycamore', .06]); add(x, z, k, sz * 1.04, ...SIZE[k]);
      } else {
        const alt = S(8, 24, this._raw(x, z)), pine = noise(x * .017, z * .017, 32) + alt * .5 - .1;
        if (big || u > .41 + .22 * gap) { if (!clear(x, z, 0) && u > .70) { const k = pick(v, ['sapling', .52, 'holly', .1, 'cedar', .2, 'youngpine', .18]); add(x, z, k, (.55 + hash(i, j, 7) * .75), ...SIZE[k]) } continue }
        const k = pine > .12 ? pick(v, ['loblolly', .58, 'whiteoak', .14, 'redoak', .12, 'hickory', .1, 'sweetgum', .06]) : pick(v, ['whiteoak', .29, 'redoak', .25, 'hickory', .21, 'loblolly', .11, 'beech', .08 + .1 * (1 - alt), 'sweetgum', .06, 'snag', .02]);
        add(x, z, k, sz, ...SIZE[k]);
      }
    }
    // pine plantation: rows 3.7 m apart running north to south, every fourth row taken out in the first thinning
    for (let i = -14; i < 90; i++) for (let j = 0; j < 150; j++) {
      if ((i + 400) % 4 === 0) continue; const x = 84 + i * 3.7 + (hash(i, j, 41) - .5) * .5, z = 22 + j * 2.7 + (hash(i, j, 42) - .5) * .7; if (x > EDGE || z > EDGE) break;
      if (this.zoneAt(x, z) !== 'pines' || hash(i, j, 43) < .42 || clear(x, z, .5)) continue; const s = .88 + .24 * hash(i, j, 44); add(x, z, 'plantation', s, ...SIZE.plantation);
    }
    // bedding thicket: young volunteer pine and brush
    for (let i = -40; i < 40; i++) for (let j = -40; j < 40; j++) {
      const x = BED.x + (i + hash(i, j, 51)) * 2.5, z = BED.z + (j + hash(i, j, 52)) * 2.5, e = inside(BED, x, z); if (e < 0 || hash(i, j, 53) > .5 || Math.abs(x) > EDGE || this.roadD(x, z) < 2.6 || this.trailD(x, z) < .9) continue;
      const k = hash(i, j, 54) < .72 ? 'youngpine' : 'sapling'; add(x, z, k, .5 + .75 * hash(i, j, 55), ...SIZE[k]);
    }
    // the ladder stand's tree
    const l = this.stands[1]; add(l.x + .75, l.z + .75, 'whiteoak', 1, ...SIZE.whiteoak);
    // the camp yard, and a view of it from the road
    { const g = [199, 186], dx = CAMP.x - g[0], dz = CAMP.z - g[1], L = Math.hypot(dx, dz); this.trees = list.filter(t => { const u = ((t.x - g[0]) * dx + (t.z - g[1]) * dz) / L, n = Math.abs((t.x - g[0]) * dz - (t.z - g[1]) * dx) / L; return this.campD(t.x, t.z) > 1.5 && !(u > 0 && u < L && n < 3.2) }) }
    this.grid = new Map(); for (const t of this.trees) { t.y = this.heightAt(t.x, t.z); t.keep = hash(t.x * 31, t.z * 37, 61); const k = Math.floor(t.x / 10) * 4096 + Math.floor(t.z / 10); let a = this.grid.get(k); if (!a) this.grid.set(k, a = []); a.push(t) }
  }
  _lane(x, z) {                              // shooting lanes from the stands
    for (const s of this.stands) { const dx = s.look[0] - s.x, dz = s.look[1] - s.z, L = Math.hypot(dx, dz), t = ((x - s.x) * dx + (z - s.z) * dz) / L, n = Math.abs((x - s.x) * dz - (z - s.z) * dx) / L; if (t > 0 && t < L && n < 1.6 + t * .32) return true } return false;
  }
  near(x, z, d) { const o = []; for (let i = Math.floor((x - d) / 10); i <= (x + d) / 10; i++) for (let j = Math.floor((z - d) / 10); j <= (z + d) / 10; j++) for (const t of this.grid.get(i * 4096 + j) || []) if (Math.hypot(t.x - x, t.z - z) < d) o.push(t); return o }

  // ---- logs, rocks, deer sign ----
  _extras() {
    const r = rng(77); this.logs = []; this.rocks = [];
    const free = (x, z, len, a) => { for (let t = -.5; t <= .5; t += .125) { const px = x + Math.cos(a) * len * t, pz = z + Math.sin(a) * len * t; if (this.near(px, pz, .75).length || this.campD(px, pz) < 2 || this.roadD(px, pz) < 2.6 || this.edgeOf(px, pz) > -1 || this.stands.some(s => Math.hypot(px - s.x, pz - s.z) < 4) || this.creekD(px, pz) < 4.5) return false } return true };
    const lay = (x, z, a, len, rad) => { const c = Math.cos(a) * len / 2, s = Math.sin(a) * len / 2, y0 = this.heightAt(x - c, z - s), y1 = this.heightAt(x + c, z + s), ym = this.heightAt(x, z), y = Math.max((y0 + y1) / 2, ym - rad * .5); this.logs.push({ x, z, a, len, r: rad, y: y + rad * .72, pitch: Math.atan2(y1 - y0, len) }) };
    for (let n = 0; n < 1500 && this.logs.length < 95; n++) { const x = (r() - .5) * 2 * HALF, z = (r() - .5) * 2 * HALF, a = r() * 6.283, len = 4 + r() * 9, rad = .12 + r() * .19; if (this.zoneAt(x, z) !== 'pines' && Math.abs(this.trailD(x, z)) > 1.2 && free(x, z, len, a)) lay(x, z, a, len, rad) }
    { const z = 26, x = creekX(z), y = Math.max(this.heightAt(x - 5, z), this.heightAt(x + 5, z)) + .2; this.logs.push({ x, z, a: .08, len: 13, r: .27, y, pitch: 0, bridge: true }) }       // blown-down oak across the creek
    { let best = null; for (const p of this.trails[0]) if (p[0] < -20 && p[0] > -62) best = p; this.logs.push({ x: best[0], z: best[1], a: 1.2, len: 5, r: .2, y: this.heightAt(...best) + .16, pitch: 0 }) }   // one down across the trail for deer to jump
    for (let n = 0; n < 260; n++) { const z = (r() - .5) * 2 * HALF, side = r() < .5 ? -1 : 1, x = creekX(z) + side * (.3 + r() * 3.2), s = .12 + r() ** 3 * .75; this.rocks.push({ x, z, y: this.heightAt(x, z), s, a: r() * 6.283 }) }
    for (let n = 0; n < 900 && this.rocks.length < 340; n++) { const x = (r() - .5) * 2 * HALF, z = (r() - .5) * 2 * HALF; if (this.zoneAt(x, z) !== 'hardwood' || this.slopeAt(x, z) < .2 || this.trailD(x, z) < 1.5 || this.roadD(x, z) < 3.5) continue; for (let k = 0; k < 4; k++) { const px = x + (r() - .5) * 5, pz = z + (r() - .5) * 5; this.rocks.push({ x: px, z: pz, y: this.heightAt(px, pz), s: .2 + r() ** 2 * .9, a: r() * 6.283 }) } }
    // stumps: two seats by the campfire, then ones left along the logging road
    this.stumps = this.camp.stumps.map(([x, z], i) => ({ x, z, y: this.heightAt(x, z), a: i * 2.4 + 1, r: .25 })); for (let i = 20; i < this.road.length - 20 && this.stumps.length < 22; i += 9) { const side = i % 2 ? 1 : -1, x = this.road[i][0] + side * (4.2 + 3 * hash(i, 1, 95)), z = this.road[i][1] + 2 * hash(i, 2, 95); if (this.near(x, z, 1).length || this.roadD(x, z) < 3 || this.creekD(x, z) < 6 || this.campD(x, z) < 1 || Math.abs(x) > 245 || Math.abs(z) > 245) continue; this.stumps.push({ x, z, y: this.heightAt(x, z), a: hash(i, 3, 95) * 6.28, r: .25 }) }
    for (let k = 0; k < 11; k++) { const a = k / 11 * 6.283, [fx, fz] = this.camp.fire, x = fx + Math.cos(a) * .56, z = fz + Math.sin(a) * .56; this.rocks.push({ x, z, y: this.heightAt(x, z) + .03, s: .15 + .05 * hash(k, 3, 94), a: a * 3, ring: true }) }
    // rubs: small trunks beside a trail with the bark stripped knee to waist high
    this.rubs = []; for (const t of this.trees) if (this.rubs.length < 16 && Math.abs(t.x) < 230 && Math.abs(t.z) < 230 && t.r < .09 && t.r > .022 && (t.kind === 'sapling' || t.kind === 'youngpine' || t.kind === 'cedar') && this.trailD(t.x, t.z) < 2.6 && !this.rubs.some(q => Math.hypot(q.x - t.x, q.z - t.z) < 14)) { t.rub = true; this.rubs.push(t) }
    // scrapes: pawed clay under a low limb, on trails and at the field edges
    this.scrapes = []; const at = (x, z) => this.scrapes.push({ x, z, y: this.heightAt(x, z), r: .42 + r() * .2, a: r() * 6.283 });
    for (const [t, f] of [[0, .16], [0, .38], [0, .83], [1, .3], [1, .55], [2, .35], [3, .8], [4, .15]]) { const p = this.trails[t][Math.floor(this.trails[t].length * f)]; at(p[0] + .7, p[1] + .5) }
    this._logs = new Map(); for (const l of this.logs) for (let t = -.5; t <= .5; t += .05) { const k = Math.round((l.x + Math.cos(l.a) * l.len * t) / 4) * 4096 + Math.round((l.z + Math.sin(l.a) * l.len * t) / 4); let a = this._logs.get(k); if (!a) this._logs.set(k, a = new Set()); a.add(l) }
  }
  logAt(x, z) {
    let top = 0; for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (const l of this._logs.get((Math.round(x / 4) + i) * 4096 + Math.round(z / 4) + j) || []) {
      const dx = x - l.x, dz = z - l.z, u = dx * Math.cos(l.a) + dz * Math.sin(l.a), n = Math.abs(-dx * Math.sin(l.a) + dz * Math.cos(l.a)); if (Math.abs(u) < l.len / 2 && n < l.r) top = Math.max(top, l.y + u * Math.tan(l.pitch) + Math.sqrt(l.r * l.r - n * n) - this.heightAt(x, z));
    } return top;
  }
}
// trunk radius at chest height and total height, metres, for a tree of scale 1
export const SIZE = { loblolly: [.22, 27], plantation: [.135, 18.5], whiteoak: [.27, 23], redoak: [.25, 24], hickory: [.19, 25], beech: [.24, 21], wateroak: [.25, 23], sweetgum: [.2, 26], sycamore: [.27, 26], snag: [.18, 13], sapling: [.03, 4.4], holly: [.06, 5], cedar: [.08, 5.5], youngpine: [.05, 4], cypress: [.27, 25], tupelo: [.2, 20], knee: [.10, .8] };
