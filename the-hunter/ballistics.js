// How each rifle's bullet flies: speed lost to the air, drop, and push from the wind.
//   flight(id, metres) -> { fps, energy (ft-lb), time (s), drop (m, below a straight line from the muzzle) }
//   offset(id, metres, crosswind m/s) -> { up, side } in metres from where the sight points. Sights are set for 100 yards, 4 cm above the barrel.
// A load may name its own zero (yards) and sight height (metres). Slow, blunt ones (fade: metres in which speed falls to 37%) use plain square-law drag instead.
// The speed and drop formulas are Arthur Pejsa's, good to about 1% inside 300 yards. Weights and drag numbers are those of ordinary hunting loads.
export const LOADS = { mag300: { grains: 180, bc: .480, fps: 2953 }, bolt3006: { grains: 165, bc: .410, fps: 2789 }, semi308: { grains: 150, bc: .415, fps: 2723 }, lever3030: { grains: 170, bc: .255, fps: 2297 },
  pump12: { grains: 300, fps: 2000, fade: 462, zero: 75, high: .035 }, double12: { grains: 54, fps: 1325, fade: 122, zero: 25, high: .024 }, pistol45: { grains: 230, fps: 900, fade: 900, zero: 25, high: .0205 }, pistol10: { grains: 200, fps: 1200, fade: 480, zero: 50, high: .0287 },
  compound: { grains: 420, fps: 280, fade: 1300, zero: 20, high: .105 }, recurve: { grains: 480, fps: 185, fade: 1200, zero: 20, high: .056 } };
const YD = 1.09361, IN = .0254, HIGH = .041, G = 9.81;
export function flight(id, m) {
  const q = LOADS[id] || LOADS.bolt3006; if (q.fade) { m = Math.max(.01, m); const v = q.fps * .3048, L = q.fade, x = m / L, fps = q.fps * Math.exp(-x); return { fps, energy: q.grains * fps * fps / 450437, time: L / v * (Math.exp(x) - 1), drop: G / (v * v) * L * L / 4 * (Math.exp(2 * x) - 1 - 2 * x) } }
  const yd = Math.max(.01, m * YD), F = 166 * q.bc * Math.sqrt(q.fps), fps = q.fps * Math.max(.2, 1 - 1.5 * yd / F) ** 2;
  return { fps, energy: q.grains * fps * fps / 450437, time: yd * 3 / Math.sqrt(fps * q.fps), drop: (41.68 / q.fps / (1 / yd - 1 / F)) ** 2 * IN };
}
export function offset(id, m, cross = 0) {
  const q = LOADS[id] || LOADS.bolt3006, a = flight(id, m), ZERO = (q.zero || 100) / YD, H = q.high ?? HIGH, z = flight(id, ZERO); return { up: -H + (H + z.drop) * m / ZERO - a.drop, side: cross * Math.max(0, a.time - m * YD * 3 / q.fps) };
}
