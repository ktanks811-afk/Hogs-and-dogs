// Small solid things that fall, tumble, slide and come to rest: glass, chips, tin cans, brass. Every body has a real mass spread, so a long splinter
// spins differently from a block. Corners that touch something push back and rub (sequential impulses), and a body that has settled goes to sleep.
//   const world = createRigid({ ground: (x, z) => height })      world.box(centre, half, yaw)  a thing to land on
//   const b = world.add({ x, v, w, q, pts, density, bounce, rub })     world.step(dt)     world.kick(b, at, impulse)     world.remove(b)
import * as THREE from 'three';
const cross = (a, b, o) => { const x = a[1] * b[2] - a[2] * b[1], y = a[2] * b[0] - a[0] * b[2]; o[2] = a[0] * b[1] - a[1] * b[0]; o[0] = x; o[1] = y; return o }, dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export function createRigid({ ground, max = 160 }) {
  const W = { bodies: [], boxes: [] }, H = 1 / 120; let left = 0; const r = [0, 0, 0], u = [0, 0, 0], k = [0, 0, 0], t3 = [0, 0, 0], q1 = new THREE.Quaternion(), R = new Float32Array(9);
  W.box = (c, h, yaw = 0) => { W.boxes.push({ c, h, s: Math.sin(yaw), k: Math.cos(yaw), r: Math.hypot(...h) }) };
  // corners: at most 12 points that stand for the shape, the ones furthest out in different directions
  const DIRS = [[1, 1, 1], [-1, 1, 1], [1, -1, 1], [1, 1, -1], [-1, -1, 1], [-1, 1, -1], [1, -1, -1], [-1, -1, -1], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]];
  W.add = ({ x, v = [0, 0, 0], w = [0, 0, 0], q, pts, density = 1, bounce = .3, rub = .55, roll = .985, tag }) => {
    const n = pts.length / 3, lo = [9, 9, 9], hi = [-9, -9, -9]; let far = 0; for (let i = 0; i < n * 3; i++) { lo[i % 3] = Math.min(lo[i % 3], pts[i]); hi[i % 3] = Math.max(hi[i % 3], pts[i]) } const seen = new Set(), P = []; for (const d of DIRS) { let b = 0, m = -1e9; for (let i = 0; i < n; i++) { const s = pts[i * 3] * d[0] + pts[i * 3 + 1] * d[1] + pts[i * 3 + 2] * d[2]; if (s > m) { m = s; b = i } } const id = pts[b * 3].toFixed(4) + pts[b * 3 + 1].toFixed(4) + pts[b * 3 + 2].toFixed(4); if (!seen.has(id)) { seen.add(id); P.push([pts[b * 3], pts[b * 3 + 1], pts[b * 3 + 2]]); far = Math.max(far, Math.hypot(...P.at(-1))) } }
    const e = hi.map((a, i) => Math.max(.004, a - lo[i])), m = Math.max(1e-4, e[0] * e[1] * e[2] * density * 1000 * .5), I = [e[1] ** 2 + e[2] ** 2, e[0] ** 2 + e[2] ** 2, e[0] ** 2 + e[1] ** 2].map(s => 12 / (m * Math.max(s, 2e-4)));
    const b = { x: [...x], v: [...v], w: [...w], q: q ? q.clone() : new THREE.Quaternion(), P, im: 1 / m, m, I, r: far, bounce, rub, roll, quiet: 0, asleep: false, tag }; if (W.bodies.length >= max) W.remove(W.bodies[0]); W.bodies.push(b); return b };
  W.remove = b => { const i = W.bodies.indexOf(b); if (i >= 0) W.bodies.splice(i, 1); b.gone = true };
  const turn = q => { const { x, y, z, w } = q; R[0] = 1 - 2 * (y * y + z * z); R[1] = 2 * (x * y - w * z); R[2] = 2 * (x * z + w * y); R[3] = 2 * (x * y + w * z); R[4] = 1 - 2 * (x * x + z * z); R[5] = 2 * (y * z - w * x); R[6] = 2 * (x * z - w * y); R[7] = 2 * (y * z + w * x); R[8] = 1 - 2 * (x * x + y * y) };
  const spinBy = (b, a, o) => { const x = (R[0] * a[0] + R[3] * a[1] + R[6] * a[2]) * b.I[0], y = (R[1] * a[0] + R[4] * a[1] + R[7] * a[2]) * b.I[1], z = (R[2] * a[0] + R[5] * a[1] + R[8] * a[2]) * b.I[2]; o[0] = R[0] * x + R[1] * y + R[2] * z; o[1] = R[3] * x + R[4] * y + R[5] * z; o[2] = R[6] * x + R[7] * y + R[8] * z; return o };      // the inertia tensor's inverse, in world axes
  const ease = (b, arm, n) => { cross(arm, n, k); spinBy(b, k, t3); cross(t3, arm, t3); return 1 / (b.im + dot(t3, n)) };
  const push = (b, arm, n, j) => { for (let i = 0; i < 3; i++) b.v[i] += n[i] * j * b.im; k[0] = n[0] * j; k[1] = n[1] * j; k[2] = n[2] * j; cross(arm, k, k); spinBy(b, k, t3); for (let i = 0; i < 3; i++) b.w[i] += t3[i] };
  W.kick = (b, at, J) => { b.asleep = false; b.quiet = 0; turn(b.q); const l = Math.hypot(...J) || 1; push(b, at.map((v, i) => v - b.x[i]), J.map(v => v / l), l) };
  function contacts(b) {
    const C = []; let g = -1e9, n = null, near = []; for (const o of W.boxes) if (Math.hypot(b.x[0] - o.c[0], b.x[1] - o.c[1], b.x[2] - o.c[2]) < o.r + b.r + .05) near.push(o);
    g = ground(b.x[0], b.x[2]); if (b.x[1] - b.r < g + .06) { const e = .05, gx = (ground(b.x[0] + e, b.x[2]) - ground(b.x[0] - e, b.x[2])) / (2 * e), gz = (ground(b.x[0], b.x[2] + e) - ground(b.x[0], b.x[2] - e)) / (2 * e), l = 1 / Math.hypot(gx, 1, gz); n = [-gx * l, l, -gz * l] } if (!n && !near.length) return C;
    for (const p of b.P) { const a = [R[0] * p[0] + R[1] * p[1] + R[2] * p[2], R[3] * p[0] + R[4] * p[1] + R[5] * p[2], R[6] * p[0] + R[7] * p[1] + R[8] * p[2]]; if (n) { const s = a[0] * n[0] + (b.x[1] + a[1] - g) * n[1] + a[2] * n[2]; if (s < .001) C.push({ a, n, s }) }
      for (const o of near) { const X = b.x[0] + a[0] - o.c[0], Z = b.x[2] + a[2] - o.c[2], lx = X * o.k - Z * o.s, lz = X * o.s + Z * o.k, ly = b.x[1] + a[1] - o.c[1], dx = o.h[0] - Math.abs(lx), dy = o.h[1] - Math.abs(ly), dz = o.h[2] - Math.abs(lz); if (dx < 0 || dy < 0 || dz < 0) continue; if (dy <= dx && dy <= dz || ly > 0 && dy < .05) C.push({ a, n: [0, Math.sign(ly), 0], s: -dy }); else if (dx < dz) C.push({ a, n: [Math.sign(lx) * o.k, 0, -Math.sign(lx) * o.s], s: -dx }); else C.push({ a, n: [Math.sign(lz) * o.s, 0, Math.sign(lz) * o.k], s: -dz }) } }
    return C;
  }
  function solve(b) {
    turn(b.q); const C = contacts(b); if (!C.length) return 0; let deep = 0, dn = null; for (const c of C) { cross(b.w, c.a, u); const vn = (b.v[0] + u[0]) * c.n[0] + (b.v[1] + u[1]) * c.n[1] + (b.v[2] + u[2]) * c.n[2]; c.want = vn < -.35 ? -vn * b.bounce : 0; c.m = ease(b, c.a, c.n); c.j = 0; if (-c.s > deep) { deep = -c.s; dn = c.n } }
    for (let it = 0; it < 5; it++) for (const c of C) { cross(b.w, c.a, u); for (let i = 0; i < 3; i++) r[i] = b.v[i] + u[i]; const vn = dot(r, c.n), was = c.j; c.j = Math.max(0, c.j + (c.want - vn) * c.m); const d = c.j - was; if (d) push(b, c.a, c.n, d);
      cross(b.w, c.a, u); for (let i = 0; i < 3; i++) r[i] = b.v[i] + u[i]; const v2 = dot(r, c.n), T = [r[0] - c.n[0] * v2, r[1] - c.n[1] * v2, r[2] - c.n[2] * v2], l = Math.hypot(...T); if (l > 1e-4) { T[0] /= l; T[1] /= l; T[2] /= l; push(b, c.a, T, -Math.min(l * ease(b, c.a, T) * .8, b.rub * Math.max(d, c.j * .35))) } }      // rubbing never pushes harder than the weight on the corner allows
    if (deep > .0008) for (let i = 0; i < 3; i++) b.x[i] += dn[i] * (deep - .0008) * .5; for (let i = 0; i < 3; i++) b.w[i] *= b.roll; return C.length;
  }
  W.step = dt => {
    left = Math.min(left + dt, .05); while (left >= H) { left -= H; const L = W.bodies; for (const b of L) { if (b.asleep) continue; b.v[1] -= 9.81 * H; const air = 1 - .12 * H; for (let i = 0; i < 3; i++) { b.v[i] *= air; b.x[i] += b.v[i] * H } const s = Math.hypot(...b.w); if (s > 1e-3) { const lim = Math.min(1, 90 / s); if (lim < 1) for (let i = 0; i < 3; i++) b.w[i] *= lim; const a = Math.min(s, 90) * H / 2, f = Math.sin(a) / s; q1.set(b.w[0] * f, b.w[1] * f, b.w[2] * f, Math.cos(a)); b.q.premultiply(q1).normalize() }
        const n = solve(b); b.quiet = n && Math.hypot(...b.v) < .16 && Math.hypot(...b.w) < 1.4 ? b.quiet + H : 0; if (b.quiet > .45 || b.x[1] < -60) { b.asleep = true; b.v.fill(0); b.w.fill(0) } }
      // bigger things knock into each other
      for (let i = 0; i < L.length; i++) { const a = L[i]; if (a.r < .035) continue; for (let j = i + 1; j < L.length; j++) { const b = L[j]; if (b.r < .035 || a.asleep && b.asleep) continue; const d = [b.x[0] - a.x[0], b.x[1] - a.x[1], b.x[2] - a.x[2]], l = Math.hypot(...d), gap = l - (a.r + b.r) * .62; if (gap > 0 || l < 1e-4) continue; d[0] /= l; d[1] /= l; d[2] /= l; const vn = (b.v[0] - a.v[0]) * d[0] + (b.v[1] - a.v[1]) * d[1] + (b.v[2] - a.v[2]) * d[2], J = vn < 0 ? -(1.25) * vn / (a.im + b.im) : 0; for (let q = 0; q < 3; q++) { a.v[q] -= d[q] * J * a.im; b.v[q] += d[q] * J * b.im; const s = -gap * .25 / (a.im + b.im); a.x[q] -= d[q] * s * a.im; b.x[q] += d[q] * s * b.im } if (J * Math.max(a.im, b.im) > .1) a.asleep = b.asleep = false } } }
  };
  return W;
}
