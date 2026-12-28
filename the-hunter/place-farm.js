// Row-crop farm after harvest: cut corn with a few strips left standing, a field of young winter wheat, a grown-up pasture with round bales, a stock
// pond, and a wooded drainage ditch down the middle that hogs, coyotes and deer use to cross in cover. Open ground, so shots are long.
import { CELL } from './woods-trees.js';
import { Place, inside, pick, S, noise, hash, EDGE } from './place-base.js';

const LEVEL = 1.6, course = z => -18 + 13 * Math.sin(z * .013 + .8) + 4 * Math.sin(z * .041), POND = { x: course(72) + 4, z: 72, w: 25, l: 33 };
export const WHEAT = { x: 104, z: -78, w: 62, l: 96, a: .03 }, CORN = { x: -122, z: -36, w: 76, l: 128, a: .02 }, PASTURE = { x: 82, z: 118, w: 74, l: 78, a: 0 };
const local = (o, x, z) => { const c = Math.cos(o.a), s = Math.sin(o.a), dx = x - o.x, dz = z - o.z; return [dx * c + dz * s, -dx * s + dz * c] };
export const STRIPS = [[-58, -44, -112, 60], [-4, 5, -118, 14], [44, 53, -40, 118]];      // corn left standing, in the field's own metres: from, to across; from, to along
export const BARN = { x: 118, z: 178, a: -.35, w: 5.4, d: 8.2 }, BIN = { x: 98, z: 184, r: 2.75 };
const HOUSE = { x: 140, z: 27 }, TREE = { x: -40, z: -62 };

