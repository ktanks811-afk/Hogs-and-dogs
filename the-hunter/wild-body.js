// Hogs and coyotes on the deer's skeleton. Loads them the way DeerPen loads deer, from ./wild/, and adds the loose hair along the back, neck and tail.
//   const pen = new WildPen('./deer/', '.json'); await pen.load(['hog-sow', 'coyote', 'doe-adult'])     deer ids still work
import * as THREE from 'three';
import { DeerPen } from './deer-body.js';

export class WildPen extends DeerPen {
  async load(ids, onProgress = () => {}) {
    if (!this.wild) { this.wild = Object.fromEntries((await (await fetch('./wild/wild.json')).json()).animals.map(a => [a.id, a])); this.hair = await new THREE.TextureLoader().loadAsync('./wild/fur.png'); this.hair.colorSpace = THREE.SRGBColorSpace; this.hair.flipY = false }
    const mine = ids.filter(i => this.wild[i]), deer = ids.filter(i => !this.wild[i]); let n = 0; const step = () => onProgress(++n / ids.length);
    await super.load(deer, step); Object.assign(this.info, this.wild);
    await Promise.all(mine.filter(i => !this.models[i]).map(async id => { this.models[id] = this.read(await this.open('./wild/' + id + '.json'), id); step() }));
  }
  make(id, o = {}) {
    const b = super.make(id, o), w = this.wild[id]; if (!w) return b;
    for (const g of [b.near, b.far]) for (const m of g.children) { const q = m.material; if (q.name !== 'Fur' || q.map) continue; q.map = this.hair; q.alphaTest = .42; q.vertexColors = true; q.side = THREE.DoubleSide; const was = q.onBeforeCompile; q.onBeforeCompile = (s, r) => { was(s, r); s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0')) }; q.customProgramCacheKey = () => 'wild-hair' }      // hair is lit like the skin under it, whichever side of the tuft shows
    Object.assign(b.motionOptions, w.motion, { lie: w.lie || b.motionOptions.lie }); return b;
  }
}
let spare = null;      // the woods load only deer: the trophy room still has to show a boar that was tagged somewhere else
export const penFor = (pen, id) => pen instanceof WildPen || !/^(hog|coyote)/.test(id) ? pen : spare ||= new WildPen('./deer/', '.json');
