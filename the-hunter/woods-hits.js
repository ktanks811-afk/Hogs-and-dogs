// What a bullet or a line of sight hits, from the map data alone (nothing on screen is needed), so deer AI and game rules can use it too.
//   const hits = new Hits(map)
//   hits.cast([x, y, z], [dx, dy, dz], 300)      nearest hit { t, at, n, what, tree?, level? } or null, plus .leaves: points where it passed through a crown
//   what: 'bark' | 'dirt' | 'rock' | 'water'     (woods-shot.js adds buildings and logs, which are tested against their real triangles)
// Trees are hit by tapered capsules that follow each trunk and limb of the very tree that is drawn.
// With hits.skin = woods.skin and cast(o, d, max, true) a bullet is then tested against the triangles of the bark on the screen right now, so what stops it, and where the hole sits, is exactly what the player sees.
import { capsules, seedOf, VARIANTS, KINDS, kindsOf } from './woods-trees.js';
import { hash } from './woods-map.js';

// ray against a capsule whose radius changes from ra to rb. Returns distance or Infinity.
export function rayCapsule(o, d, c, i, best) {
  const ax = c[i], ay = c[i + 1], az = c[i + 2], bx = c[i + 4] - ax, by = c[i + 5] - ay, bz = c[i + 6] - az, ox = o[0] - ax, oy = o[1] - ay, oz = o[2] - az, bb = bx * bx + by * by + bz * bz, bd = bx * d[0] + by * d[1] + bz * d[2], bo = bx * ox + by * oy + bz * oz, od = ox * d[0] + oy * d[1] + oz * d[2], den = bb - bd * bd;
  let u = den > 1e-9 ? (bo - bd * od) / den : 0; u = Math.max(0, Math.min(1, u)); const px = ox - bx * u, py = oy - by * u, pz = oz - bz * u, tc = -(px * d[0] + py * d[1] + pz * d[2]), r = c[i + 3] + (c[i + 7] - c[i + 3]) * u, ex = px + d[0] * tc, ey = py + d[1] * tc, ez = pz + d[2] * tc, m = ex * ex + ey * ey + ez * ez; if (m > r * r || tc < 0) return Infinity;
  const sin = Math.sqrt(Math.max(.02, 1 - bd * bd / bb)), t = tc - Math.sqrt(r * r - m) / sin; return t > 0 && t < best ? t : Infinity;
}
const fat = new Float64Array(9);
export class Hits {
  constructor(map) {
    this.map = map; this.shape = {}; for (const k of kindsOf(map)) this.shape[k] = Array.from({ length: VARIANTS[k] || 1 }, (_, v) => capsules(k, seedOf(k, v)));
    this.rock = new Map(); for (const q of map.rocks) { const k = this._key(q.x, q.z); (this.rock.get(k) || this.rock.set(k, []).get(k)).push(q) }
  }
  _key(x, z) { return Math.floor(x / 10) * 4096 + Math.floor(z / 10) }
  shapeOf(t) { return this.shape[t.kind][t.vi ?? Math.floor(hash(t.x * 53, t.z * 71, 9) * this.shape[t.kind].length)] }
  cast(o, d, max = 300, exact = false) {
    const m = this.map, out = { exact: exact && !!this.skin, t: max, at: null, n: null, what: null, leaves: [] }, L = Math.hypot(...d); d = d.map(v => v / L); const at = t => [o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t];
    // the ground and the creek: step along, then halve the last step
    for (let t = 0, p = 0; t < max; p = t, t += Math.max(.35, Math.min(2.5, t * .03 + .35))) { const q = at(t); if (Math.abs(q[0]) > 355 || Math.abs(q[2]) > 355) break; if (q[1] > m.heightAt(q[0], q[2])) continue; let a = p, b = t; for (let i = 0; i < 12; i++) { const c = (a + b) / 2, s = at(c); s[1] > m.heightAt(s[0], s[2]) ? a = c : b = c } out.t = b; const s = at(b), e = .15, n = [m.heightAt(s[0] - e, s[2]) - m.heightAt(s[0] + e, s[2]), 2 * e, m.heightAt(s[0], s[2] - e) - m.heightAt(s[0], s[2] + e)], l = Math.hypot(...n); out.what = 'dirt'; out.n = n.map(v => v / l); break }
    if (d[1] < 0) { const s = at(Math.min(out.t, max)), w = m.bed(s[2]) + .34, t = (w - o[1]) / d[1]; if (t > 0 && t < out.t) { const q = at(t); if (m.waterAt(q[0], q[2]) !== null) { out.t = t; out.what = 'water'; out.n = [0, 1, 0] } } }
    // trees: only the 10 m cells the line passes, then only trees whose crown it could touch, then their limbs
    const seen = new Set(), hl = Math.hypot(d[0], d[2]) || 1e-6;
    for (let t = 0; t < out.t + 10; t += 7) { const q = at(t), ci = Math.floor(q[0] / 10), cj = Math.floor(q[2] / 10); for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) { const k = (ci + i) * 4096 + cj + j; if (seen.has(k)) continue; seen.add(k); for (const T of m.grid.get(k) || []) this._tree(T, o, d, hl, out); for (const R of this.rock.get(k) || []) this._rock(R, o, d, out) } }
    if (!out.what) return { ...out, at: null }; out.leaves = out.leaves.filter(q => q.t < out.t - .3); out.at = at(out.t); return out;
  }
  _tree(T, o, d, hl, out) {
    const X = T.x - o[0], Z = T.z - o[2], along = (X * d[0] + Z * d[2]) / hl, side = Math.abs(X * d[2] - Z * d[0]) / hl, K = KINDS[T.kind], reach = T.h * K.reach * 1.1 + .6; if (along < -reach || side > reach || (along - reach) / hl > out.t) return; const y = o[1] + d[1] * along / hl - T.y; if (y < -2 && d[1] < 0 || y > T.h * 1.15 && d[1] > 0) return;
    const c = Math.cos(T.a), s = Math.sin(T.a), k = 1 / T.s, lx = -X, lz = -Z, lo = [(c * lx - s * lz) * k, (o[1] - T.y) * k, (s * lx + c * lz) * k], ld = [c * d[0] - s * d[2], d[1], s * d[0] + c * d[2]]; let best = out.t * k, hit = null; const caps = this.shapeOf(T);
    if (out.exact) { const g = this.skin(T); if (g) return this._bark(T, g, caps, lo, ld, c, s, k, out) }
    for (const q of caps) { const t = rayCapsule(lo, ld, q, 0, best); if (t < best) { best = t; hit = q } }
    if (side < reach * .75 && y > T.h * K.clear && y < T.h) out.leaves.push({ t: along / hl, at: [o[0] + d[0] * along / hl, o[1] + d[1] * along / hl, o[2] + d[2] * along / hl], tree: T });
    if (!hit) return; const p = lo.map((v, i) => v + ld[i] * best), b = [hit[4] - hit[0], hit[5] - hit[1], hit[6] - hit[2]], u = ((p[0] - hit[0]) * b[0] + (p[1] - hit[1]) * b[1] + (p[2] - hit[2]) * b[2]) / (b[0] ** 2 + b[1] ** 2 + b[2] ** 2), n = p.map((v, i) => v - hit[i] - b[i] * u), l = Math.hypot(...n) || 1;
    out.t = best / k; out.what = 'bark'; out.thick = 2 * T.s * (hit[3] + (hit[7] - hit[3]) * Math.min(1, Math.max(0, u))); out.tree = T; out.level = hit[8]; out.n = [(c * n[0] + s * n[2]) / l, n[1] / l, (-s * n[0] + c * n[2]) / l];
  }
  // the bark as drawn: P corners and I triangles in the tree's own space. The path through the wood comes from where the line leaves it again
  _bark(T, { P, I }, caps, o, d, c, s, k, out) {
    let limb = null, near = 1e9; for (const q of caps) { fat.set(q); fat[3] = q[3] * 1.35 + .05; fat[7] = q[7] * 1.35 + .05; const t = rayCapsule(o, d, fat, 0, near); if (t < near) { near = t; limb = q } } if (!limb) return;
    let t0 = out.t * k, at = -1, t1 = Infinity; const [dx, dy, dz] = d, cross = [];
    for (let i = 0; i < I.length; i += 3) {
      const a = I[i] * 3, b = I[i + 1] * 3, e = I[i + 2] * 3, ax = P[a], ay = P[a + 1], az = P[a + 2], ux = P[b] - ax, uy = P[b + 1] - ay, uz = P[b + 2] - az, vx = P[e] - ax, vy = P[e + 1] - ay, vz = P[e + 2] - az;
      const px = dy * vz - dz * vy, py = dz * vx - dx * vz, pz = dx * vy - dy * vx, det = ux * px + uy * py + uz * pz; if (Math.abs(det) < 1e-12) continue; const w = 1 / det, sx = o[0] - ax, sy = o[1] - ay, sz = o[2] - az, m = (sx * px + sy * py + sz * pz) * w; if (m < 0 || m > 1) continue;
      const qx = sy * uz - sz * uy, qy = sz * ux - sx * uz, qz = sx * uy - sy * ux, n = (dx * qx + dy * qy + dz * qz) * w; if (n < 0 || m + n > 1) continue; const t = (vx * qx + vy * qy + vz * qz) * w; if (t <= 1e-4) continue; cross.push(t); if (t < t0) { t0 = t; at = i }
    }
    if (at < 0) return; for (const t of cross) if (t > t0 + 1e-3 && t < t1) t1 = t;
    const a = I[at] * 3, b = I[at + 1] * 3, e = I[at + 2] * 3, u = [0, 1, 2].map(i => P[b + i] - P[a + i]), v = [0, 1, 2].map(i => P[e + i] - P[a + i]); let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; const l = Math.hypot(...n) || 1, f = n[0] * dx + n[1] * dy + n[2] * dz > 0 ? -1 / l : 1 / l; n = n.map(q => q * f);
    out.t = t0 / k; out.what = 'bark'; out.thick = Math.min((t1 - t0) / k, 2.4 * T.s * Math.max(limb[3], limb[7])); out.tree = T; out.level = limb[8]; out.n = [c * n[0] + s * n[2], n[1], -s * n[0] + c * n[2]];
  }
  _rock(q, o, d, out) {                      // a squashed ball that fits the rock
    const r = [q.s * .88, q.s * .55, q.s * .76], c = Math.cos(q.a), s = Math.sin(q.a), X = o[0] - q.x, Y = o[1] - q.y - q.s * .05, Z = o[2] - q.z, p = [(c * X - s * Z) / r[0], Y / r[1], (s * X + c * Z) / r[2]], e = [(c * d[0] - s * d[2]) / r[0], d[1] / r[1], (s * d[0] + c * d[2]) / r[2]];
    const A = e[0] ** 2 + e[1] ** 2 + e[2] ** 2, B = p[0] * e[0] + p[1] * e[1] + p[2] * e[2], C = p[0] ** 2 + p[1] ** 2 + p[2] ** 2 - 1, D = B * B - A * C; if (D < 0) return; const t = (-B - Math.sqrt(D)) / A; if (t < 0 || t > out.t) return; const h = p.map((v, i) => (v + e[i] * t) / r[i]), l = Math.hypot(...h); out.t = t; out.what = 'rock'; out.tree = null; out.n = [(c * h[0] + s * h[2]) / l, h[1] / l, (-s * h[0] + c * h[2]) / l];
  }
}
