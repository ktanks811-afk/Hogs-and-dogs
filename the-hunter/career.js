// One hunter's life: who they are, what they own and what is in their wallet. The start-of-life menu (newlife.js), the store at camp and the hunt all go through here.
//   const life = createCareer(save, keepIt)       save is the game's saved object, keepIt() writes it to the phone
//   life.on                 is there a wallet yet      life.made: has the player made their hunter (false for a stand-in with provisional: true)
//   life.rifles             every weapon owned, bows and shotguns too
//   life.money  life.owns(id)  life.price(id)  life.canBuy(id)
//   life.buy(id)            true when it was bought: money goes down, the item is owned, and it is saved
//   life.earn(dollars, why) life.reward(facts)    pay for a tagged deer, from its rating; returns the dollars
//   life.has(id)            owned, and not left at camp      life.take(id, on)  bring it or leave it      life.back  the second weapon, '' for none (kept in career.home and career.back)
//   life.onchange(fn)       called after anything changes; returns a function that stops it
//   life.fits(rifleId, fit) the same fit with everything that is not owned taken off
// Ids are the game's own: rifles from RIFLES, attachments by their GEAR value (or slot, for the yes/no ones).
export const STORE = [      // [id, kind, name, price, what it does]
  ['lever3030', 'rifle', '.30-30', 550, 'Lever action. Light and quick, best inside 150 yards'], ['bolt3006', 'rifle', '.30-06', 850, 'Bolt action. The all-rounder'], ['semi308', 'rifle', '.308', 1250, 'Semi-automatic. A fast second shot'], ['mag300', 'rifle', '.300 Win Mag', 1450, 'Bolt action. Hits hardest and flies flattest'],
  ['pump12', 'shotgun', '12 gauge pump', 420, 'Pump shotgun. For close shots in thick woods'], ['double12', 'shotgun', '12 gauge double', 900, 'Side-by-side shotgun. Two quick close shots'],
  ['pistol45', 'pistol', '.45 pistol', 480, 'Light sidearm, for very close shots'], ['pistol10', 'pistol', '10mm pistol', 650, 'Hunting pistol with more reach'], ['recurve', 'bow', 'Recurve bow', 280, 'Silent and simple. Get very close'], ['compound', 'bow', 'Compound bow', 750, 'Silent, fast and steady at full draw'],
  ['optic-dot', 'optic', 'Red dot', 220, 'No magnification, fast up close'], ['optic-long', 'optic', 'Long range scope', 600, 'Brings deer almost twice as close'],
  ['brake', 'muzzle', 'Muzzle brake', 130, 'Half the recoil, but louder'], ['suppressor', 'muzzle', 'Suppressor', 700, 'Quieter: fewer deer hear it'],
  ['bipod', 'rig', 'Bipod', 120, 'Steadier: a fifth less recoil'], ['sling', 'rig', 'Leather sling', 45, 'A strap that swings as you walk'], ['cuff', 'rig', 'Shell holder', 30, 'Five spare rounds on the stock'],
  ['p-dot', 'optic', 'Pistol red dot', 190, 'For the .45. A glowing dot, quick to find'], ['p-comp', 'muzzle', 'Compensator', 110, 'For pistols. The muzzle climbs a third less, but it is louder'], ['p-suppressor', 'muzzle', 'Pistol suppressor', 480, 'For pistols. Much quieter: fewer deer hear it'],
  ['p-light', 'rig', 'Weapon light', 140, 'For pistols. Lights the woods ahead at first light'], ['p-laser', 'rig', 'Green laser', 260, 'For pistols. Shots without aiming land on the dot'], ['p-mag', 'rig', 'Extended magazine', 60, 'For pistols. Five more rounds'],
  ['rubber', 'field', 'Rubber boots', 110, 'Quiet, and hold less scent: deer notice you 12% later'], ['nose', 'field', 'Scent-free wash', 35, 'Deer notice you 8% later'],
  ['cam', 'field', 'Trail cameras', 90, 'Two of them. They photograph deer that walk past, day and night'], ['climber', 'field', 'Climbing stand', 180, 'Carry it to any straight tree and go up 18 feet'], ['blind', 'field', 'Ground blind', 220, 'Pops up anywhere flat. Hides you and holds in half your scent'], ['doescent', 'field', 'Doe scent', 25, 'Bucks downwind come to check it. Best in the rut'], ['turkeyshot', 'field', 'Turkey loads', 45, 'A tight pattern of small shot for the head and neck, out to 55 yards. Either shotgun, turkeys only'],
  ['hencall', 'call', 'Turkey call', 35, 'A cedar box with a push pin. Yelps, clucks and gobbles that bring a gobbler in'], ['grunt', 'call', 'Grunt tube', 40, 'A buck, a doe or a fawn, depending on where you set the slide'], ['can', 'call', 'Bleat can', 30, 'Tip it over and a doe bleats. Best in the rut'], ['wheeze', 'call', 'Snort-wheeze', 45, 'A buck\u2019s last warning. Only big bucks answer it, the rest leave'], ['antlers', 'call', 'Rattling antlers', 90, 'Sounds like two bucks fighting, and carries the farthest']];
