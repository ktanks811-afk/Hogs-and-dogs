// What the hunt needs to put hogs and coyotes in the herd's place: hunt-deer.js asks these instead of its own lists.
//   createDeer({ ..., wild: WILD })
import { WildPen } from './wild-body.js';
import { WildSociety, wildBrain, weigh, factsOf, wildVoice } from './wild-society.js';

export const WILD = {
  Society: WildSociety, pen: () => new WildPen('./deer/', '.json'), models: map => ['hog-sow', 'hog-boar', 'hog-young', 'coyote', ...(map.id === 'farm' ? ['doe-adult', 'doe-young', 'buck-eight'] : [])],
  roll(spec, random) { const sized = weigh(spec, random); return { ...spec, coat: 'natural', sized, look: { size: sized.size } } },
  dress(body, spec) { const [r, g, b] = spec.sized.tone; for (const lot of [body.near, body.far]) for (const m of lot.children) if (/Coat|Fur/.test(m.material.name)) m.material.color.setRGB(r, g, b); wildBrain(body.brain, spec.wild) },
  finish(a) { if (a.voice) wildVoice(a.voice, a); a.facts = factsOf(a); return a },
};
// credits for the recordings in sounds/wild: they have to show in the game
export const wildCredits = () => [['Coyote howls and barks', 'Raya Suyama, CC BY 4.0', 335156244], ['Coyote howl', 'Mason Holum, CC BY 4.0', 358795680], ['Coyote pack', 'Aaron Stoll, CC0', 221977550], ['Mallard', 'E. A. Hart, CC BY 4.0', 260507226], ['Mallard hens', 'Kristi Zoebelein, CC0', 387192514], ['Wood duck', 'Anne Parker, CC0', 332919927], ['Wood duck hen', 'Leila Dasher, CC BY 4.0', 375392770]].map(([what, by, id]) => ({ text: `${what}: ${by}`, url: `https://www.inaturalist.org/observations/${id}` }))
  .concat([['Hog grunts and squeals', 'mrmunk', 344972], ['Hog alarm', 'Jofae', 352698], ['Duck wings', 'OwennewO', 719107], ['Splashes', 'swordofkings128', 398032], ['Small splash', 'Robo9418', 841834]].map(([what, by, id]) => ({ text: `${what}: ${by}, Freesound, CC0`, url: `https://freesound.org/s/${id}/` })));
