// Missions and levels: a story in twelve steps, jobs that change as they are done, and what each level opens. Data first, then the rules, then the screen.
//   const M = createMissions({ $, save, keepIt, life, old })      old: this phone had a hunter before there were missions. Call it right after createCareer
//   M.join({ gun, deer, breaks, me, map, weather, say, rest })     once the hunt is built. It listens to gun.onHit, breaks.onbreak and deer.called by wrapping them
//   M.update(dt, playing)   each frame       M.saw(deer or null)   what is in the sight       M.tagged(facts, deer) -> XP, at the tag       M.chart(canvas)   after the trail map is drawn
//   M.level   M.xp   M.open(spotId)   M.needs(spotId)   M.show()   M.hide()   M.on       M.emit(kind, facts): anything new that happens in the game can count for a mission
// Everything is kept in save.path. A new hunter starts at level 1; the stand-in's progress goes to the hunter who takes over; trophies from before there were levels count.
// To add a job: a row in JOBS. test(event) gives how much it counts (true is 1), or { set: n }. Events: tag { f: facts, c: the shot, where, buck, doe }, look { a, yards, held, calm }, came { a, by }, rail { left }, walk { m }, visit { id, seen }.
// Another animal: tag it with facts that have `animal: 'turkey'`, say; the deer missions leave it alone.
import { item } from './career.js';

const buck = e => e.kind === 'tag' && e.buck, doe = e => e.kind === 'tag' && e.doe, any = e => buck(e) || doe(e), wild = (e, k) => e.kind === 'tag' && e.f.animal === k, near = (e, x, z, r) => Math.hypot(e.c.x - x, e.c.z - z) < r;
export const STORY = [
  { id: 's-field', name: 'Where the deer feed', what: 'Go to the green field in the Alabama woods. The trail map shows the way', pay: 40, xp: 50, test: e => e.kind === 'visit' && e.id === 'field' },
  { id: 's-rail', name: 'Check your aim', what: 'Shoot 4 things off the rail at camp', n: 4, pay: 50, xp: 60, test: e => e.kind === 'rail' },
  { id: 's-look', name: 'Look before you shoot', what: 'Find 3 different deer in your sights', n: 3, pay: 50, xp: 70, once: true, test: e => e.kind === 'look' && e.held > .8 },
  { id: 's-doe', name: 'Meat for the winter', what: 'Tag a doe', pay: 100, xp: 110, test: doe },
  { id: 's-call', name: 'Talk to them', what: 'Get a deer to come to one of your calls', pay: 80, xp: 110, test: e => e.kind === 'came' },
  { id: 's-buck', name: 'First antlers', what: 'Tag a buck of any size', pay: 150, xp: 150, test: buck },
  { id: 's-scout', name: 'Know your woods', what: 'Visit 8 of the places on the trail map', n: 8, pay: 120, xp: 140, test: e => e.kind === 'visit' && { set: e.seen } },
  { id: 's-clean', name: 'A clean shot', what: 'Tag a deer hit in the heart or lungs from 60 yards or more', pay: 180, xp: 180, test: e => any(e) && /heart|lungs/.test(e.where) && e.c.yards >= 60 },
  { id: 's-stand', name: 'Wait them out', what: 'Tag a deer you shot from a stand', pay: 180, xp: 180, test: e => any(e) && !!e.c.stand },
  { id: 's-eight', name: 'A grown buck', what: 'Tag a buck with 8 points or more', pay: 300, xp: 260, test: e => buck(e) && e.f.points >= 8 },
  { id: 's-trophy', name: 'One for the wall', what: 'Tag a buck rated 60 or higher', pay: 400, xp: 350, tip: 1, test: e => buck(e) && e.f.rating >= 60 },
  { id: 's-record', name: 'The one they talk about', what: 'Tag a record deer. Use your record tip to find one', pay: 1500, xp: 900, test: e => any(e) && e.f.tier === 'Record' }];