const SHARE = { turkey: .75, hog: .7, coyote: .55, duck: .16 };      // what each animal pays next to a deer of the same rating
export const GIFT = ['grunt', 'hencall'];      // every hunter has this, also the ones made before there were calls
export const PAST = [       // how the hunter grew up decides what they start with
  { id: 'woods', name: 'Raised in these woods', what: 'Your grandfather left you his .30-30 and a leather sling.', money: 350, owned: ['lever3030', 'sling'] },
  { id: 'farm', name: 'Farm family', what: 'The farm .30-06 is yours now, and so are the rubber boots.', money: 150, owned: ['bolt3006', 'rubber'] },
  { id: 'range', name: 'Range shooter', what: 'You own a .30-30 with a red dot and have been saving for more.', money: 300, owned: ['lever3030', 'optic-dot'] },
  { id: 'town', name: 'New to hunting', what: 'No rifle yet, but you saved up to buy your first one.', money: 1000, owned: [] }];
const ITEM = Object.fromEntries(STORE.map(([id, kind, name, price, what]) => [id, { id, kind, name, price, what }])), ARMS = ['rifle', 'shotgun', 'pistol', 'bow'], RIFLE = STORE.filter(s => ARMS.includes(s[1])).map(s => s[0]);
export const item = id => ITEM[id];
export function createCareer(save, keepIt) {
  const ears = new Set(), told = () => { keepIt(); for (const f of [...ears]) f() }, c = () => save.career, good = o => o && typeof o === 'object' && typeof o.name === 'string' && Array.isArray(o.owned) && Number.isFinite(o.money);
  if (!good(save.career)) save.career = null; else { save.career.owned = [...new Set(save.career.owned.filter(i => ITEM[i]))]; save.career.money = Math.max(0, Math.round(save.career.money)); if (!(save.career.calls >= 2)) { save.career.calls = 2; save.career.owned = [...new Set([...save.career.owned, ...GIFT])] } }
  const L = {
    get on() { return !!c() }, get made() { return !!c() && !c().provisional }, get money() { return c()?.money ?? 0 }, get owned() { return c()?.owned || [] }, get name() { return c()?.name || '' }, get rifles() { return RIFLE.filter(L.owns) },
    owns: id => !c() || !ITEM[id] || c().owned.includes(id), price: id => ITEM[id]?.price ?? 0, canBuy: id => !!c() && !!ITEM[id] && !c().owned.includes(id) && !L.locked(id) && c().money >= ITEM[id].price, gate: null, locked: id => !L.owns(id) && L.gate?.(id) || 0,      // gate (missions.js): the level the store wants for it
   
    has: id => L.owns(id) && !c()?.home?.includes(id), take(id, on) { if (!c() || !ITEM[id]) return; c().home = (c().home || []).filter(i => i !== id && ITEM[i]); if (!on) c().home.push(id); told() },
    get back() { const b = c()?.back; return b && b !== save.rifle && RIFLE.includes(b) && L.owns(b) ? b : '' }, set back(id) { if (c()) { c().back = id; told() } },
    buy(id) { if (!L.canBuy(id)) return false; c().money -= ITEM[id].price; c().owned.push(id); told(); return true },
    earn(n) { if (!c()) return 0; n = Math.max(0, Math.round(n)); c().money += n; c().earned = (c().earned || 0) + n; told(); return n },
    reward: f => L.earn(Math.round((SHARE[f.animal] || 1) * (40 + f.rating * 3 + (f.tier === 'Record' ? 400 : f.tier === 'Trophy' ? 120 : 0)) * (L.bonus?.() || 1) / 5) * 5),
    fits(rifle, fit) { const f = { ...fit }; if (/^optic/.test(f.optic) && !L.owns(f.optic)) f.optic = 'scope'; if (f.muzzle !== 'bare' && !L.owns(f.muzzle)) f.muzzle = 'bare'; for (const k of ['tip', 'rail']) if (/^p-/.test(f[k] || '') && !L.owns(f[k])) f[k] = k === 'tip' ? 'open' : 'none'; for (const k of ['bipod', 'sling', 'cuff', 'p-dot', 'p-mag']) if (!L.owns(k)) f[k] = false; return f },
    begin({ name, past, money, owned, whole }) { const p = !whole && c()?.provisional ? c() : null, first = p && (PAST.find(q => q.id === p.past) || PAST[0]), bought = p ? p.owned.filter(i => !first.owned.includes(i) && !GIFT.includes(i)) : [], extra = p?.earned || 0;      // whatever a stand-in earned and bought goes to the hunter who takes over (whole: it is already counted in money and owned)
      save.career = { name, past, money: Math.max(0, money + extra - bought.reduce((s, i) => s + L.price(i), 0)), owned: [...new Set([...owned, ...bought, ...GIFT])], calls: 2, since: Date.now(), earned: extra }; told() }, change(o) { Object.assign(c(), o); told() },
    onchange(f) { ears.add(f); return () => ears.delete(f) },
    soft: () => (L.steps?.() || 1) * (L.on && L.has('rubber') ? .88 : 1) * (L.on && L.has('nose') ? .92 : 1) };
  return L;
}
