// The ground as it is really drawn: woods-view.js stretches triangles between columns that bunch up at the creek, so between corners
// the drawn ground is a little above or below map.heightAt. Hooves are placed on this one.
import { EDGE, creekX } from './woods-map.js';
export function drawnGround(map) {
  const cols = []; { let s = 0; while (s < 470) { cols.push(s); s += s < 7 ? .5 : s < 20 ? 1.1 : s < 210 ? 2.6 : 6 } } const off = [...cols.slice(1).reverse().map(v => -v), ...cols], NX = off.length, NZ = 300, D = EDGE * 2, X = new Float32Array(NX * NZ), Y = new Float32Array(NX * NZ).fill(NaN);
  for (let j = 0; j < NZ; j++) { const cx = creekX(-EDGE + j / (NZ - 1) * D); for (let i = 0; i < NX; i++) { const w = Math.max(0, 1 - Math.max(0, Math.abs(off[i]) - 20) / 300); X[j * NX + i] = Math.max(-EDGE, Math.min(EDGE, off[i] + cx * w + 18 * (1 - w))) } }
  const y = (i, j) => { const q = j * NX + i; let v = Y[q]; if (v !== v) v = Y[q] = map.heightAt(X[q], -EDGE + j / (NZ - 1) * D); return v };
  return (x, z) => {
    const f = (z + EDGE) / D * (NZ - 1), j = Math.max(0, Math.min(NZ - 2, Math.floor(f))), t = f - j, a = j * NX, b = a + NX; let lo = 0, hi = NX - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (X[a + m] * (1 - t) + X[b + m] * t <= x) lo = m; else hi = m }
    const i = lo, x00 = X[a + i], x01 = X[a + i + 1], x10 = X[b + i], x11 = X[b + i + 1], y01 = y(i + 1, j), y10 = y(i, j + 1);     // split along the line from the top right to the bottom left corner
    const xm = x01 + (x10 - x01) * t; if (x <= xm) { const y00 = y(i, j), u = (x - x00 - (x10 - x00) * t) / (x01 - x00 || 1); return y00 + (y01 - y00) * u + (y10 - y00) * t }
    const y11 = y(i + 1, j + 1), v = 1 - t, u = (x11 + (x01 - x11) * v - x) / (x11 - x10 || 1); return y11 + (y10 - y11) * u + (y01 - y11) * v };
}