export const JOBS = [         // level: when it can turn up. own: weapons or gear it takes, any one of them. season, time, sky: said on the card when the hunt is set to something else
  { id: 'freezer', name: 'Fill the freezer', what: 'Bring in 400 lb of deer', n: 400, unit: 'lb', level: 1, pay: 220, xp: 160, test: e => any(e) && e.f.weightLb },
  { id: 'does', name: 'Too many does', what: 'Tag 3 does', n: 3, level: 1, pay: 240, xp: 190, test: doe },
  { id: 'rail', name: 'Clear the rail', what: 'Knock everything off the rail at camp', level: 1, pay: 60, xp: 60, test: e => e.kind === 'rail' && e.left === 0 },
  { id: 'lines', name: 'Walk the property line', what: 'Walk 1,500 yards', n: 1500, unit: 'yards', level: 1, pay: 70, xp: 80, test: e => e.kind === 'walk' && e.m * 1.0936 },
  { id: 'still', name: 'Close and quiet', what: 'Hold a deer in your sights for 3 seconds from 40 yards or less, before it notices you', level: 1, pay: 110, xp: 130, test: e => e.kind === 'look' && e.held > 3 && e.yards <= 40 && e.calm },
  { id: 'light', name: 'First light', what: 'Tag a deer at first light or sunrise', time: ['dawn', 'sunrise'], level: 1, pay: 150, xp: 130, test: e => any(e) && /dawn|sunrise/.test(e.c.time) },
  { id: 'one', name: 'One shot each', what: 'Tag 3 deer that took a single hit', n: 3, level: 2, pay: 300, xp: 230, test: e => any(e) && e.c.hits === 1 },
  { id: 'heart', name: 'Straight to the heart', what: 'Tag a deer hit in the heart', level: 2, pay: 200, xp: 170, test: e => any(e) && e.where === 'heart' },
  { id: 'recurve', name: 'The old way', what: 'Tag a deer with the recurve bow', own: ['recurve'], level: 2, pay: 320, xp: 260, test: e => any(e) && e.c.gun === 'recurve' },
  { id: 'slug', name: 'Brush gun', what: 'Tag a buck with a shotgun', own: ['pump12', 'double12'], level: 2, pay: 240, xp: 190, test: e => buck(e) && e.c.type === 'shotgun' },
  { id: 'rain', name: 'Wet boots', what: 'Tag a deer in the rain', sky: ['rain', 'storm'], level: 2, pay: 200, xp: 160, test: e => any(e) && e.c.rain },
  { id: 'stand2', name: 'Two from above', what: 'Tag 2 deer you shot from a stand', n: 2, level: 2, pay: 260, xp: 200, test: e => any(e) && !!e.c.stand },
  { id: 'bowplot', name: 'Bow plot supper', what: 'Tag a deer you shot at the bow plot', level: 2, pay: 200, xp: 170, test: e => any(e) && near(e, -52, 76, 45) },
  { id: 'rattle', name: 'Pick a fight', what: 'Bring in a buck with the rattling antlers', own: ['antlers'], season: ['prerut', 'rut'], level: 2, pay: 160, xp: 180, test: e => e.kind === 'came' && e.by === 'antlers' && e.a.buck },
  { id: 'close', name: 'Close enough to touch', what: 'Tag a deer shot from 20 yards or less', level: 3, pay: 280, xp: 220, test: e => any(e) && e.c.yards <= 20 },
  { id: 'called', name: 'He came looking', what: 'Tag a buck that came to your call', level: 3, pay: 340, xp: 280, test: e => buck(e) && e.c.came },
  { id: 'bow8', name: 'Eight with a bow', what: 'Tag a buck with 8 points or more, using a bow', own: ['recurve', 'compound'], level: 3, pay: 550, xp: 420, test: e => buck(e) && e.f.points >= 8 && e.c.type === 'bow' },
  { id: 'hogs', name: 'Hog trouble', what: 'Tag 3 wild hogs in the swamp or on the farm', n: 3, level: 1, pay: 260, xp: 210, test: e => wild(e, 'hog') },
  { id: 'ducks', name: 'Duck supper', what: 'Bring in 4 ducks. A shotgun works best', n: 4, own: ['pump12', 'double12'], level: 1, pay: 160, xp: 150, test: e => wild(e, 'duck') },
  { id: 'gobbler', name: 'Thunder chicken', what: 'Tag a gobbler. Aim at the head and neck', level: 1, pay: 260, xp: 210, test: e => wild(e, 'turkey') },
  { id: 'yelp', name: 'Talk turkey', what: 'Bring a gobbler within 35 yards with the turkey call', own: ['hencall'], level: 1, pay: 140, xp: 150, test: e => e.kind === 'gobbler' && e.yards <= 35 },
  { id: 'beard', name: 'Paintbrush', what: 'Tag a gobbler with a beard of 10 inches or more', level: 3, pay: 380, xp: 290, test: e => wild(e, 'turkey') && e.f.beardIn >= 10 },
  { id: 'spurs', name: 'Limb hanger', what: 'Tag a gobbler with spurs of 1.25 inches or more', level: 4, pay: 480, xp: 360, test: e => wild(e, 'turkey') && e.f.spurIn >= 1.25 },
  { id: 'bowbird', name: 'Close work', what: 'Tag a gobbler with a bow', own: ['recurve', 'compound'], level: 4, pay: 560, xp: 420, test: e => wild(e, 'turkey') && e.c.type === 'bow' },
  { id: 'coyote', name: 'Song dog', what: 'Tag a coyote in the swamp or on the farm', level: 2, pay: 240, xp: 200, test: e => wild(e, 'coyote') },
  { id: 'tusks', name: 'Long teeth', what: 'Tag a boar with tusks of 3 inches or more', level: 3, pay: 420, xp: 320, test: e => wild(e, 'hog') && e.f.tuskIn >= 3 },
  { id: 'dogtrail', name: 'Nose to the ground', what: 'Have your dog trail 2 animals you hit. Get a dog at the doghouse in camp', n: 2, level: 1, pay: 160, xp: 150, test: e => e.kind === 'dog' && e.what === 'trailed' },
  { id: 'dogduck', name: 'Wet dog', what: 'Have your dog fetch 4 ducks in the swamp or on the farm', n: 4, level: 1, pay: 160, xp: 150, test: e => e.kind === 'dog' && e.what === 'fetched' },
  { id: 'dogbay', name: 'Stand your ground', what: 'Have your dog hold 2 hogs at bay in the swamp or on the farm', n: 2, level: 2, pay: 220, xp: 190, test: e => e.kind === 'dog' && e.what === 'bayed' },
  { id: 'far', name: 'Across the field', what: 'Tag a deer shot from 120 yards or more', level: 3, pay: 320, xp: 260, test: e => any(e) && e.c.yards >= 120 },
  { id: 'iron', name: 'No glass', what: 'Tag a buck with the .30-30 and its iron sights', own: ['lever3030'], level: 3, pay: 340, xp: 280, test: e => buck(e) && e.c.gun === 'lever3030' && e.c.optic === 'irons' },
  { id: 'pistol', name: 'Sidearm only', what: 'Tag a deer with a pistol', own: ['pistol45', 'pistol10'], level: 4, pay: 420, xp: 330, test: e => any(e) && e.c.type === 'pistol' },
  { id: 'thick', name: 'Into the thicket', what: 'Tag a buck you shot by the bedding thicket', level: 4, pay: 420, xp: 330, test: e => buck(e) && near(e, -140, -90, 70) },
  { id: 'rut', name: 'Fool in love', what: 'Tag a buck with 8 points or more during the rut', season: ['rut'], level: 4, pay: 400, xp: 320, test: e => buck(e) && e.f.points >= 8 && e.c.season === 'rut' },
  { id: 'wide', name: 'Wide as a doorway', what: 'Tag a buck with an inside spread of 20 inches or more', level: 4, pay: 600, xp: 450, test: e => buck(e) && e.f.insideSpreadIn >= 20 },
  { id: 'heavy', name: 'Bring the big scale', what: 'Tag a deer that weighs 240 lb or more', level: 5, pay: 600, xp: 450, test: e => any(e) && e.f.weightLb >= 240 },
  { id: 'ten', name: 'Ten points', what: 'Tag 2 bucks with 10 points or more', n: 2, level: 5, pay: 800, xp: 600, test: e => buck(e) && e.f.points >= 10 },
  { id: 'move', name: 'On the move', what: 'Tag a deer that was trotting or running when you hit it', level: 5, pay: 450, xp: 360, test: e => any(e) && e.c.speed > 1.8 },
  { id: 'olddoe', name: 'The lead doe', what: 'Tag a doe that weighs 165 lb or more', level: 5, pay: 380, xp: 300, test: e => doe(e) && e.f.weightLb >= 165 },
  { id: 'odd', name: 'A strange coat', what: 'Tag a piebald, white or albino deer', level: 6, pay: 1000, xp: 700, tip: 1, test: e => any(e) && e.f.coat !== 'natural' },
  { id: 'score', name: 'Tape measure', what: 'Tag a buck with a rack score of 140 or more', level: 6, pay: 750, xp: 550, test: e => buck(e) && e.f.rackScore >= 140 },
  { id: 'bow10', name: 'Bowhunter', what: 'Tag 3 deer with a bow', n: 3, own: ['recurve', 'compound'], level: 6, pay: 900, xp: 650, test: e => any(e) && e.c.type === 'bow' },
  { id: 'rec', name: 'Into the book', what: 'Tag a record deer', level: 7, pay: 1500, xp: 900, test: e => any(e) && e.f.tier === 'Record' }];