export class Farm extends Place {
  constructor() {
    super({
      course, level: LEVEL, gate: 'Farm road',
      look: { id: 'farm', names: { road: 'Farm road', plot: 'Winter wheat', corn: 'Cut corn', pasture: 'Pasture', bottom: 'Ditch woods', hardwood: 'Oak woodlot', creek: 'Farm pond' }, wide: 78, still: .35, soil: [.80, .74, .74, .62], openWater: .9, far: 1.35, bank: 5, seed: 171, logN: 34, wallows: [{ x: course(24) - 9, z: 24, r: 2.2 }, { x: course(-150) + 7, z: -150, r: 2.0 }] },
      road: [[205, 262], [196, 215], [204, 160], [192, 108], [184, 50], [178, 0], [176, -80], [174, -180], [170, -262]],
      trails: [
        [[-262, 128], [-200, 122], [-140, 112], [-90, 118], [-52, 122], [-34, 150], [-28, 200], [-30, 262]],
        [[-150, 150], [-100, 104], [-60, 60], [-46, 10], [-44, -40], [-42, -100], [-34, -160], [-30, -262]],
        [[-44, -40], [-22, -34], [8, -30], [34, -26], [52, -30]],
        [[-30, -186], [20, -192], [70, -190], [120, -194], [168, -200]],
      ],
      stands: [{ id: 'house', name: 'Field blind', ...HOUSE, floor: 3.4, look: [96, -80], kind: 'house' }, { id: 'ladder', name: 'Ditch ladder', ...TREE, floor: 4.6, look: [-90, -70], kind: 'ladder' }],
      spots: [
        { id: 'pond', name: 'Farm pond', kind: 'water', x: POND.x + 33, z: 86, look: [POND.x, POND.z] },
        { id: 'wheat', name: 'Winter wheat', kind: 'plot', x: 112, z: 10, look: [100, -80] },
        { id: 'corn', name: 'Cut corn', kind: 'corn', x: -92, z: 84, look: [-112, -30] },
        { id: 'strips', name: 'Standing corn', kind: 'corn', x: -112, z: -120, look: [-126, -60] },
        { id: 'barn', name: 'Old barn', kind: 'camp', x: 134, z: 160, look: [BARN.x, BARN.z] },
        { id: 'ditch', name: 'Ditch crossing', kind: 'crossing', x: 24, z: -36, look: [-20, -34] },
        { id: 'woodlot', name: 'Oak woodlot', kind: 'bottom', x: -96, z: 128, look: [-150, 160] },
      ],
      sign: { graze: [[96, -40], [112, -96], [84, -120], [124, -30], [70, -70], [100, -150]], bed: [[-150, 176], [-178, 158], [-120, 190], [-190, 196]], root: [[-96, -60], [-104, 20], [-140, -90], [-88, -120], [-120, 60], [72, -44], [60, -110], [-46, 30], [-60, 112], [20, 96], [-126, -10]] },
    });
    this.ducks = [{ x: POND.x, z: POND.z, r: 17, kind: 'mallard', n: 10 }];
  }
  _shore(x, z) { const d = Math.abs(x - course(z)), p = Math.hypot((x - POND.x) / POND.w, (z - POND.z) / POND.l); let s = d - 1.5 - .5 * noise(z * .06, 2, 61); if (p < 3) s = Math.min(s, (p - 1) * POND.w + 2.2 * noise(x * .06, z * .06, 62)); return s + .35 * noise(x * .4, z * .4, 64) }
  _deep(x, z, s) { return .10 + .22 * S(0, 1.2, -s) + .85 * S(1.5, 11, -s) + .05 * noise(x * .5, z * .5, 65) }
  _raw(x, z) { const s = Math.max(0, this._shore(x, z)); return LEVEL + .55 + 2.0 * S(1, 46, s) + S(20, 80, s) * (1.5 * noise(x * .0085, z * .0085, 67) + .30 * noise(x * .03, z * .03, 68)) + .05 * noise(x * .35, z * .35, 69) + S(200, 340, Math.max(Math.abs(x), Math.abs(z))) * 5 }
  cornAt(x, z) { const [u, v] = local(CORN, x, z); let m = -99; for (const [a, b, c, d] of STRIPS) m = Math.max(m, Math.min(u - a, b - u, v - c, d - v)); return m }      // metres inside standing corn
  field(x, z) { return inside(WHEAT, x, z) > 0 ? 'plot' : inside(CORN, x, z) > 0 ? 'corn' : inside(PASTURE, x, z, 4) > 0 && this._shore(x, z) > 2 ? 'pasture' : null }
  openAt(x, z) { return inside(WHEAT, x, z) > -3 || inside(CORN, x, z) > -3 || inside(PASTURE, x, z, 4) > -1 || Math.hypot(x - BARN.x, z - BARN.z) < 22 }
  zoneAt(x, z) { const s = this._shore(x, z); if (s < -.3) return 'creek'; return this.field(x, z) || (s < 30 ? 'bottom' : 'hardwood') }
  edgeOf(x, z) { return inside(WHEAT, x, z) }
  beddingAt(x, z) { return this.cornAt(x, z) }
  grassAt(x, z) { const f = this.field(x, z); return f === 'pasture' ? .75 * S(-.7, .2, noise(x * .13, z * .13, 76)) : f === 'corn' ? 0 : undefined }
  splatAt(x, z, d, o) { const f = this.field(x, z), n = noise(x * .05, z * .05, 77); if (f === 'corn') { d[o] = 255 * (.26 + .14 * n); d[o + 1] = 0; d[o + 2] = 255 * (.80 - .15 * n) } else if (f === 'pasture') { d[o + 1] = 255 * (.34 + .16 * n); d[o + 2] = 255 * .8 } }
  shade(c, k, edge, sx, sz) {                            // standing corn and the barn on the baked shade picture
    const P = (x, z) => [(x + edge) * k, (z + edge) * k], box = (o, a, b, e, f, h, col) => { const C = Math.cos(o.a), D = Math.sin(o.a), at = (u, v, t) => P(o.x + u * C - v * D + sx * t, o.z + u * D + v * C + sz * t); c.fillStyle = col; for (const t of [0, h * .5, h]) { c.beginPath(); [[a, e], [b, e], [b, f], [a, f]].forEach(([u, v], i) => c[i ? 'lineTo' : 'moveTo'](...at(u, v, t))); c.fill() } };
    for (const [a, b, e, f] of STRIPS) box(CORN, a, b, e, f, 1.6, 'rgb(170,160,255)'); box({ ...BARN, a: -BARN.a }, -BARN.w, BARN.w, -BARN.d, BARN.d, 5, 'rgb(90,150,255)');
  }
  plantAt(x, z, q, r) {
    const f = this.field(x, z); if (f === 'corn') return q < .004 ? [CELL.sedge, .3 + r() * .3] : false; if (f === 'pasture') return q < .055 ? [r() < .93 ? CELL.sedge : CELL.briar, .42 + r() * .5] : false;
    const s = this._shore(x, z); if (s < 9 && noise(x * .09, z * .09, 78) > .05) return q < .12 ? [r() < .55 ? CELL.sedge : CELL.cane, .7 + r() * .9] : undefined; if (this.openAt(x, z) && q < .10) return [r() < .8 ? CELL.sedge : CELL.briar, .6 + r() * .6];
  }
  wetPlant(x, z, q, r) { return this._shore(x, z) > -2.2 && noise(x * .11, z * .11, 75) > .05 && q < .13 ? [r() < .6 ? CELL.sedge : CELL.cane, .8 + r() * .8] : null }
  _layout() {
    for (const s of [-1, 1]) { const c = Math.cos(BARN.a), n = Math.sin(BARN.a), put = (u, v, w, d) => this.blocks.push({ x: BARN.x + u * c + v * n, z: BARN.z - u * n + v * c, a: BARN.a, w, d }); put(s * BARN.w, 0, .15, BARN.d); for (const e of [-1, 1]) put(s * (BARN.w + 1.75) / 2, e * BARN.d, (BARN.w - 1.75) / 2, .15); if (s < 0) put(-3.6, -4.9, .6, 2.1) }
    this.blocks.push({ x: BIN.x, z: BIN.z, a: 0, w: BIN.r * .9, d: BIN.r * .9 }); this.bales = [];
    for (let i = 0; i < 60 && this.bales.length < 13; i++) { const x = PASTURE.x + (hash(i, 1, 81) - .5) * 125, z = PASTURE.z + (hash(i, 2, 81) - .5) * 130; if (inside(PASTURE, x, z) < 7 || this._shore(x, z) < 12 || this._road.dist(x, z) < 8 || Math.hypot(x - BARN.x, z - BARN.z) < 15 || Math.hypot(x - HOUSE.x, z - HOUSE.z) < 12 || Math.hypot(x - 183, z - 163) < 18 || this.bales.some(b => Math.hypot(b.x - x, b.z - z) < 13)) continue; const b = { x, z, a: hash(i, 3, 81) * 6.283, r: .76, l: .62 }; this.bales.push(b); this.blocks.push({ x, z, a: b.a, w: b.l, d: b.r }) }
    this.fences = [[[4, 32], [40, 32], [100, 33], [172, 31]], [[2, 34], [18, 60], [22, 90], [16, 130], [6, 200]]];
  }
  _plant() {
    this.trees = []; const C = 4.4;
    for (let i = Math.floor(-EDGE / C); i < EDGE / C; i++) for (let j = Math.floor(-EDGE / C); j < EDGE / C; j++) {
      const x = (i + .5 + (hash(i, j, 1) - .5) * .92) * C, z = (j + .5 + (hash(i, j, 2) - .5) * .92) * C, u = hash(i, j, 3), v = hash(i, j, 4), sz = .8 + .42 * hash(i, j, 5); if (Math.abs(x) > EDGE || Math.abs(z) > EDGE) continue;
      const s = this._shore(x, z), f = this.field(x, z); if (s < .4 || f === 'corn' || f === 'plot') continue; if (f === 'pasture') { if (u < .006 && !this._clear(x, z, 2)) this._add(x, z, v < .6 ? 'cedar' : 'whiteoak', sz); continue }
      const big = this._clear(x, z, .5), gap = noise(x * .035, z * .035, 31), pond = Math.hypot((x - POND.x) / POND.w, (z - POND.z) / POND.l) < 1.7, open = this.openAt(x, z);
      if (open || pond) { if (!big && u < (pond ? .10 : .14)) this._add(x, z, pick(v, ['cedar', .3, 'sapling', .4, 'sweetgum', .12, 'sycamore', .18]), .5 + .6 * hash(i, j, 7)); continue }
      if (big || u > .40 + .2 * gap) { if (!this._clear(x, z, 0) && u > .74) this._add(x, z, pick(v, ['sapling', .5, 'holly', .14, 'cedar', .36]), .55 + hash(i, j, 7) * .75); continue }
      this._add(x, z, s < 22 ? pick(v, ['wateroak', .34, 'sweetgum', .28, 'sycamore', .18, 'beech', .06, 'loblolly', .14]) : pick(v, ['whiteoak', .27, 'redoak', .22, 'hickory', .18, 'loblolly', .20, 'sweetgum', .11, 'snag', .02]), sz);
    }
    this._add(TREE.x + .75, TREE.z + .75, 'whiteoak', 1); this._planted();
  }
}
