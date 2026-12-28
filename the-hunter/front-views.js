// Where the camera goes on the opening screen, and which animals stand there, for each place to hunt. Metres on the place's map: +x east, +z south.
// A view gives: from, to (camera), at, at2 (what it looks at), fov, secs, follow (an animal to keep in the picture), focus (metres; the nearest animal if left out), soft (how much the rest blurs), store (stand near enough that the cabinet opens).
const HOG = { wild: 'hog' }, DEER = { buck: { model: 'buck-mature' }, eight: { model: 'buck-eight' }, doe: { model: 'doe-adult' }, doe2: { model: 'doe-old' } };
const PIGS = { boar: { ...HOG, model: 'hog-boar', sex: 'boar' }, sow: { ...HOG, model: 'hog-sow', sex: 'sow' }, pig: { ...HOG, model: 'hog-young', sex: 'young' }, pig2: { ...HOG, model: 'hog-young', sex: 'young' }, dog: { model: 'coyote', wild: 'coyote', sex: 'male' } };
export const CASTS = { woods: DEER, swamp: PIGS, farm: { ...PIGS, eight: DEER.eight, doe: DEER.doe, doe2: { model: 'doe-young' } } };

export function addViews(film, place) {
  const { birds, put, up, camp, stand, map } = film.tools, spot = id => map.spots.find(s => s.id === id), house = map.stands.find(s => s.id === 'house');
  // the same four at every camp
  const V = {
    // the hunter by the fire
    fire: () => { const [x, z] = camp(.9, 5.0); stand(x, z, map.camp.a + .55); return { from: up(...camp(1.6, 9.4), 1.35), to: up(...camp(1.8, 8.6), 1.42), at: up(x, z, 1.18), fov: 30, secs: 20, focus: 4.2 } },
    camp: () => ({ from: up(...camp(3.6, 13.4), 1.5), to: up(...camp(2.6, 11.4), 1.45), at: up(...camp(.9, 2), 1.7), fov: 38, secs: 20, soft: .004 }),
    cabinet: () => { const [x, z] = camp(4.85, 3); return { from: up(...camp(5.5, 6.6), 1.6), to: up(...camp(5.0, 5.4), 1.55), at: up(...camp(4.85, 1.7), 1.35), fov: 36, secs: 14, soft: .004, store: { x, z } } },
  };
  let home;
  if (place === 'swamp') {
    const d = map.ducks[0], s = spot('slough'), [lx, lz] = spot('levee').look;
    home = ['boar', 'slough', 'sounder', 'trot']; Object.assign(V, {
      // ducks on black water, seen from the bank
      slough: () => birds(s.x - 11, s.z - 6, d),
      // a sow and her pigs rooting up the levee field
      sounder: () => { const x = lx + 2, z = lz + 12; put('sow', x, z, 2.4, 'natural'); put('pig', x - 1.5, z - 1.3, 1.2, 'natural'); put('pig2', x + 1.6, z - 1.8, 3.6, 'natural'); return { from: up(x - 1.2, z + 5.0, .58), to: up(x - .6, z + 4.7, .66), at: up(x, z - .4, .45), fov: 30, secs: 14 } },
      boar: () => { put('boar', lx, lz, 2.7, 'natural'); return { from: up(lx - 4.2, lz + 3.3, .62), to: up(lx - 3.9, lz + 3.5, .7), at: up(lx, lz, .5), fov: 28, secs: 13 } },
      trot: () => { put('dog', lx + 3, lz - 8, -1.45, null, 2); return { from: up(lx - 4, lz + 2, .75), at: up(lx + 3, lz - 6, .6), follow: 'dog', high: .45, fov: 19, secs: 7 } },
      house: () => { const [a, b] = house.look, l = Math.hypot(a - house.x, b - house.z), u = (a - house.x) / l, v = (b - house.z) / l; return { from: up(house.x + u * 8 - v * 6, house.z + v * 8 + u * 6, 1.4), to: up(house.x + u * 7.4 - v * 6, house.z + v * 7.4 + u * 6, 1.4), at: up(house.x, house.z, 3), fov: 42, secs: 20, focus: 10, soft: .005 } },
    });
  } else if (place === 'farm') {
    const [wx, wz] = [104, -52], [cx, cz] = [-100, 30], d = map.ducks[0];
    home = ['wheat', 'pond', 'corn', 'trot']; Object.assign(V, {
      // deer in the young wheat
      wheat: () => { put('eight', wx, wz, 2.62, 'proud'); put('doe', wx + 7, wz - 5, 1); put('doe2', wx + 4, wz - 11, 3); return { from: up(wx + 1.2, wz + 5.9, .75), to: up(wx + .7, wz + 5.3, .85), at: up(wx, wz, .95), fov: 30, secs: 16 } },
      pond: () => { const s = spot('pond'); return birds(s.x - 7, s.z - 3, d) },
      // hogs cleaning up what the combine left
      corn: () => { put('sow', cx, cz, 2.4, 'natural'); put('boar', cx - 4.5, cz - 4, .6, 'natural'); put('pig', cx + 1.8, cz - 1.6, 3.4, 'natural'); return { from: up(cx + 1.4, cz + 5.4, .62), to: up(cx + .8, cz + 5, .7), at: up(cx - .4, cz, .5), fov: 30, secs: 14 } },
      trot: () => { put('dog', wx + 3, wz - 26, -1.45, null, 2); return { from: up(wx - 4, wz - 16, .75), at: up(wx + 3, wz - 24, .6), follow: 'dog', high: .45, fov: 19, secs: 7 } },
      house: () => { const [a, b] = house.look, l = Math.hypot(a - house.x, b - house.z), u = (a - house.x) / l, v = (b - house.z) / l; return { from: up(house.x + u * 9 - v * 6, house.z + v * 9 + u * 6, 1.2), to: up(house.x + u * 8 - v * 6, house.z + v * 8 + u * 6, 1.2), at: up(house.x, house.z, 2.9), fov: 42, secs: 20, focus: 11, soft: .005 } },
    });
  } else {
    home = ['field', 'creek', 'graze', 'run']; Object.assign(V, {
      // the big buck in the green field with the low sun coming in from one side
      field: () => { const x = 122, z = -72, a = 1.45, c = Math.cos(a), n = Math.sin(a), at = (f, o, h) => up(x + c * f - n * o, z + n * f + c * o, h); put('buck', x, z, 2.62, 'proud'); put('doe', at(8, 3, 0)[0], at(8, 3, 0)[2], 1); put('doe2', at(11, -3, 0)[0], at(11, -3, 0)[2], 3); return { from: at(-5.9, .3, .70), to: at(-5.2, -.2, .84), at: up(x, z, 1.05), fov: 28, secs: 17 } },
      // a buck and a doe wading the creek at the ford
      creek: () => { put('eight', -1, -152, 3.2, null, 1.05); put('doe', 3.5, -153, 3.2, null, 1.05); return { from: up(-9, -160, .9), to: up(-9.3, -159.4, .95), at: up(-3, -152, .8), at2: up(-5, -152, .8), fov: 22, secs: 11, soft: .019 } },
      // a doe feeding, close enough to see her hair
      graze: () => { put('doe', 122, -72, 3.0, 'natural'); put('doe2', 127, -64, 1); return { from: up(120.2, -76.2, .5), to: up(120.7, -76.0, .58), at: up(121.6, -72, .62), fov: 26, secs: 14 } },
      // two deer cross the field at a run
      run: () => { put('doe', 136, -38, 1.5, null, 9); put('eight', 138.5, -32, 1.5, null, 9); return { from: up(127, -66, .85), at: up(136, -60, 1), follow: 'doe', fov: 17, soft: .009, secs: 6 } },
      // the shooting house at the end of the field, where a morning's work starts
      house: () => { put('doe', 140, -24, 2.4, 'proud'); return { from: up(136, -32, 1.0), to: up(138, -31, 1), at: up(148, -15, 2.9), fov: 42, secs: 20 } },
    });
  }
  for (const k in V) film.view(k, { make: V[k] });
  Object.assign(film.places, { home, hunter: ['fire'], missions: ['house'], trophies: ['camp'], store: ['cabinet'] });
}
