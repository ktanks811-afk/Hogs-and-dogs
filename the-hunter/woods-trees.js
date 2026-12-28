// Tree shapes for the woods. Each kind gets one skeleton, meshed three ways:
//   hero (rounder trunk, within arm's reach), near (all branches), mid (main limbs, fewer and larger sprays), cast (thin copy for the wide shadow map).
// The page loads these ready-made and compressed from tex/trees.glb (src/pack.mjs); this file is what made them, and the backup if that file fails.
// Sizes are metres at scale 1 and match SIZE in woods-map.js.
import * as THREE from 'three';
import { SIZE, rng } from './woods-map.js';

// cells of tex/foliage.webp
export const CELL = { pineA: 0, pineB: 1, oak: 2, leaves: 3, hickory: 4, beech: 5, wateroak: 6, sweetgum: 7, twigA: 8, twigB: 9, cedar: 10, cane: 11, fern: 12, sedge: 13, wheat: 14, briar: 15 };
const C = CELL;
// clear: height of the lowest live limb; n: limbs; reach: longest limb; up: limb angle above level, low to high; card: spray size;
// leaf: [cell, share] list, 'twig' share stays bare; prof: limb length along the crown
export const KINDS = {
  loblolly: { bark: 'pine', clear: .56, n: 25, reach: .17, up: [.0, .85], card: 1.75, sub: 5, leaf: [[C.pineA, .5], [C.pineB, .5]], prof: t => .55 + .45 * Math.sin(Math.PI * Math.min(1, t * .9 + .28)) - .35 * t * t, stubs: 9, tuft: 3, wob: .35 },
  plantation: { bark: 'pine', clear: .56, n: 17, reach: .13, up: [.1, .9], card: 1.45, sub: 4, leaf: [[C.pineA, .5], [C.pineB, .5]], prof: t => 1 - .62 * t, stubs: 12, tuft: 3, wob: .15 },
  whiteoak: { bark: 'oak', clear: .32, n: 17, reach: .33, up: [.25, 1.15], card: 1.7, sub: 6, leaf: [[C.oak, .46], [C.twigA, .30], [C.twigB, .24]], prof: t => Math.sin(Math.PI * Math.min(1, t * .72 + .26)), stubs: 3, tuft: 2, wob: .7, fork: .72 },
  redoak: { bark: 'oak', clear: .40, n: 16, reach: .28, up: [.35, 1.2], card: 1.65, sub: 6, leaf: [[C.oak, .28], [C.sweetgum, .10], [C.twigA, .32], [C.twigB, .30]], prof: t => Math.sin(Math.PI * Math.min(1, t * .70 + .27)), stubs: 4, tuft: 2, wob: .5, fork: .78 },
  hickory: { bark: 'hickory', clear: .46, n: 15, reach: .20, up: [.05, 1.15], card: 1.6, sub: 5, leaf: [[C.hickory, .26], [C.twigA, .4], [C.twigB, .34]], prof: t => Math.sin(Math.PI * Math.min(1, t * .74 + .24)), stubs: 3, tuft: 2, wob: .35, fork: .86 },
  beech: { bark: 'beech', clear: .16, n: 22, reach: .30, up: [.02, 1.15], card: 1.5, sub: 6, leaf: [[C.beech, .62], [C.twigA, .22], [C.twigB, .16]], prof: t => Math.sin(Math.PI * Math.min(1, t * .72 + .26)), stubs: 0, tuft: 2, wob: .4, fork: .8 },
  wateroak: { bark: 'oak', clear: .30, n: 19, reach: .30, up: [.2, 1.15], card: 1.65, sub: 6, leaf: [[C.wateroak, .62], [C.twigA, .22], [C.twigB, .16]], prof: t => Math.sin(Math.PI * Math.min(1, t * .74 + .24)), stubs: 3, tuft: 2, wob: .5, fork: .8 },
  sweetgum: { bark: 'hickory', clear: .40, n: 24, reach: .17, up: [.1, 1.0], card: 1.45, sub: 5, leaf: [[C.sweetgum, .30], [C.hickory, .08], [C.twigA, .34], [C.twigB, .28]], prof: t => 1 - .72 * t, stubs: 4, tuft: 2, wob: .15 },
  sycamore: { bark: 'beech', clear: .38, n: 15, reach: .30, up: [.3, 1.15], card: 1.7, sub: 6, leaf: [[C.beech, .16], [C.twigA, .46], [C.twigB, .38]], prof: t => Math.sin(Math.PI * Math.min(1, t * .72 + .26)), stubs: 1, tuft: 2, wob: .6, fork: .75, pale: 1 },
  snag: { bark: 'hickory', clear: .35, n: 7, reach: .12, up: [-.1, .7], card: 0, sub: 0, leaf: [], prof: () => .7, stubs: 14, tuft: 0, wob: .2, broken: true },
  sapling: { bark: 'beech', clear: .22, n: 13, reach: .34, up: [.25, 1.0], card: .82, sub: 2, leaf: [[C.beech, .72], [C.twigA, .28]], prof: t => 1 - .55 * t, stubs: 0, tuft: 2, wob: .18, small: true },
  holly: { bark: 'beech', clear: .10, n: 26, reach: .27, up: [.1, .9], card: .85, sub: 2, leaf: [[C.wateroak, .3], [C.cedar, .7]], prof: t => 1.02 - .85 * t, stubs: 0, tuft: 3, wob: .05, small: true },
  cedar: { bark: 'hickory', clear: .05, n: 40, reach: .23, up: [.35, 1.2], card: .95, sub: 1, leaf: [[C.cedar, 1]], prof: t => 1.02 - .88 * t, stubs: 0, tuft: 3, wob: .04, small: true },
  // the swamp's own (its plant sheet, tex/swamp, has cypress feathers in the hickory cell and Spanish moss in the beech cell; `hang` cards drop straight down)
  cypress: { bark: 'hickory', clear: .50, n: 21, reach: .150, up: [-.05, .75], card: 1.6, sub: 5, leaf: [[C.hickory, .44], [C.twigA, .16], [C.twigB, .12], [C.beech, .28]], hang: C.beech, prof: t => t > .8 ? .8 : .72 + .28 * Math.sin(Math.PI * t), stubs: 5, tuft: 2, wob: .22, place: 'swamp', foot: 1.75, rise: 5.2, ribs: 7 },
  tupelo: { bark: 'oak', clear: .46, n: 15, reach: .16, up: [.1, 1.0], card: 1.5, sub: 5, leaf: [[C.twigA, .38], [C.twigB, .30], [C.beech, .20], [C.sweetgum, .12]], hang: C.beech, prof: t => Math.sin(Math.PI * Math.min(1, t * .74 + .24)), stubs: 4, tuft: 2, wob: .45, fork: .82, place: 'swamp', foot: 1.5, rise: 4.2, ribs: 4 },
  knee: { bark: 'hickory', clear: .99, n: 0, reach: .12, up: [0, 0], card: 0, sub: 0, leaf: [], prof: () => 1, stubs: 0, tuft: 0, wob: .05, small: true, post: true, place: 'swamp' },
  youngpine: { bark: 'pine', clear: .06, n: 26, reach: .29, up: [.35, 1.1], card: .92, sub: 1, leaf: [[C.pineA, .5], [C.pineB, .5]], prof: t => 1.02 - .72 * t, stubs: 0, tuft: 3, wob: .06, small: true },
};
export const kindsOf = map => map.kinds || Object.keys(KINDS).filter(k => !KINDS[k].place);      // the kinds a map plants
const V = (x, y, z) => new THREE.Vector3(x, y, z);