export const NAMES = ['Newcomer', 'Camp hand', 'Tracker', 'Stand hunter', 'Woodsman', 'Still hunter', 'Rack hunter', 'Guide', 'Pathfinder', 'Old hand', 'Ridge runner', 'Buck master', 'Master guide', 'Keeper of the woods', 'Legend'];
export const GATES = { antlers: 2, double12: 3, wheeze: 3, 'p-laser': 3, semi308: 4, pistol10: 4, compound: 5, 'optic-long': 5, 'p-suppressor': 5, suppressor: 6, mag300: 7 };      // the level at which the store sells it. Anything already owned stays
export const AREAS = { house: 2, bow: 2, crossing: 2, ford: 2, ladder: 3, bottom: 3, pines: 3, saddle: 4, bedding: 5 };      // the level at which the map takes you there. Walking there once opens it too
const PERKS = { 4: 'Record deer seen that morning are marked on your map', 6: 'Quiet steps: deer notice you 5% later', 8: 'A record tip', 9: 'Tagged deer pay 10% more', 10: 'A record tip', 11: 'Quieter steps: deer notice you 10% later', 12: 'A record tip', 13: 'Tagged deer pay 20% more', 14: 'A record tip', 15: '3 record tips' }, TIPS = { 8: 1, 10: 1, 12: 1, 14: 1, 15: 3 }, TOP = NAMES.length, BOARD = 4;
export const xpFor = level => { let n = 0; for (let k = 1; k < level; k++) n += 20 + 80 * k + 8 * k * k; return n };      // 108, 320, 652, 1,120 ... 16,800 for the last
export const levelOf = xp => { let l = 1; while (l < TOP && xp >= xpFor(l + 1)) l++; return l };
export const tagXP = f => f.name === 'Fawn' ? 5 : Math.round((20 + (+f.rating || 0) + (f.tier === 'Record' ? 200 : f.tier === 'Trophy' ? 50 : 0)) * ({ turkey: .8, hog: .7, coyote: .7, duck: .2 }[f.animal] || 1));
const ALL = Object.fromEntries([...STORY, ...JOBS].map(j => [j.id, j])), SEASON = { fall: 'fall', prerut: 'before the rut', rut: 'the rut' }, money = n => '$' + n.toLocaleString('en-US'), num = n => Math.floor(n).toLocaleString('en-US');

