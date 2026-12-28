// Cypress swamp: a slow blackwater slough through flat bottomland, flooded timber on both sides, low sandy ridges and a palmetto thicket.
// After Alabama's bald cypress and water tupelo swamps: swollen trunks and knees stand in the water, Spanish moss hangs from the limbs, and the
// ground is only a hand above the water, so a few inches of height decide what grows. Late November: the cypress has turned rust red.
import { CELL } from './woods-trees.js';
import { Place, inside, pick, S, mix, noise, hash, EDGE } from './place-base.js';

const LEVEL = 1.6, course = z => -14 + 30 * Math.sin(z * .0115 + .4) + 9 * Math.sin(z * .033 + 1), wide = z => 17 + 8 * noise(z * .017, 3, 61) + 7 * Math.exp(-(((z + 70) / 40) ** 2)) + 6 * Math.exp(-(((z - 95) / 34) ** 2));
const PLOT = { x: 116, z: -58, w: 15, l: 30, a: .2 }, BED = { x: -152, z: 84, w: 46, l: 58, a: .2, round: true };
const HOUSE = { x: course(-64) + 40, z: -58 }, TREE = { x: -96, z: -34 }, WALLOW = { x: -118, z: -22 };

export class Swamp extends Place {
  constructor() {
    super({
      course, level: LEVEL, gate: 'Swamp road',
      look: { id: 'swamp', wide: 108, still: .12, tea: 1.35, muck: 1, soil: [.50, .47, .46, .38], leaves: 'swamp/', openWater: .85, silt: .28, bank: 3.2, seed: 131, logN: 120, roadUp: .25, wallows: [{ ...WALLOW, r: 2.6 }, { x: 64, z: 42, r: 2.0 }, { x: -70, z: 150, r: 2.3 }], names: { road: 'Swamp road', plot: 'Levee field', bedding: 'Palmetto thicket', creek: 'Slough', hardwood: 'Oak ridge' }, kinds: ['cypress', 'tupelo', 'knee', 'wateroak', 'sweetgum', 'loblolly', 'redoak', 'holly', 'cedar', 'youngpine', 'snag'] },
      road: [[205, 262], [196, 215], [204, 160], [190, 105], [170, 50], [158, 0], [150, -60], [146, -120], [150, -180], [160, -262]],
      trails: [
        [[150, -20], [128, -22], [104, -30], [82, -44], [58, -58], [44, -92], [52, -140], [70, -200], [76, -262]],
        [[168, 60], [128, 52], [92, 44], [60, 40], [46, 70], [56, 120], [48, 180], [40, 262]],
        [[-262, -120], [-190, -92], [-140, -60], [-104, -28], [-86, 10], [-84, 60], [-92, 118], [-76, 170], [-80, 262]],
        [[-150, 40], [-128, 4], [-112, -20], [-96, -70], [-80, -120], [-92, -190], [-84, -262]],
      ],
      stands: [{ id: 'house', name: 'Slough blind', ...HOUSE, floor: 3.4, look: [course(-72) + 2, -76], kind: 'house' }, { id: 'ladder', name: 'Ridge ladder', ...TREE, floor: 4.6, look: [WALLOW.x, WALLOW.z + 2], kind: 'ladder' }],
      spots: [
        { id: 'slough', name: 'Duck slough', kind: 'water', x: course(-54) + 31, z: -54, look: [course(-76), -76] },
        { id: 'flat', name: 'Flooded timber', kind: 'water', x: course(96) + 34, z: 88, look: [course(100) - 10, 100] },
        { id: 'wallow', name: 'Hog wallow', kind: 'bottom', x: WALLOW.x + 14, z: WALLOW.z - 9, look: [WALLOW.x, WALLOW.z] },
        { id: 'thicket', name: 'Palmetto thicket', kind: 'bedding', x: -108, z: 62, look: [-150, 84] },
        { id: 'levee', name: 'Levee field', kind: 'plot', x: 124, z: -26, look: [114, -70] },
        { id: 'ridge', name: 'Oak ridge', kind: 'funnel', x: -196, z: -92, look: [-150, -70] },
        { id: 'bottom', name: 'Hardwood bottom', kind: 'bottom', x: 60, z: 150, look: [40, 200] },
      ],
      sign: { graze: [[116, -80], [112, -44], [120, -58], [108, -70]], bed: [[-150, 84], [-166, 60], [-138, 108], [-172, 108]], root: [[-112, -26], [66, 46], [54, 120], [-84, 60], [-90, 118], [82, -44], [48, -96], [-140, -60], [116, -72], [-74, 160], [110, 48]] },
    });
    this.ducks = [{ x: course(-74), z: -74, r: 17, kind: 'wood', n: 7 }, { x: course(96), z: 96, r: 15, kind: 'wood', n: 5 }, { x: course(10), z: 10, r: 11, kind: 'mallard', n: 6 }];
  }
  _shore(x, z) { const d = Math.abs(x - course(z)), e = d - wide(z) + 8 * noise(x * .030, z * .030, 62) + 3.2 * noise(x * .085, z * .085, 63) + .7 * noise(x * .4, z * .4, 64); return Math.max(e, d - 47) }
  _deep(x, z, s) { return .10 + .30 * S(0, 7, -s) + .55 * S(7, 20, -s) + .05 * noise(x * .5, z * .5, 65) - .16 * S(.35, .8, noise(x * .22, z * .22, 66)) * S(14, 6, -s) }
  _raw(x, z) {
    const a = Math.abs(x - course(z)), up = S(70, 210, a + 24 * noise(x * .012, z * .012, 67)), knoll = S(.12, .62, noise(x * .016 + 4, z * .021, 68)) * S(26, 60, a);
    return LEVEL + .20 + .13 * noise(x * .06, z * .06, 69) + .10 * Math.max(0, noise(x * .42, z * .42, 70)) + .05 * noise(x * .9, z * .9, 71) + 1.15 * knoll + up * (1.5 + 1.3 * noise(x * .014, z * .014, 72)) + S(170, 330, a) * 3;
  }
  zoneAt(x, z) {
    const s = this._shore(x, z); if (s < -.4) return 'creek'; if (inside(PLOT, x, z) > 0) return 'plot'; if (inside(BED, x, z, 6) > 0) return 'bedding'; const h = this._raw(x, z) - LEVEL; if (h < 1.0) return 'bottom'; return h > 3.0 && x > 60 ? 'pines' : 'hardwood';
  }
  edgeOf(x, z) { return inside(PLOT, x, z) }
  beddingAt(x, z) { return inside(BED, x, z, 6) }
  // nothing tall between a water spot and the water it looks at
  _view(x, z) { for (const s of this.spots || []) { if (s.kind !== 'water') continue; const dx = s.look[0] - s.x, dz = s.look[1] - s.z, l = Math.hypot(dx, dz), a = ((x - s.x) * dx + (z - s.z) * dz) / l; if (a > -4 && a < l && Math.abs((x - s.x) * dz - (z - s.z) * dx) / l < 5 + a * .3) return true } return false }
  plantAt(x, z, q, r) {
    if (this._view(x, z)) return q < .03 ? [CELL.sedge, .3 + r() * .2] : false;
    const zone = this.zoneAt(x, z), n = noise(x * .06, z * .06, 73), m = noise(x * .05, z * .05, 74); if (zone === 'plot') return;
    if (zone === 'bedding') return q < .15 ? [r() < .8 ? CELL.wheat : CELL.briar, 1.0 + r() * .7] : undefined;
    if (zone === 'bottom' || zone === 'hardwood') { if (n > .05 && q < .050) return [CELL.wheat, .7 + r() * .75]; if (m > .30 && this._shore(x, z) < 26 && q < .13) return [CELL.cane, 1.2 + r() * 1.1]; if (q < .018) return [r() < .55 ? CELL.fern : r() < .5 ? CELL.sedge : CELL.twigA, .45 + r() * .5]; return q < .10 ? false : undefined }
  }
  wetPlant(x, z, q, r) { if (this._view(x, z)) return q > .93 ? 'leaf' : null; const s = this._shore(x, z), n = noise(x * .10, z * .10, 75); if (s > -3.6 && n > .18 && q < .10) return [r() < .7 ? CELL.sedge : CELL.cane, .7 + r() * .8]; if (q > (n > 0 ? .72 : .93)) return 'leaf'; return null }
  _plant() {
    this.trees = []; const C = 4.4;
    for (let i = Math.floor(-EDGE / C); i < EDGE / C; i++) for (let j = Math.floor(-EDGE / C); j < EDGE / C; j++) {
      const x = (i + .5 + (hash(i, j, 1) - .5) * .92) * C, z = (j + .5 + (hash(i, j, 2) - .5) * .92) * C, u = hash(i, j, 3), v = hash(i, j, 4), sz = .8 + .42 * hash(i, j, 5); if (Math.abs(x) > EDGE || Math.abs(z) > EDGE) continue;
      const s = this._shore(x, z), zone = this.zoneAt(x, z), big = this._clear(x, z, .5), gap = noise(x * .035, z * .035, 31);
      if (s < 4) {                                   // flooded timber: cypress and tupelo right out into the slough, open water down its middle
        if (big || u > (s < -13 ? .035 : .40 + .20 * gap)) continue; const k = v < .64 ? 'cypress' : 'tupelo', q = k === 'cypress' ? .62 + .75 * hash(i, j, 5) ** 1.6 : .75 + .4 * hash(i, j, 6); this._add(x, z, k, q);
        if (k === 'cypress' && s > -11) for (let n = 0, N = Math.floor(hash(i, j, 8) * 7); n < N; n++) { const a = hash(i * 7 + n, j, 9) * 6.283, d = (.9 + 2.3 * hash(i, j * 7 + n, 10)) * (.6 + .5 * q), kx = x + Math.cos(a) * d, kz = z + Math.sin(a) * d, dep = Math.max(0, LEVEL - this.heightAt(kx, kz)); if (this.trailD(kx, kz) < .8 || this._lane(kx, kz)) continue; this._add(kx, kz, 'knee', (dep + .16 + .75 * hash(i + n, j - n, 11) ** 1.6) / .8) }
        continue;
      }
      if (zone === 'bedding') { if (!big && u < .16) this._add(x, z, v < .4 ? 'youngpine' : v < .8 ? 'holly' : 'snag', .6 + .7 * hash(i, j, 7)); continue }
      if (big || u > (zone === 'bottom' ? .42 : .38) + .2 * gap) { if (!this._clear(x, z, 0) && u > .80) this._add(x, z, pick(v, ['holly', .5, 'youngpine', .2, 'cedar', .3]), .5 + hash(i, j, 7) * .7); continue }
      const k = zone === 'bottom' ? pick(v, ['wateroak', .32, 'sweetgum', .26, 'tupelo', .16, 'cypress', .12, 'loblolly', .10, 'snag', .04]) : zone === 'pines' ? pick(v, ['loblolly', .8, 'wateroak', .1, 'redoak', .1]) : pick(v, ['wateroak', .36, 'redoak', .22, 'loblolly', .26, 'sweetgum', .12, 'snag', .04]);
      this._add(x, z, k, k === 'cypress' ? sz * .8 : sz);
    }
    this._add(TREE.x + .75, TREE.z + .75, 'redoak', 1); this._planted();
  }
}
