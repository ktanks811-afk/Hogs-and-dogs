// Measurements of the built things, shared by the mesh builder (src/camp.mjs) and the page. Metres, from the middle of each building; the front is +z.
const D = 4.4, W = 6.2, F = .42;
export const CABIN = {
  w: W, d: D, wall: 2.45, floor: F, r: .135, rise: 1.35, eave: .45, porch: 1.7, wood: [-W / 2 - 1.55, .9], lantern: [1.02, 2.12, D / 2 + .32], stand: 0,
  door: { x: .2 },
  holes: [{ x: .2, y: F + 1.03, z: D / 2, w: .92, h: 2.02, door: true }, { x: -1.75, y: F + 1.32, z: D / 2, w: 1.15, h: .95 }, { x: 2.0, y: F + 1.32, z: D / 2, w: 1.05, h: .95 }, { x: W / 2, y: F + 1.32, z: -.2, w: 1.1, h: .9, side: 1 }, { x: -W / 2, y: F + 1.4, z: 1.1, w: .8, h: .7, side: 1 }],
};
export const HOUSE = { floor: 3.4 };
