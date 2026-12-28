// What gives a hunter away, and how the woods answer. deer-society.js already handles what a deer sees; this adds what it smells, and what the herd remembers.
//   const N = createSenses({ map, woods, herd, deer, life, save })
//   N.update(dt, me, { wind: [x, z], hide, clean, wet, gust })     each frame of a hunt     N.onscent = deer => {}
//   N.at(x, z, me, wind)       how strong your scent is there, 0 to 1
//   N.shot(at, loud)  N.press(x, z)      hunting pressure: 0 is quiet ground     N.newDay()     N.lure(post)
// Follows what is known: a deer that smells a person leaves, one that only suspects stops and tests the air. Scent spreads into a widening, wandering plume downwind,
// passes over deer close to a hunter who sits up high, and rain knocks it down. GPS collar studies in South Carolina and at Auburn found bucks keep away from a stand for about three days after it is hunted,
// so pressure fades to a little under half with each new hunt.
import * as THREE from 'three';
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), N0 = 20, CELL = 25;
export function createSenses({ map, woods, herd, deer, life, save, keepIt }) {
  const F = save.field, N = { onscent: null, lures: [], over: 0 }, P = new Float32Array(N0 * N0); for (const [i, v] of F.pressure || []) if (i >= 0 && i < P.length) P[i] = clamp(+v || 0, 0, 3); let tick = 0, sit = 0, habit = 0, stale = 0, t = 0; const cell = (x, z) => clamp(Math.floor((z + 250) / CELL), 0, N0 - 1) * N0 + clamp(Math.floor((x + 250) / CELL), 0, N0 - 1);
  N.at = (x, z, me, wind, { up = 0, hide = 1 } = {}) => {
    const v = Math.hypot(...wind) || 1, wx = wind[0] / v, wz = wind[1] / v, dx = x - me.x, dz = z - me.z, a = dx * wx + dz * wz, c = Math.abs(dx * wz - dz * wx), d = Math.hypot(dx, dz); if (d < 4) return hide; if (a < 0) return 0; const wide = 2.5 + a * .20 + 1.2 * Math.sin(t * .35 + a * .05), over = up > 2 ? clamp((a - up * 2.5) / 35, .12, .8) : 1; return Math.exp(-((c / wide) ** 2)) / (1 + a / 42) * over * hide * clamp(1.25 - v * .06, .7, 1.2);
  };
  N.press = (x, z) => P[cell(x, z)]; N.add = (x, z, k, r = 1) => { const i0 = Math.floor((x + 250) / CELL), j0 = Math.floor((z + 250) / CELL); for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) { const I = i0 + i, J = j0 + j; if (I < 0 || J < 0 || I >= N0 || J >= N0) continue; const q = J * N0 + I; P[q] = Math.min(3, P[q] + k / (1 + Math.hypot(i, j))) } stale = 1 };
  N.shot = (at, loud) => N.add(at[0], at[2], .9 * clamp(loud, .15, 1.2), 2); N.each = f => P.forEach((v, i) => { if (v > .25) f((i % N0) * CELL - 250, Math.floor(i / N0) * CELL - 250, CELL, v) });
  const keep = () => { stale = 0; F.pressure = [...P].map((v, i) => [i, +v.toFixed(2)]).filter(q => q[1] > .05) }; N.newDay = () => { for (let i = 0; i < P.length; i++) P[i] *= .45; keep(); keepIt() };
  // deer choose where to feed, bed and walk with that in mind: of a few places they could go, the quiet one wins
  const spot = herd.spot.bind(herd); herd.spot = (x, z, R) => { let best = spot(x, z, R), q = N.press(...best); if (q < .3) return best; for (let i = 0; i < 4; i++) { const b = spot(x, z, R * 1.35), v = N.press(...b); if (v < q) { q = v; best = b } } return best };

  // ---------- where the families spend each part of the day ----------
  const cover = h => { if (h.rest) return h.rest; let best = [h.x, h.z], k = -9; for (let i = 0; i < 60; i++) { const a = i * 2.4, r = 30 + i * 1.3, x = clamp(h.x + Math.cos(a) * r, -225, 225), z = clamp(h.z + Math.sin(a) * r, -225, 225); if (map.edgeOf(x, z) > -8 || map.waterAt(x, z) !== null || map.campD(x, z) < 30 || herd.side(x, z) !== herd.side(h.x, h.z)) continue; const s = { bedding: 3, pines: 1.6, bottom: 1, hardwood: .8 }[map.zoneAt(x, z)] + clamp(map.trailD(x, z) / 6, 0, 1) + clamp(map.roadD(x, z) / 14, 0, 1) - r / 70; if (s > k) { k = s; best = [x, z] } } return h.rest = best };
  function* nap(a) { const p = cover(a.den ||= { x: a.home.x, z: a.home.z }); a.say('Slipping off to bed'); yield* a.go(herd.spot(p[0], p[1], 14), { speed: 1.1, near: 2, max: 150 }); a.say('Bedded, watching his back trail'); yield* a.act('bed', a.rnd(70, 150)); yield* a.calm() }
  function habits() {
    const T = woods.time, noon = T === 'midday', hunted = woods.uniforms.uRain?.value > .3; for (const a of herd.deer) {
      if (a.wild || a.leader || !a.home || a.fawn || a.fleeing > 0 || a.duel || a.struck || a.tending || a.coming) continue; const h = a.den ||= { x: a.home.x, z: a.home.z, r: a.home.r };
      if (!a.buck || a.doing === 'Leading the bachelor group') { if (herd.season?.id === 'rut' && a.buck) continue; const away = noon || hunted || N.press(h.x, h.z) > 1.1, to = away ? cover(h) : [h.x, h.z]; if (Math.hypot(a.home.x - to[0], a.home.z - to[1]) > 5) { a.home = { x: to[0], z: to[1], r: away ? 16 : h.r }; if (Math.hypot(a.x - to[0], a.z - to[1]) > 30 && Math.random() < .5) a.life = null } }
      else if (noon && herd.season?.id === 'prerut' && !a.m.isDown && Math.random() < .10) a.live(nap(a));
    }
  }

  // ---------- doe scent on a wick: a buck that crosses its downwind side comes to see ----------
  function* check(a, p) { a.coming = p; a.say('Smells a doe'); yield* a.calm(); a.b.pose('wary', 6, { hd: -.30, flare: 0 }); yield a.rnd(1.5, 3); a.say('Following a doe’s scent upwind'); yield* a.go([p.x + a.rnd(-1, 1), p.z + a.rnd(-1, 1)], { speed: 1.5, near: 2, pose: 'trail', max: 130 }); if (Math.hypot(a.x - p.x, a.z - p.z) < 5) { yield* a.face(p, .3); a.say('Testing the scent'); yield* a.act('curl', 9); yield* a.calm(); a.b.utter('tending'); a.b.pose('wary', 6, { yaw: a.rnd(-1, 1) }); yield a.rnd(3, 6); if (a.r() < .5) { yield* a.act('graze', a.rnd(8, 16)); yield* a.calm() } } a.lured = herd.time + 200 }
  N.lure = p => { N.lures.push({ ...p, left: 420 }); if (N.lures.length > 3) N.lures.shift() };
  function lures(dt, wind) { for (const p of N.lures) { p.left -= dt; const take = { fall: .10, prerut: .35, rut: .65 }[herd.season?.id] || 0; for (const a of herd.deer) { if (!a.buck || a.fleeing > 0 || a.duel || a.struck || a.coming || a.lured > herd.time || a.m.isDown || a.tending && Math.random() < .8) continue; const k = N.at(a.x, a.z, p, wind); if (k > .06 && Math.random() < take * dt * .35 * Math.min(1, k * 4)) { a.lured = herd.time + 60; a.live(check(a, p)) } } } N.lures = N.lures.filter(p => p.left > 0) }

  // ---------- your own scent ----------
  function* test(a, me) { a.say('Has smelled something'); if (a.m.isDown) { a.b.pose('wary'); yield 2; return } yield* a.calm(); yield* a.face(me, .5); a.b.pose('wary', 9, { n1: .30, hd: -.40, tail: .25 }); yield a.rnd(2, 4); if (a.r() < .5) { a.b.start('stomp'); yield 3.5; yield* a.calm() } }
  N.update = (dt, me, { wind, up = 0, hide = 1 }) => {
    t += dt; if ((tick -= dt) < 0) { const h = .25; tick = h; N.over = 0; for (const a of herd.deer) { if (a.fawn === 'new' || a.struck) continue; const s = N.at(a.x, a.z, me, wind, { up, hide }), d = Math.hypot(a.x - me.x, a.z - me.z); a.nose = Math.max(0, (a.nose || 0) + (s > .10 ? s * h * (a.lost ? .5 : 1) * (a.buck && a.years > 4 ? 1.25 : 1) : -.05 * h)); if (a.fleeing > 0) { a.nose = 0; continue } N.over = Math.max(N.over, s > .10 ? s : 0);
      if (a.nose > 2.4 || d < 9 && s > .6) { a.nose = 0; a.b.utter('snort'); herd.alarm(a, { x: me.x, z: me.z }); N.add(a.x, a.z, .25, 0); N.onscent?.(a, d) } else if (a.nose > 1.0 && !(a.tested > herd.time) && !a.duel) { a.tested = herd.time + 14; a.live(test(a, me)) } }
      lures(h, wind) }
    if ((sit += dt) > 20) { N.add(me.x, me.z, .035, 0); sit = 0 } if ((habit -= dt) < 0) { habit = 9; habits(); if (stale) keep() }
  };
  return N;
}