const SPACE = new Set(['whiteoak', 'redoak', 'hickory', 'beech', 'wateroak', 'sweetgum', 'sycamore']), FRACTAL = new Set(['sapling']);
function skeleton(kind, seed) {
  const K = KINDS[kind], r = rng(seed), [R, H] = SIZE[kind], U = (a, b) => a + (b - a) * r(), limbs = [], cards = [];
  const wob = [U(0, 6), U(0, 6)], N = 13, top = K.broken ? .97 : 1;
  const axis = t => V(Math.sin(t * 4.2 + wob[0]) - Math.sin(wob[0]), 0, Math.sin(t * 3.4 + wob[1]) - Math.sin(wob[1])).multiplyScalar(K.wob * .42).setY(t * H * top);
  const rad = t => { if (K.post) return R * (1.5 - 1.15 * t ** 1.6) * (t > .97 ? .5 : 1); const y = t * H, taper = K.fork && t > K.fork ? 1 - .62 * K.fork - (t - K.fork) * 1.45 : 1 - .62 * t - (K.broken ? 0 : .32 * t ** 5); return R * Math.max(.05, taper * 1.05) + R * (K.foot || .55) * Math.exp(-y / (R * (K.rise || 1.6))) };
  const tp = []; for (let i = 0; i <= N; i++) { const t = i < 3 ? [0, .012, .035][i] : .035 + (i - 2) / (N - 2) * .965; tp.push({ p: axis(t), r: rad(t) }) } limbs.push({ pts: tp, lv: 0 });
  const centre = V(0, H * (K.clear + 1) / 2, 0), pick = () => { let q = r(); for (const [c, w] of K.leaf) if ((q -= w) < 0) return c; return K.leaf[0]?.[0] };
  const fine = K.bark === 'pine' ? .8 : K.small ? .66 : .64;       // near sprays are life size, so there are more of them
  const card = (p, d, s) => { if (!K.card) return; const q = { p, d: d.clone().normalize(), s: K.card * fine * s * U(.75, 1.25), c: pick(), roll: U(0, 6.283), k: r() }; if (K.hang && q.c === K.hang) { q.d = V(U(-.08, .08), -1, U(-.08, .08)).normalize(); q.s *= 1.15 } cards.push(q) };
  const grow = (p, d, L, r0, n, lift, wig) => { const pts = [{ p: p.clone(), r: r0 }], q = p.clone(), e = d.clone(); for (let i = 1; i <= n; i++) { e.y += lift / n; e.x += U(-wig, wig); e.z += U(-wig, wig); e.y += U(-wig, wig) * .6; e.normalize(); q.addScaledVector(e, L / n); pts.push({ p: q.clone(), r: Math.max(r0 * (1 - i / n * .82), .004) }) } return { pts, end: e } };
  let az = U(0, 6.28); const grown = SPACE.has(kind) ? colonize() : FRACTAL.has(kind) ? fractal() : false;
  for (let i = 0; i < (grown ? 0 : K.n); i++) {
    const t = (i + U(.1, .9)) / K.n, ht = K.clear + (1 - K.clear) * (t * .965), o = axis(ht); az += 2.4 + U(-.45, .45);
    const el = K.up[0] + (K.up[1] - K.up[0]) * t + U(-.16, .16), L = H * K.reach * Math.max(.12, K.prof(t)) * U(.72, 1.18), d = V(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el));
    const a = grow(o, d, L, Math.min(rad(ht) * .62, .02 + L * (K.small ? .009 : .0145)), 5, K.bark === 'pine' ? .55 : .35, K.wob * .28 + .03); limbs.push({ pts: a.pts, lv: 1 });
    for (let j = 0; j < K.sub; j++) {
      const f = U(.28, .97), k = Math.min(4, Math.floor(f * 5)), q = a.pts[k].p.clone().lerp(a.pts[k + 1].p, f * 5 - k), dir = a.pts[k + 1].p.clone().sub(a.pts[k].p).normalize(), side = V(-dir.z, 0, dir.x).normalize().multiplyScalar(j % 2 ? 1 : -1);
      const e = dir.multiplyScalar(U(.5, .9)).add(side.multiplyScalar(U(.45, 1))).add(V(0, U(-.05, .55), 0)).normalize(), l2 = L * U(.24, .46) * (1.25 - f * .45), b = grow(q, e, l2, Math.max(a.pts[k].r * .42, .006), 2, .25, .12); limbs.push({ pts: b.pts, lv: 2 });
      for (let m = 0; m < K.tuft + (K.bark === 'pine' ? 0 : 2); m++) { const w = m === 0 ? 2 : r() < .5 ? 1 : 2, g = b.end.clone().add(V(U(-.8, .8), U(-.35, .7), U(-.8, .8))); card(b.pts[w].p.clone().lerp(b.pts[1].p, m ? U(0, .8) : .12), g, m ? .86 : 1) }
    }
    if (K.tuft) { card(a.pts[5].p.clone().lerp(a.pts[4].p, .3), a.end, 1.05); if (K.small) for (let m = 0; m < K.tuft + 3; m++) { const w = Math.floor(U(1, 4.9)); card(a.pts[w].p, a.end.clone().add(V(U(-.8, .8), U(-.2, .7), U(-.8, .8))), .92) } }
  }
  // space colonization: points of light and air fill the crown, the nearest twig grows toward each one, and a point is used up when a twig gets there.
  // Limbs then thicken by what they carry (each parent holds the sum of its children to the power 2.3), as real wood does.
  function colonize() {
    const D = H * .026, reach2 = (H * .24) ** 2, eat2 = (D * 1.9) ** 2, A = [], T = [], add = (p, up, d) => { T.push({ p, up, d, kids: [], w: 0, s: V(0, 0, 0), n: 0 }); if (up >= 0) T[up].kids.push(T.length - 1); return T.length - 1 };
    for (let i = 0; i < 150 + K.n * 9; i++) { const t = r() ** .85, a = U(0, 6.283), R2 = H * K.reach * Math.max(.12, K.prof(t)) * Math.sqrt(U(.10, 1)) * (1 + .22 * Math.sin(a * 2 + wob[0]) + .12 * Math.sin(a * 3 + wob[1])), c = axis(Math.min(.98, K.clear + (1 - K.clear) * t)); A.push({ p: V(c.x + Math.cos(a) * R2, H * Math.min(1.01, K.clear * .98 + (1.03 - K.clear) * t) + U(-.3, .3), c.z + Math.sin(a) * R2), q: -1, d: 1e9 }) }
    const stem = Math.round((1 - K.clear * .86) * H / D); for (let i = 0; i <= stem; i++) add(axis(K.clear * .86 + (1 - K.clear * .86) * i / stem * .985), i - 1, V(0, 1, 0)); const base = T.length; let from = 0;
    for (let turn = 0; turn < 46 && A.length; turn++) {
      for (const a of A) for (let k = from; k < T.length; k++) { const l = a.p.distanceToSquared(T[k].p); if (l < a.d) { a.d = l; a.q = k } } from = T.length; const on = new Set();
      for (const a of A) if (a.d < reach2 || turn < 3) { const b = T[a.q]; b.s.add(V(0, 0, 0).subVectors(a.p, b.p).normalize()); b.n++; on.add(a.q) } let any = 0;
      for (const k of on) { const b = T[k], e = b.s.clone().multiplyScalar(1 / b.n); if (k < base) e.y += .10; e.addScaledVector(b.d, k < base ? 0 : .55).add(V(U(-.22, .22), U(-.10, .20), U(-.22, .22))); b.s.set(0, 0, 0); b.n = 0; if (e.lengthSq() < .01 || b.kids.length > (k < base ? 3 : 2)) continue; e.normalize(); add(b.p.clone().addScaledVector(e, D), k, e); any++ } if (!any) break;
      for (let i = A.length; i--;) { const a = A[i]; for (let k = from; k < T.length; k++) if (a.p.distanceToSquared(T[k].p) < eat2) { A.splice(i, 1); break } }
    }
    for (let i = T.length; i--;) { const b = T[i]; if (!b.kids.length) b.w = 1; if (b.up >= 0) T[b.up].w += b.w; b.len = 1 + Math.max(0, ...b.kids.map(k => T[k].len)) }      // w: how many tips it feeds
    const thick = w => .0085 * Math.pow(w, 1 / 2.05) * (H / 20), at = (c, n) => Array.from({ length: n }, (_, i) => { const f = i / (n - 1) * (c.length - 1), k = Math.min(c.length - 2, Math.floor(f)), a = c[k], b = c[k + 1]; return { p: a.p.clone().lerp(b.p, f - k), r: Math.max(.004, a.r + (b.r - a.r) * (f - k)) } }), queue = [], tips = [];
    for (let i = 0; i < base; i++) for (const k of T[i].kids) if (k >= base) queue.push([i, k, 1]);
    while (queue.length) { const [o, k0, lv] = queue.shift(), c = [{ p: T[o].p, r: thick(T[k0].w) * 1.12 }]; let k = k0; for (;;) { const b = T[k]; c.push({ p: b.p, r: thick(b.w) * (b.kids.length ? 1 : .5) }); if (!b.kids.length) break; const s = [...b.kids].sort((x, y) => T[y].w * 4 + T[y].len - T[x].w * 4 - T[x].len); for (const q of s.slice(1)) queue.push([k, q, 2]); k = s[0] } if (c.length < 3 && lv === 1 && r() < .5) continue; limbs.push({ pts: at(c, lv === 1 ? 6 : 3), lv }); const e = c[c.length - 1].p.clone().sub(c[Math.max(0, c.length - 3)].p).normalize(); tips.push({ c, e, L: c.length * D }) }
    const want = Math.round(K.n * K.sub * (K.tuft + 2) * .92), sum = tips.reduce((a, b) => a + b.L, 0); for (const b of tips) { const n = Math.max(1, Math.round(want * b.L / sum)); for (let m = 0; m < n; m++) { const f = m ? 1 - U(0, .62) : .97, g = f * (b.c.length - 1), k = Math.min(b.c.length - 2, Math.floor(g)); card(b.c[k].p.clone().lerp(b.c[k + 1].p, g - k), b.e.clone().add(V(U(-.8, .8), U(-.35, .7), U(-.8, .8)).multiplyScalar(m ? 1 : .35)), m ? .86 : 1) } }
    return true;
  }
  // a fractal tree: every limb is a smaller copy of the whole, turned by the golden angle
  function fractal() {
    const go = (p, d, L, r0, lv, spin) => {
      const a = grow(p, d, L, r0, lv === 1 ? 5 : 2, .30, .10), n = a.pts.length - 1; limbs.push({ pts: a.pts, lv: Math.min(lv, 3) }); const kids = lv === 1 ? 5 : lv === 2 ? 2 : 0;
      for (let i = 0; i < kids; i++) { const f = .34 + .58 * (i + U(.1, .9)) / kids, k = Math.min(n - 1, Math.floor(f * n)), q = a.pts[k].p.clone().lerp(a.pts[k + 1].p, f * n - k), dir = a.pts[k + 1].p.clone().sub(a.pts[k].p).normalize(), s = V(-dir.z, .25, dir.x).normalize().multiplyScalar((i + spin) % 2 ? 1 : -1); go(q, dir.multiplyScalar(.72).add(s.multiplyScalar(U(.45, .8))).normalize(), L * (.60 - .26 * f) * U(.8, 1.2), Math.max(.004, a.pts[k].r * .5), lv + 1, i) }
      const m = lv === 1 ? 3 : lv === 2 ? 3 : 1; for (let i = 0; i < m; i++) { const f = i ? U(.45, 1) : .96, k = Math.min(n - 1, Math.floor(f * n)); card(a.pts[k].p.clone().lerp(a.pts[k + 1].p, f * n - k), a.end.clone().add(V(U(-.8, .8), U(-.2, .7), U(-.8, .8)).multiplyScalar(i ? 1 : .3)), .80) }
    };
    for (let i = 0; i < K.n; i++) { const t = (i + U(.1, .9)) / K.n, ht = K.clear + (1 - K.clear) * t * .965; az += 2.39996 + U(-.2, .2); const el = K.up[0] + (K.up[1] - K.up[0]) * t + U(-.14, .14), L = H * K.reach * Math.max(.12, K.prof(t)) * U(.75, 1.15); go(axis(ht), V(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el)), L, Math.min(rad(ht) * .62, .02 + L * .009), 1, i) } return true;
  }
  if (K.tuft) for (let m = 0; m < 5; m++) card(axis(U(.9, .985)), V(U(-.6, .6), 1, U(-.6, .6)), .9);
  for (let i = 0; i < K.stubs; i++) { const ht = U(.16, K.clear * .98), a2 = U(0, 6.28), L = U(.25, 1.5); limbs.push({ pts: grow(axis(ht), V(Math.cos(a2), U(-.25, .25), Math.sin(a2)), L, U(.012, .03), 2, -.1, .15).pts, lv: 3 }) }
  return { kind, K, H, R, limbs, cards, centre };
}

