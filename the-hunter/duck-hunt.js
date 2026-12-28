// Ducks in the hunt: puts the flocks on the water, lets a shotgun's pattern reach them, and picks up what falls. ducks.js is the birds themselves.
//   const D = await createDuckHunt({ scene, map, ground, sound, gun, breaks, woods, say, yards, tagged })      tagged(facts) -> { paid, xp }
//   D.update(dt, person, cam, walking)   D.heard(at, loud)   D.reset()   D.nearest(me) -> { x, z, d } of a bird that is down
// A place without ducks gets the same functions, doing nothing. The day's limit is Alabama's: 6 ducks, of which 4 mallards (2 hens) and 3 wood ducks.
import { createDucks, DUCKS } from './ducks.js';

const LIMIT = { all: 6, mallard: 4, hen: 2, wood: 3 }, REACH = 3.2;
export async function createDuckHunt({ scene, map, ground, sound, gun, breaks, woods, say, yards, tagged }) {
  if (!map.ducks?.length) return { ducks: [], update() { }, heard() { }, reset() { }, nearest: () => null };
  const K = await createDucks({ scene, map, ground, sound }), bag = { all: 0, mallard: 0, hen: 0, wood: 0 }; let fired = 0, now = 0;
  const props = gun.props, land = gun.onLand, over = f => bag.all > LIMIT.all ? 'over the limit of 6 ducks' : bag[f.kind] > LIMIT[f.kind] ? `over the limit of ${LIMIT[f.kind]} ${f.kind === 'wood' ? 'wood ducks' : 'mallards'}` : f.kind === 'mallard' && f.sex === 'hen' && bag.hen > LIMIT.hen ? 'over the limit of 2 mallard hens' : '';
  // birds are tried with the bottles on the rail: whatever is nearest along the line stops the shot. A shotgun throws one pattern a shot, however many pellets are drawn
  gun.props = (o, d, max) => { const p = props?.(o, d, max), shot = gun.kind?.type === 'shotgun', first = now - fired > .05; const q = K.cast(o, d, p ? p.t : max, shot && first ? { size: .015, reach: 52 } : null); if (!q) return p; if (shot) fired = now; return { ...q, what: 'duck', n: [0, 1, 0], prop: 'duck' } };
  gun.onLand = (h, d) => { if (h.what !== 'duck') return land?.(h, d); const down = K.hit(h); if (down.length) say(down.length > 1 ? `${down.length} ducks down` : `${DUCKS[down[0].kind][down[0].sex].name} down, ${yards(h.t)} yards`) };
  K.onsplash = (x, z) => { woods.ripple(x, z, 1.2); const y = map.waterAt(x, z); if (y === null) return; for (let i = 0; i < 9; i++) gun.fx.spawn(5, x, y + .03, z, (Math.random() - .5) * 1.8, .8 + Math.random() * 1.6, (Math.random() - .5) * 1.8, { life: .7, size: .025, color: [.5, .53, .54] }) };
  K.onwake = (x, z) => woods.ripple(x, z, .35); K.onfeathers = b => { for (let i = 0; i < 16; i++) gun.fx.spawn(3, b.x, b.y + .08, b.z, (Math.random() - .5) * 2.2, Math.random() * 1.4, (Math.random() - .5) * 2.2, { life: 4 + Math.random() * 3, size: .035 + Math.random() * .04, color: [2.2, 2.1, 1.9] }) };
  const step = K.update; K.nearest = me => { let best = null; for (const b of K.fallen) if (b.state === 'dead') { const d = Math.hypot(b.x - me.x, b.z - me.z); if (!best || d < best.d) best = { x: b.x, z: b.z, d, bird: b } } return best };
  K.update = (dt, who, cam, walking) => {
    now += dt; step(dt, who, cam); if (!walking || !who) return; const n = K.nearest(who); if (!n || n.d > REACH || n.bird.age < .8) return;
    const f = { ...K.facts(n.bird), coat: 'natural', coatName: '', yards: yards(n.bird.far || 1) }; K.take(n.bird); bag.all++; bag[f.kind]++; if (f.kind === 'mallard' && f.sex === 'hen') bag.hen++; const o = over(f); if (o) return say(`${f.name}: ${o} for today. No pay for this one.`, 4); const r = tagged(f); say(`${f.name}, ${f.weightLb} lb${f.air ? ', on the wing' : ''}. $${r.paid} and ${r.xp} XP`, 4);
  };
  const again = K.reset; K.reset = () => { again(); for (const k in bag) bag[k] = 0 }; return K;
}