const LOOKS = `
#jobbtn{min-height:44px}#jobs{display:grid;grid-template-columns:minmax(190px,27%) minmax(0,1fr);gap:20px;padding:0;overflow:hidden;outline:none}
#jleft{display:flex;flex-direction:column;gap:7px;padding:max(14px,var(--st)) 0 max(14px,var(--sb)) max(18px,var(--sl));overflow:auto;touch-action:pan-x pan-y}#jleft h2{font-size:26px}#jleft p{margin:0;color:var(--dim);font-size:15px;line-height:1.25}#jleft p b{color:var(--cream)}#jleft .big{font-size:58px;font-weight:700;line-height:.9}#jleft .big small{font-size:20px;font-weight:600;margin-left:8px}#jleft [data-back]{margin-top:auto}
.bar{display:block;height:8px;border-radius:4px;background:#1a0f09;overflow:hidden}.bar i{display:block;height:100%;background:var(--orange)}
#jright{overflow:auto;touch-action:pan-x pan-y;overscroll-behavior:contain;padding:max(14px,var(--st)) max(16px,var(--sr)) max(16px,var(--sb)) 4px;display:grid;gap:8px;align-content:start}#jright h2{font-size:17px;font-weight:600;color:var(--dim);margin:4px 0 0}#jright h2:first-child{margin:0}
.jgrid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.jcard{background:var(--deep);border-radius:8px;padding:10px 12px;display:flex;flex-direction:column;gap:4px;font-size:15px;line-height:1.25}.jcard b{font-size:18px;line-height:1.1}.jcard .pays{color:#ffb27a;font-weight:600}.jcard .set{color:var(--dim)}.jcard .row{margin-top:auto;padding-top:5px}#jobs .jcard button{background:var(--wood);flex:0 1 auto}.jcard[data-on]{box-shadow:inset 0 0 0 3px var(--orange)}
.jcard .bar{margin:3px 0}#jlevels{list-style:none;margin:0;padding:0;display:grid;gap:4px;font-size:15px;line-height:1.25}#jlevels li{display:grid;grid-template-columns:30px 150px 1fr;gap:8px;padding:7px 12px;border-radius:8px;background:var(--deep)}#jlevels li[data-now]{box-shadow:inset 0 0 0 3px var(--orange)}#jlevels li[data-far]{background:none;color:var(--dim)}#jlevels b{font-weight:700}
#jchip{position:absolute;left:max(14px,var(--sl));top:calc(max(10px,var(--st)) + 48px);max-width:min(25cqw,280px);text-align:left;padding:5px 12px;font-size:15px;line-height:1.15;transition:opacity .15s}#jchip span,#jchip small{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}#jchip small{white-space:normal;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;font-size:13px;font-weight:500;color:var(--dim)}#hud[data-aim] #jchip{opacity:0;pointer-events:none}#hud:has(#calls:not([hidden])) #jchip{display:none}
#won{position:absolute;left:50%;top:calc(max(12px,var(--st)) + 50px);transform:translateX(-50%);max-width:46%;background:var(--cream);color:var(--deep);border-radius:8px;padding:9px 18px;text-align:center;line-height:1.2;pointer-events:none}#won b{display:block;font-size:20px}#won span{display:block;font-size:15px;font-weight:600}#hint{max-width:46%}#hud:has(#won:not([hidden])) #hint{visibility:hidden}
#list button[data-shut]{opacity:.62}#list button small{display:block;font-size:12px;font-weight:500;position:absolute;right:7px;bottom:2px}#list button[data-shut]{position:relative}`;

