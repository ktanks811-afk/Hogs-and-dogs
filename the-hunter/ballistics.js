// How each rifle's bullet flies: speed lost to the air, drop, and push from the wind.
//   flight(id, metres) -> { fps, energy (ft-lb), time (s), drop (m, below a straight line from the muzzle) }
//   offset(id, metres, crosswind m/s) -> { up, side } in metres from where the sight points. Sights are set for 100 yards, 4 cm above the barrel.
// The speed and drop formulas are Arthur Pejsa's, good to about 1% inside 300 yards. Weights and drag numbers are those of ordinary hunting loads.
export const LOADS = { mag300: { grains: 180, bc: .480, fps: 2953 }, bolt3006: { grains: 165, bc: .410, fps: 2789 }, semi308: { grains: 150, bc: .415, fps: 2723 }, lever3030: { grains: 170, bc: .255, fps: 2297 } };
const YD = 1.09361, IN = .0254, HIGH = .041, ZERO = 100 / YD;
export function flight(id, m) {
  const q = LOADS[id] || LOADS.bolt3006, yd = Math.max(.01, m * YD), F = 166 * q.bc * Math.sqrt(q.fps), fps = q.fps * Math.max(.2, 1 - 1.5 * yd / F) ** 2;
  return { fps, energy: q.grains * fps * fps / 450437, time: yd * 3 / Math.sqrt(fps * q.fps), drop: (41.68 / q.fps / (1 / yd - 1 / F)) ** 2 * IN };
}
export function offset(id, m, cross = 0) {
  const q = LOADS[id] || LOADS.bolt3006, a = flight(id, m), z = flight(id, ZERO); return { up: -HIGH + (HIGH + z.drop) * m / ZERO - a.drop, side: cross * Math.max(0, a.time - m * YD * 3 / q.fps) };
}
