// Fine surface detail for the weapons, too small for their own pictures to hold: the brushed grain and oil smears of steel, the pores of
// oiled wood and the pebble of polymer. One small repeating picture, read twice for each spot; it fades by itself with distance.
//   dress(rifle)      call once for a weapon, before its materials are first drawn
import * as THREE from 'three';
let tex = null;
// Finishes: paint for the steel and for the stock, chosen for each weapon. [name, steel colour or null, stock colour or null]
export const FINISHES = { factory: ['Factory', null, null], blued: ['Blued steel', [.09, .12, .19], null], stainless: ['Stainless', [.80, .81, .83], null], bronze: ['Burnt bronze', [.50, .33, .18], null], black: ['Blackout', [.05, .05, .055], [.06, .06, .06]], olive: ['Olive drab', null, [.30, .34, .18]], earth: ['Dark earth', [.52, .42, .29], [.56, .45, .30]], snow: ['Snow', null, [.86, .86, .84]] };
const PAINT = { uSteelTint: { value: new THREE.Color(1, 1, 1) }, uStockTint: { value: new THREE.Color(1, 1, 1) }, uPaint: { value: new THREE.Vector2(0, 0) } };
export function paint(id) { const f = FINISHES[id] || FINISHES.factory; if (f[1]) PAINT.uSteelTint.value.setRGB(...f[1]); if (f[2]) PAINT.uStockTint.value.setRGB(...f[2]); PAINT.uPaint.value.set(f[1] ? .88 : 0, f[2] ? .88 : 0) }
function picture() {      // red and green: which way each spot leans. blue: its height. alpha: slow smears
  if (tex) return tex; const n = 256, h = new Float32Array(n * n), s = new Float32Array(n * n); let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const add = (to, cells, k) => { const g = Float32Array.from({ length: cells * cells }, rnd), f = x => x * x * (3 - 2 * x); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const u = x / n * cells, v = y / n * cells, i = u | 0, j = v | 0, a = f(u - i), b = f(v - j), i1 = (i + 1) % cells, j1 = (j + 1) % cells; to[y * n + x] += k * ((g[j * cells + i] * (1 - a) + g[j * cells + i1] * a) * (1 - b) + (g[j1 * cells + i] * (1 - a) + g[j1 * cells + i1] * a) * b) } };
  add(h, 128, .45); add(h, 64, .35); add(h, 32, .2); add(s, 4, .5); add(s, 9, .3); add(s, 23, .2);
  const d = new Uint8Array(n * n * 4), at = (x, y) => h[((y + n) % n) * n + (x + n) % n], b = v => Math.max(0, Math.min(255, Math.round(v * 255))); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) d.set([b(.5 + (at(x - 1, y) - at(x + 1, y)) * 1.6), b(.5 + (at(x, y - 1) - at(x, y + 1)) * 1.6), b(at(x, y)), b((s[y * n + x] - .5) * 1.7 + .5)], (y * n + x) * 4);
  tex = new THREE.DataTexture(d, n, n); tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.generateMipmaps = true; tex.anisotropy = 4; tex.needsUpdate = true; return tex;
}
export function dress(o) {
  const map = { value: picture() }; o.traverse(m => {
    if (!m.isMesh || !m.material.isMeshStandardMaterial || m.material.name !== 'rifle' || m.material.userData.finish) return;
    m.material.userData.finish = s => {
      s.uniforms.tFine = map; Object.assign(s.uniforms, PAINT); s.vertexShader = s.vertexShader.replace('void main() {', 'varying vec3 vOP, vON; void main() { vOP = position; vON = normal;');
      s.fragmentShader = s.fragmentShader.replace('void main() {', 'varying vec3 vOP, vON; uniform sampler2D tFine; uniform vec3 uSteelTint, uStockTint; uniform vec2 uPaint; uniform mat3 normalMatrix; void main() {')
        .replace('#include <normal_fragment_begin>', `{ float lum = dot(diffuseColor.rgb, vec3(.3, .59, .11)), st = smoothstep(.35, .7, metalnessFactor); diffuseColor.rgb = mix(diffuseColor.rgb, uSteelTint * (.3 + lum * 1.5), uPaint.x * st); diffuseColor.rgb = mix(diffuseColor.rgb, uStockTint * (.35 + lum * 1.6), uPaint.y * (1. - st)); }
#include <normal_fragment_begin>`)
        .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
          vec3 an = abs(vON); bool endOn = an.z > max(an.x, an.y), sideOn = an.x > an.y; vec3 gu = sideOn ? vec3(0., 1., 0.) : vec3(1., 0., 0.), gv = endOn ? vec3(0., 1., 0.) : vec3(0., 0., 1.);
          vec2 gp = vec2(dot(vOP, gu), dot(vOP, gv)); float steel = smoothstep(.35, .7, metalnessFactor), warm = (1. - steel) * smoothstep(.02, .07, diffuseColor.r - diffuseColor.b);
          vec2 scale = mix(mix(vec2(105.), vec2(150., 11.), warm), endOn ? vec2(120.) : vec2(210., 9.), steel); vec4 fine = texture2D(tFine, gp * scale), slow = texture2D(tFine, gp * vec2(8.3, 6.1) + .37);
          diffuseColor.rgb *= mix(vec3(1.), vec3(1.10, 1., .80), steel);      // steel takes the blue of the sky: this keeps it grey
          float pore = warm * smoothstep(.40, .27, fine.b); diffuseColor.rgb *= 1. - .42 * pore + (1. - pore) * (fine.b - .5) * mix(.16, .10, steel); roughnessFactor = clamp(roughnessFactor + (fine.b - .5) * mix(.10, .16, steel) + (slow.a - .5) * mix(.10, .20, steel) + .25 * pore, .05, 1.);`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          { vec2 lean = (fine.rg - .5) * mix(mix(.55, .42, warm), .10, steel); normal = normalize(normal + (normalMatrix * gu) * lean.x + (normalMatrix * gv) * lean.y * (steel > .5 && !endOn ? .2 : 1.)); }`);
    };
    m.material.onBeforeCompile = m.material.userData.finish; m.material.customProgramCacheKey = () => 'finish2' + (m.material.userData.open ? '1' : '0');
  });
}