export function createMissions({ $, save, keepIt, life, old = false, random = Math.random }) {
  const fresh = born => ({ born, xp: 0, step: 0, got: {}, done: {}, board: [], pin: 'story', seen: {}, tips: 0, sure: null, used: 0, all: false }), whole = n => Number.isFinite(n) && n > 0 ? Math.floor(n) : 0, bornOf = () => life.made ? save.career.since || 1 : 0;
  const ears = [], toasts = [], M = { on: false, get level() { return levelOf(P().xp) }, get xp() { return P().xp }, get sure() { return P().sure }, onlevel: f => ears.push(f) };
  const P = () => save.path, own = j => !j.own || j.own.some(i => life.owns(i)), el = (tag, text, cls) => { const e = document.createElement(tag); if (text !== undefined) e.textContent = text; if (cls) e.className = cls; return e };

  // ---------- the saved path, made safe, and whose it is ----------
  { const p = save.path, f = fresh(bornOf());
    if (p && typeof p === 'object') { const nums = o => Object.fromEntries(Object.entries(o && typeof o === 'object' ? o : {}).filter(([k, v]) => ALL[k] && Number.isFinite(v) && v > 0)); save.path = { ...f, born: whole(p.born), xp: whole(p.xp), step: Math.min(STORY.length, whole(p.step)), got: nums(p.got), done: nums(p.done), board: Array.isArray(p.board) ? [...new Set(p.board)].filter(id => JOBS.some(j => j.id === id)).slice(0, BOARD) : [], pin: ALL[p.pin] ? p.pin : 'story', seen: p.seen && typeof p.seen === 'object' ? p.seen : {}, tips: whole(p.tips), sure: ['buck-record', 'buck-legend', 'doe-record'].includes(p.sure) ? p.sure : null, used: whole(p.used), all: !!p.all } }
    else { save.path = f; if (old) { f.all = true; f.xp = save.kills.reduce((s, k) => s + (Number.isFinite(k?.rating) ? tagXP(k) : 0), 0); for (let l = 2; l <= levelOf(f.xp); l++) f.tips += TIPS[l] || 0 } } }      // someone who hunted here before: their trophies count, and every place stays open
  M.deal = P().sure ? 'tip' + P().used : '';      // changes when a tip is used, so the next start deals the deer again
  function whose() { const b = bornOf(); if (P().born === b) return; if (!P().born) P().born = b; else { save.path = fresh(b); M.deal = ''; toasts.length = 0; used.clear() } fill(); keepIt() }
  const fits = j => j.level <= M.level && !P().board.includes(j.id);
  function fill(not) { const p = P(); while (p.board.length < BOARD) { let L = JOBS.filter(j => fits(j) && j.id !== not); if (p.board.some(id => !own(ALL[id]))) { const k = L.filter(own); if (k.length) L = k } if (!L.length) break; const least = Math.min(...L.map(j => p.done[j.id] || 0)); L = L.filter(j => (p.done[j.id] || 0) === least); p.board.push(L[Math.floor(random() * L.length)].id) } }      // at most one job on the board that needs something not owned yet
  const used = new Map(), story = () => STORY[P().step] || null, active = () => [story(), ...P().board.map(id => ALL[id])].filter(Boolean), pinned = () => active().find(j => j.id === P().pin) || story() || active()[0];
  const pays = j => { const k = P().done[j.id] ? .6 : 1; return { pay: Math.round(j.pay * k / 5) * 5, xp: Math.round(j.xp * k / 5) * 5 } }, have = j => Math.min(j.n || 1, P().got[j.id] || 0), count = j => j.n ? `${num(have(j))} of ${num(j.n)}${j.unit ? ' ' + j.unit : ''}` : '';

  // ---------- what a level brings ----------
  const opens = l => [...Object.keys(GATES).filter(i => GATES[i] === l && item(i)).map(i => item(i).name)], placesAt = l => (spots || []).filter(s => AREAS[s.id] === l).map(s => s.name); let spots = null;
  const brings = l => { const a = opens(l), b = placesAt(l), out = []; if (a.length) out.push('In the store: ' + a.join(', ')); if (b.length) out.push('On the map: ' + b.join(', ')); if (PERKS[l]) out.push(PERKS[l]); return out.join('. ') };
  function gain(n) { const was = M.level; P().xp += Math.max(0, Math.round(n)); for (let l = was + 1; l <= M.level; l++) { P().tips += TIPS[l] || 0; toasts.push([`Level ${l}: ${NAMES[l - 1]}`, brings(l), 6]) } if (M.level > was) { fill(); for (const f of ears) f(M.level) } }
  life.gate = id => { const g = GATES[id] || 0; return g > M.level ? g : 0 }; life.first = id => (GATES[id] || 0) > 1 ? GATES[id] : 0;      // first: for a brand-new hunter, who starts at level 1
  life.bonus = () => M.level >= 13 ? 1.2 : M.level >= 9 ? 1.1 : 1; life.steps = () => M.level >= 11 ? .90 : M.level >= 6 ? .95 : 1;
  life.onchange(() => { whose(); chip(); if (M.on) paint() }); whose(); fill();

  // ---------- counting ----------
  M.emit = (kind, facts = {}) => {
    const e = { ...facts, kind }, won = []; let moved = false;
    for (const j of active()) { let r; try { r = j.test(e) } catch { r = 0 } if (!r) continue; if (j.once && e.a) { const s = used.get(j.id) || new WeakSet(); used.set(j.id, s); if (s.has(e.a)) continue; s.add(e.a) } const n = j.n || 1, had = have(j), now = r.set !== undefined ? Math.max(had, r.set) : had + (r === true ? 1 : +r || 0); if (now === had) continue; P().got[j.id] = Math.min(n, now); moved = true; if (now >= n) won.push(j) }
    for (const j of won) finish(j); if (won.length || moved && kind !== 'walk') keepIt(); if (moved && !won.length) chip(); return won;
  };
  function finish(j) {
    const p = P(), w = pays(j), step = STORY[p.step] === j; delete p.got[j.id]; used.delete(j.id); p.done[j.id] = (p.done[j.id] || 0) + 1; if (step) p.step++; else p.board = p.board.filter(id => id !== j.id); if (p.pin === j.id) p.pin = 'story'; if (j.tip) p.tips += j.tip;
    toasts.push([`${step ? 'Mission' : 'Job'} done: ${j.name}`, `${money(w.pay)} and ${w.xp} XP${j.tip ? ', and a record tip' : ''}`, 4.5]); gain(w.xp); if (!step) fill(j.id); if (step && story()) { const n = story(); toasts.push([`Next: ${n.name}`, n.what, 4.5]) } life.earn(w.pay);
    if (step) M.emit('visit', { id: '', seen: Object.keys(p.seen).length });      // places already found count for the step that asks for them
    chip();
  }

  // ---------- the hunt ----------
  let H = null, tick = 0, sight = null, held = 0, walked = 0, showing = 0; const known = new WeakSet(), yards = m => m * 1.0936;
  M.join = h => {
    H = h; spots = h.map.spots; const { gun, deer, breaks, me } = h, hit = gun.onHit, broke = breaks.onbreak, called = deer.called;
    gun.onHit = q => {
      const a = q.deer; if (q.what !== 'deer' || a.down) return hit(q); const shot = { gun: gun.kind.id, type: gun.kind.type || 'rifle', optic: gun.fit?.optic, stand: me.stand?.id || '', x: me.x, z: me.z, season: save.season, time: save.time, rain: h.weather.rain > .15, speed: a.m.speed || 0, came: !!a.cameTo }, first = !a.tale, r = hit(q); shot.yards = q.yards ?? yards(q.t); const hits = (a.tale?.hits || 0) + 1; if (first || q.run) a.tale = shot; a.tale.hits = hits; return r;      // the shot that counts is the last one that could kill
    };
    breaks.onbreak = n => { broke?.(n); M.emit('rail', { left: n }) };
    deer.called = (what, answer) => called(what, (a, act) => { answer?.(a, act); if (act === 'come') { a.cameTo = what.id; M.emit('came', { a, by: /^(spar|fight)$/.test(what.id) ? 'antlers' : what.id }) } });
    chip();
  };
  M.tagged = (f, a) => { const c = a?.tale || { hits: 1, yards: a?.shot, x: 0, z: 0 }, n = f.animal && f.animal !== 'deer' ? 'other' : 'deer', x = tagXP(f); gain(x); if (P().sure && f.tier === 'Record' && n === 'deer') P().sure = null; M.emit('tag', { f, c, a, where: a?.struck?.where, buck: n === 'deer' && f.sex === 'buck', doe: n === 'deer' && f.sex === 'doe' && f.name !== 'Fawn' }); keepIt(); return x };
  M.saw = a => { if (a !== sight) { sight = a; held = 0 } };
  const calmAt = a => !(a.fleeing > 0) && !((a.wary || 0) > .42) && !a.struck, record = a => !a.fawn && a.facts?.tier === 'Record', told = () => M.level >= 4 || !!P().sure;
  M.update = (dt, playing) => {
    const open = playing && $('card').hidden && !('guide' in $('hud').dataset) && !('aim' in $('hud').dataset) && !('film' in $('hud').dataset), w = $('won');
    if (showing > 0) { showing -= dt; if (showing <= 0 || !open) { w.hidden = true; if (!open && showing > 1.5) toasts.unshift(w.line); showing = 0 } } else if (open && toasts.length) { const t = toasts.shift(); w.line = t; w.replaceChildren(el('b', t[0]), ...(t[1] ? [el('span', t[1])] : [])); w.hidden = false; showing = t[2] || 4.5 }
    if (!playing || !H) return; const me = H.me; if (sight) { const was = held; held += dt; for (const t of [.8, 3]) if (was <= t && held > t) M.emit('look', { a: sight, yards: yards(sight.dist), held, calm: calmAt(sight) }) } if (!me.stand && me.v > .3) walked += me.v * dt;
    if ((tick -= dt) > 0) return; tick = .5; if (walked > 3) { M.emit('walk', { m: walked }); walked = 0 }
    for (const s of spots) if (!P().seen[s.id] && (me.stand ? me.stand.id === s.id : Math.hypot(s.x - me.x, s.z - me.z) < (s.kind === 'stand' ? 7 : 20))) { const shut = !M.open(s.id); P().seen[s.id] = 1; keepIt(); if (shut) toasts.push([s.name, 'Open on your map from now on', 3.5]); M.emit('visit', { id: s.id, seen: Object.keys(P().seen).length }) }
    if (told()) for (const a of H.deer.herd.deer) if (record(a) && !known.has(a)) { known.add(a); rumor(a); toasts.push([`A record ${a.noun ? a.noun.toLowerCase() : a.buck ? 'buck' : 'doe'} is out here`, 'Look for the ring on your trail map', 5]) }
  };
  const rumor = a => a.rumor ||= { x: a.x + (random() - .5) * 60, z: a.z + (random() - .5) * 60 };      // where it was seen that morning, not where it is now
  // ---------- the trail map: places not open yet, and where a record deer was seen ----------
  M.list = () => active().slice(0, 3).map(j => ({ name: j.name, what: j.what, pay: pays(j).pay }));      // for the opening screen
  M.needs = id => AREAS[id] || 1; M.open = id => P().all || !AREAS[id] || !!P().seen[id] || M.level >= AREAS[id]; M.why = s => `${s.name}: walk there once, or reach level ${M.needs(s.id)}`;
  M.chart = canvas => {
    if (!H) return; const k = canvas.width / 500, c = canvas.getContext('2d'), at = v => (v + 250) * k; [...$('list').children].forEach((b, i) => { const s = spots[i]; if (!s) return; const shut = !M.open(s.id); b.toggleAttribute('data-shut', shut); b.querySelector('small')?.remove(); if (shut) b.append(el('small', `Level ${M.needs(s.id)}`)) });
    if (told()) for (const a of H.deer.herd.deer) if (record(a)) { const r = rumor(a), x = at(r.x), y = at(r.z); c.save(); c.beginPath(); c.arc(x, y, 58 * k, 0, 7); c.fillStyle = 'rgba(255,122,26,.16)'; c.fill(); c.setLineDash([16, 12]); c.lineWidth = 6; c.strokeStyle = '#b83f00'; c.stroke(); c.setLineDash([]); c.font = '700 28px "Zilla Slab",serif'; c.textAlign = 'center'; c.lineWidth = 7; c.strokeStyle = '#f3dfae'; c.fillStyle = '#7a2a00'; const t = `Record ${a.noun ? a.noun.toLowerCase() : a.buck ? 'buck' : 'doe'} seen here`, w = c.measureText(t).width / 2 + 10, tx = Math.min(canvas.width - w, Math.max(w, x)), ty = Math.min(canvas.height - 24, Math.max(30, y + 58 * k * .55)); c.strokeText(t, tx, ty); c.fillText(t, tx, ty); c.restore() }
  };

  // ---------- on the screen ----------
  document.head.append(el('style', LOOKS)); const box = el('section', undefined, 'sheet'), btn = (t, f) => { const b = el('button', t); b.onclick = f; return b }, chipB = btn('', () => M.show()), won = el('div'), first = btn('Missions', () => M.show());
  box.id = 'jobs'; box.hidden = true; box.tabIndex = -1; box.setAttribute('aria-label', 'Missions'); const L = el('div'), R = el('div'); L.id = 'jleft'; R.id = 'jright'; box.append(L, R); $('game').append(box); chipB.id = 'jchip'; chipB.setAttribute('aria-label', 'Missions'); won.id = 'won'; won.hidden = true; won.setAttribute('role', 'status'); $('hud').append(chipB, won); first.id = 'jobbtn'; $('best')?.before(first);
  const bar = (a, b) => { const e = el('span', undefined, 'bar'), i = el('i'); i.style.width = Math.max(0, Math.min(100, a / b * 100)) + '%'; e.append(i); return e };
  function chip() { const j = pinned(); chipB.hidden = !j; if (j) chipB.replaceChildren(el('span', j.name), el('small', count(j) || j.what)) }
  const wants = j => [j.own && !own(j) && `You need ${j.own.map(i => `the ${item(i).name.replace(/^[A-Z]/, c => c.toLowerCase())}`).join(' or ')}`, j.season && !j.season.includes(save.season) && `Set the season to ${j.season.map(s => SEASON[s]).join(' or ')}`, j.time && !j.time.includes(save.time) && 'Set the time to first light or sunrise', j.sky && !j.sky.includes(save.weather) && 'Set the weather to rain or thunderstorm'].filter(Boolean).join('. ');
  function cardOf(j, step) {
    const d = el('div', undefined, 'jcard'), w = pays(j), row = el('div', undefined, 'row'), on = pinned() === j, need = wants(j); d.toggleAttribute('data-on', on); d.append(el('b', j.name), el('span', j.what + '.')); if (j.n) d.append(bar(have(j), j.n), el('span', count(j))); if (need) d.append(el('span', need + '.', 'set')); d.append(el('span', `Pays ${money(w.pay)} and ${w.xp} XP${j.tip ? ', and a record tip' : ''}`, 'pays'));
    const f = btn(on ? 'Shown in the hunt' : 'Show in the hunt', () => { P().pin = step ? 'story' : j.id; keepIt(); chip(); paint(); [...R.querySelectorAll('.jcard button')].find(b => b.dataset.k === 'f' + j.id)?.focus({ preventScroll: true }) }); f.dataset.k = 'f' + j.id; f.setAttribute('aria-pressed', on); if (step) f.dataset.first = ''; row.append(f);
    if (!step) { const s = btn('Swap', () => { const p = P(), i = p.board.indexOf(j.id), rest = p.board.filter(id => id !== j.id); p.board = rest; fill(j.id); if (p.board.length < BOARD) { p.board = [...rest.slice(0, i), j.id, ...rest.slice(i)]; return } p.board.splice(i, 0, p.board.pop()); if (p.pin === j.id) p.pin = 'story'; keepIt(); chip(); paint(); R.querySelectorAll('[data-swap]')[i]?.focus({ preventScroll: true }) }); s.dataset.swap = ''; s.setAttribute('aria-label', `Swap ${j.name} for another job`); s.disabled = !JOBS.some(fits); row.append(s) } d.append(row); return d;
  }
  function paint() {
    const p = P(), l = M.level, a = xpFor(l), b = xpFor(l + 1), top = l >= TOP, y = R.scrollTop, big = el('div', String(l), 'big'); big.append(el('small', NAMES[l - 1])); const back = btn(H?.playing() ? 'Back to the hunt' : 'Back', () => M.hide()); back.dataset.back = ''; const next = el('p'); if (!top) next.append(el('b', `Level ${l + 1}. `), brings(l + 1) + '.');
    L.replaceChildren(el('h2', 'Missions'), big, bar(top ? 1 : p.xp - a, top ? 1 : b - a), el('p', top ? `${num(p.xp)} XP. The top level.` : `${num(b - p.xp)} XP to level ${l + 1}`), next);
    if (p.sure) L.append(el('p', `Your tip: a record ${p.sure === 'doe-record' ? 'doe' : 'buck'} is in these woods, and stays until you tag ${p.sure === 'doe-record' ? 'her' : 'him'}.${H?.playing() && M.deal !== H.dealt?.() ? ' Go to Menu, then Back to the hunt, to begin.' : ''}`)); else if (p.tips) { L.append(btn(`Use a record tip (${p.tips})`, M.tip), el('p', 'Brings a record deer to these woods and marks where it was seen.')) } L.append(back);
    const s = story(), g = el('div', undefined, 'jgrid'), ul = el('ul'); g.append(...p.board.map(id => cardOf(ALL[id]))); ul.id = 'jlevels'; for (let i = 1; i <= TOP; i++) { const li = el('li'); li.append(el('b', String(i)), el('b', NAMES[i - 1]), el('span', i === 1 ? 'Where every hunter starts' : brings(i))); if (i === l) li.dataset.now = ''; if (i > l) li.dataset.far = ''; ul.append(li) }
    R.replaceChildren(el('h2', s ? `Your story, ${p.step + 1} of ${STORY.length}` : 'Your story'), s ? cardOf(s, true) : el('p', 'Finished. The jobs keep coming.'), el('h2', 'Jobs'), g, el('h2', 'Levels'), ul); R.scrollTop = y;
  }
  M.tip = () => { const p = P(); if (p.sure || !p.tips) return; p.tips--; p.used++; const u = random(); p.sure = u < .65 ? 'buck-record' : u < .85 ? 'buck-legend' : 'doe-record'; M.deal = 'tip' + p.used; keepIt(); paint(); L.querySelector('[data-back]').focus({ preventScroll: true }) };
  M.show = () => { if (M.on) return; M.on = true; H?.rest(); paint(); box.hidden = false; R.scrollTop = 0; R.querySelector('[data-first]')?.focus({ preventScroll: true }) };
  M.hide = () => { if (!M.on) return; M.on = false; box.hidden = true; if (H?.playing()) $('view').focus({ preventScroll: true }); else first.isConnected && first.focus({ preventScroll: true }) };
  addEventListener('keydown', e => { if (M.on) { if (e.code === 'Escape' || e.code === 'KeyJ') M.hide(); e.stopPropagation(); return } if (e.code === 'KeyJ' && !e.repeat && H?.playing() && $('card').hidden && $('sheet').hidden && $('store').hidden && !document.getElementById('mygear')?.offsetWidth && e.target.tagName !== 'INPUT') { e.stopPropagation(); M.show() } }, true);
  chip(); M.toasts = toasts; return M;
}