const TILE = { pine: [1.05, 1.5], oak: [1.25, 1.7], hickory: [1.1, 1.5], beech: [1.5, 2] };       // metres of real bark across one texture
// the trunk with extra rings blended in, for standing right beside a tree
const finer = pts => { const out = []; pts.forEach((s, i) => { out.push(s); const n = pts[i + 1]; if (!n) return; const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 2)], p = s.p.clone().multiplyScalar(.5625).addScaledVector(n.p, .5625).addScaledVector(a.p, -.0625).addScaledVector(b.p, -.0625); if (i > 0 && i < pts.length - 2) out.push({ p, r: (s.r + n.r) / 2 }) }); return out };
function meshLimbs(sk, mode) {
  const P = [], N = [], UV = [], CO = [], I = [], [tu, tv] = TILE[sk.K.bark], q = new THREE.Quaternion(), X = V(1, 0, 0), up = V(0, 1, 0), n = V(0, 0, 0);
  for (const l of sk.limbs) {
    const full = mode === 'hero' || mode === 'near'; if (!full && l.lv > 1 || mode === 'near' && l.lv === 3 && FRACTAL.has(sk.kind)) continue;
    let pts = l.pts, sides = mode === 'hero' ? [18, 6, 3, 4][l.lv] : mode === 'near' ? [9, 4, 3, 3][l.lv] : l.lv === 0 ? 6 : 3; if (sk.K.small && l.lv === 0) sides = mode === 'hero' ? 8 : mode === 'near' ? 5 : 3;
    if (!full) pts = l.lv === 0 ? [0, 2, 5, 8, 11, 13].map(i => pts[i]) : [pts[0], pts[2], pts[5]]; else if (mode === 'near') { if (l.lv === 1) pts = [0, 1, 3, 5].map(i => pts[i]); else if (l.lv > 1) pts = [pts[0], pts[2]] } else if (l.lv === 0 && !sk.K.small) pts = finer(pts);
    const flare = l.lv === 0 ? pts.findIndex(s => s.p.y > sk.H * (sk.K.foot ? .11 : .034)) : 0;
    const base = P.length / 3, dir = pts[pts.length - 1].p.clone().sub(pts[0].p).normalize(), around = Math.max(1, Math.round(6.283 * pts[0].r * .8 / tu)); let v = 0; q.setFromUnitVectors(up, dir);
    pts.forEach((s, i) => {
      if (i) v += s.p.distanceTo(pts[i - 1].p) / tv; const rr = s.r * (mode === 'cast' ? .8 : 1);
      for (let k = 0; k <= sides; k++) {
        const a = k / sides * 6.2832, lump = l.lv === 0 && i <= flare && full ? 1 + .17 * (1 - i / (flare + 1)) * (Math.sin(a * (sk.K.ribs || 4) + sk.R * 90) + .4 * Math.sin(a * 7 + sk.R * 40)) : 1; n.set(Math.cos(a), 0, Math.sin(a)).applyQuaternion(q);
        P.push(s.p.x + n.x * rr * lump, s.p.y + n.y * rr * lump - (l.lv === 0 && i === 0 ? .35 : 0), s.p.z + n.z * rr * lump); N.push(n.x, n.y, n.z); UV.push(k / sides * around, v); let c = l.lv === 0 ? (i === 0 ? .55 : s.p.y < sk.H * .02 ? .8 : 1) : .85; if (sk.K.pale) c *= 1 + .75 * Math.min(1, Math.max(0, s.p.y / sk.H * 2 - .5)); CO.push(c);
        if (i && k) { const b = base + i * (sides + 1) + k; I.push(b - 1, b, b - sides - 2, b, b - sides - 1, b - sides - 2) }
      }
    });
  }
  return geo(P, N, UV, CO, null, I);
}
function meshCards(sk, mode) {
  const P = [], N = [], UV = [], CO = [], F = [], I = [], pine = sk.K.bark === 'pine', skip = mode === 'near' || mode === 'hero' ? 1 : pine ? .62 : .48, grow = mode === 'near' || mode === 'hero' ? 1 : pine ? 1.24 : 1.42, x = V(0, 0, 0), y = V(0, 0, 0), z = V(0, 0, 0), n = V(0, 0, 0), crownR = sk.H * sk.K.reach;
  for (const c of sk.cards) {
    if (c.k > skip) continue; const s = c.s * grow; y.copy(c.d); x.set(Math.cos(c.roll), .35 * Math.sin(c.roll * 3), Math.sin(c.roll)); z.crossVectors(x, y).normalize(); x.crossVectors(y, z).normalize();
    const u0 = (c.c % 4) / 4, v0 = 1 - (Math.floor(c.c / 4) + 1) / 4, b = P.length / 3, m = c.p.clone().addScaledVector(y, s * .5), o = m.clone().sub(sk.centre); o.y *= .7; const ao = Math.min(1, .58 + .5 * o.length() / Math.max(crownR, sk.H * (1 - sk.K.clear) * .4)); o.normalize();
    for (const [i, j] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
      const e = i - .5; P.push(c.p.x + x.x * e * s + y.x * j * s, c.p.y + x.y * e * s + y.y * j * s, c.p.z + x.z * e * s + y.z * j * s); n.copy(o).addScaledVector(z, z.dot(o) > 0 ? .45 : -.45).addScaledVector(x, e * .7); n.y += .3; n.normalize(); N.push(n.x, n.y, n.z); UV.push(u0 + (.004 + .992 * i) / 4, v0 + (.004 + .992 * j) / 4); CO.push(ao); F.push(j);
    }
    I.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  return P.length ? geo(P, N, UV, CO, F, I) : null;
}
export function geo(P, N, UV, CO, F, I) {
  const g = new THREE.BufferGeometry(), A = (n, a, k) => g.setAttribute(n, new THREE.BufferAttribute(new Float32Array(a), k)); A('position', P, 3); A('normal', N, 3); A('uv', UV, 2); A('shade', CO, 1); A('flex', F || CO.map(() => 0), 1); g.setIndex(I); return g;
}
// trunk and limbs as tapered capsules [x, y, z, r, x, y, z, r, level], for hits. Same seed, same tree.
export function capsules(kind, seed) { const out = []; for (const l of skeleton(kind, seed).limbs) { if (l.lv > 1) continue; const p = l.lv ? [l.pts[0], l.pts[2], l.pts[5]] : l.pts; for (let i = 1; i < p.length; i++) { const a = p[i - 1], b = p[i]; out.push([a.p.x, a.p.y, a.p.z, a.r, b.p.x, b.p.y, b.p.z, b.r, l.lv]) } } return out }
export const VARIANTS = { loblolly: 3, plantation: 2, whiteoak: 2, redoak: 2, sapling: 2, youngpine: 2, hickory: 2, beech: 2, cypress: 3, tupelo: 2 };
export const seedOf = (kind, v) => 11 + v * 37 + kind.length * 5;
export function buildTree(kind, seed) {
  const sk = skeleton(kind, seed), g = {}; let w = 0; for (const c of sk.cards) w = Math.max(w, Math.hypot(c.p.x, c.p.z) + c.s * .8); for (const l of sk.limbs) for (const p of l.pts) w = Math.max(w, Math.hypot(p.p.x, p.p.z));
  for (const m of ['near', 'mid', 'cast']) g[m] = { bark: meshLimbs(sk, m), leaf: m === 'cast' ? null : meshCards(sk, m) }; g.cast.leaf = g.mid.leaf; g.hero = { bark: meshLimbs(sk, 'hero'), leaf: g.near.leaf };
  let top = sk.H; for (const c of sk.cards) top = Math.max(top, c.p.y + c.d.y * c.s); return { kind, ...g, width: w * 1.02, height: top * 1.01, bark: sk.K.bark };
}
