// The places to hunt. `makeMap(id)` gives the chosen one as plain data; everything that draws or walks it asks the same questions of each.
import { WoodsMap } from './woods-map.js';
import { Swamp } from './place-swamp.js';
import { Farm } from './place-farm.js';

export const PLACES = [
  { id: 'woods', name: 'Alabama woods', holds: 'Whitetail deer, wild turkeys', text: 'Hardwood hills, a creek and two food plots.' },
  { id: 'swamp', name: 'Cypress swamp', holds: 'Wild hogs, turkeys, wood ducks, mallards, coyotes', text: 'Black water, cypress knees and palmetto. Slow, wet walking.' },
  { id: 'farm', name: 'Farm fields', holds: 'Wild hogs, turkeys, coyotes, mallards, a few deer', text: 'Cut corn, winter wheat, a pond and long shots.' },
];
export const placeOf = id => PLACES.find(p => p.id === id) || PLACES[0];
export const makeMap = id => id === 'swamp' ? new Swamp() : id === 'farm' ? new Farm() : new WoodsMap();
