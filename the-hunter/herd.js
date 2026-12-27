// The herd: what each deer weighs, what his rack measures, and how the game rates the kill.
//   const herd = await loadHerd();  rate(herd.deer[3])  ->  { rating: 75, tier: 'Trophy' }
export async function loadHerd(url = 'herd.json') { const r = await fetch(url); if (!r.ok) throw new Error('herd file ' + r.status); return r.json(); }
const part = x => Math.min(1, Math.max(0, x));
// Bucks: 80% rack (spread, beams, points and thickness, all in the rack score) and 20% weight. Does: weight alone.
export function rate(d) {
  const rating = Math.max(1, Math.round(100 * (d.sex === 'buck' ? .8 * part(d.rackScore / 220) + .2 * part(d.weightLb / 330) : part((d.weightLb - 70) / 156))));
  return { rating, tier: rating >= 85 ? 'Record' : rating >= 60 ? 'Trophy' : rating >= 40 ? 'Good' : 'Common' };
}
// one in how many deer, for a deer in a given coat
export const oneIn = (d, coat) => { const n = 1000 / d.find * coat.oneIn, p = 10 ** Math.max(0, Math.floor(Math.log10(n)) - 1); return Math.round(n / p) * p; };
