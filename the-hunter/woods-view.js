// Draws a WoodsMap with three.js, tuned for phones.
//
//   const woods = await createWoods(renderer, { map, quality: 'phone' | 'desktop', base: './tex/', onProgress })
//   scene.add(woods.group); scene.fog = woods.fog
//   woods.setTime('morning')                       sunrise | morning | midday | evening
//   each frame: woods.update(camera, seconds); woods.look.render(scene, camera, dt)     (see woods-look.js; call instead of renderer.render)
//   woods.sun and woods.sky are ordinary three.js lights, so deer and hunters added to the scene are lit to match.
//
// How it stays cheap
//   Detail: trees have four levels (hero, near, mid, then flat pictures rendered from the same models at load), ground three, rocks three, logs two.
//     Distance is judged by size on screen, so zooming in through a scope brings the full models back.
//   Culling: every tree, ground tile, plant tile, rock, log and building is tested against the camera's view before it is sent to the phone.
//   Shadows: a fine map near you with every leaf and grass clump, a wide map past that, and one baked picture of the whole property, hills
//     included. Both maps are kept and reused; when you have walked far enough a new copy is drawn a slice per frame, then swapped in whole.
//   Meshes: 20-byte quantized vertices, stored compressed in tex/trees.glb and tex/camp.glb (woods-mesh.js, src/pack.mjs).
import * as THREE from 'three';
import { buildTree, KINDS, CELL, VARIANTS, seedOf, geo } from './woods-trees.js';
import { pack, openMeshes, BARK_UV } from './woods-mesh.js';
import { createCamp } from './woods-camp.js';
import { HOUSE } from './woods-plan.js';
import { createLook } from './woods-look.js';
import { HALF, EDGE, creekX, hash, noise, rng } from './woods-map.js';

const QUALITY = { phone: { hero: 7, near: 19, mid: 46, cover: 25, shadow: 1536, fine: 1536, ring: 11, taps: 8, far: 250 }, desktop: { hero: 12, near: 30, mid: 70, cover: 34, shadow: 2048, fine: 2048, ring: 14, taps: 12, far: 330 } };
export const TIMES = {
  dawn: { label: 'First light', az: 104, el: 12, sun: [.52, .66, 1], power: .075, sky: [.34, .47, .86], ground: [.20, .19, .22], amb: .115, zenith: [.010, .018, .052], horizon: [.052, .060, .098], haze: .0088, dark: 1 },
  sunrise: { az: 116, el: 8, sun: [1, .60, .32], power: 4.69, sky: [.62, .66, .80], ground: [.34, .25, .18], amb: 1.98, zenith: [.22, .36, .62], horizon: [.86, .66, .50], haze: .0098 },
  morning: { az: 132, el: 25, sun: [1, .85, .66], power: 5.82, sky: [.60, .72, .92], ground: [.36, .28, .20], amb: 2.15, zenith: [.13, .29, .60], horizon: [.66, .74, .80], haze: .0046 },
  midday: { az: 182, el: 37, sun: [1, .94, .84], power: 6.11, sky: [.60, .74, .96], ground: [.38, .30, .22], amb: 2.24, zenith: [.10, .26, .58], horizon: [.60, .73, .86], haze: .0040 },
  evening: { az: 238, el: 13, sun: [1, .67, .38], power: 5.40, sky: [.60, .66, .84], ground: [.38, .27, .18], amb: 1.98, zenith: [.16, .29, .56], horizon: [.88, .70, .52], haze: .0062 },
};
const MAPSIZE = EDGE * 2;

// ---------- shared shader pieces ----------
const U = { uTime: { value: 0 }, uWind: { value: 1 }, uSun: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: new THREE.Color() }, uHaze: { value: new THREE.Color() }, uHazeSun: { value: new THREE.Color() }, uDensity: { value: .006 }, uShadeMap: { value: null }, uSplat: { value: null }, uEye: { value: new THREE.Vector3() }, uCastC: { value: new THREE.Vector3() }, uCastR: { value: 50 }, uNoise: { value: null }, uCoverR: { value: 25 }, uFine: { value: null }, uFineM: { value: new THREE.Matrix4() }, uFineR: { value: 12 }, uBand: { value: new THREE.Vector4(16, 19, 40, 46) }, uHero: { value: new THREE.Vector2(6, 7) }, uZoom: { value: 1 }, uDark: { value: 0 },
  uZenith: { value: new THREE.Color() }, uCloudShade: { value: null }, uSkyA: { value: null }, uSkyB: { value: null }, uSkyMix: { value: 0 }, uFlash: { value: new THREE.Color(0, 0, 0) }, uBoltAt: { value: new THREE.Vector3(0, 1, 0) }, uWet: { value: 0 }, uRain: { value: 0 }, uOver: { value: 0 }, uGloom: { value: 0 }, uGale: { value: new THREE.Vector2(0, 1) },
  uPush: { value: Array.from({ length: 6 }, () => new THREE.Vector4(0, -99, 0, 0)) }, uRings: { value: Array.from({ length: 5 }, () => new THREE.Vector4(0, 0, -99, 0)) } };
const FRAG_COMMON = /* glsl */`
uniform vec3 uSun, uSunCol, uHaze, uHazeSun, uEye, uCastC, uFlash, uZenith; uniform float uDensity, uCastR, uTime, uDark, uWet, uRain, uOver; uniform sampler2D uShadeMap, uCloudShade; varying vec3 vW;
float cloudy(vec3 p) { return 1. - .86 * (1. - uOver) * texture2D(uCloudShade, p.xz / 900. + .5).r; }      // the shadow of the clouds passing over
float hillShade(vec3 p) { return texture2D(uShadeMap, p.xz / ${MAPSIZE.toFixed(1)} + .5).b * cloudy(p); }
vec2 bakedShade(vec3 p, float self) { float h = max(p.y - self, 0.); vec2 q = p.xz - uSun.xz * h / max(uSun.y, .12); vec2 s = texture2D(uShadeMap, q / ${MAPSIZE.toFixed(1)} + .5).rg; s.r = mix(s.r, 1., smoothstep(3., 13., h)); s.g = mix(s.g, 1., smoothstep(6., 22., h)); s.r *= cloudy(p); return s; }
vec3 season(vec3 c, float k, float pine) { if (pine > .5) return c * vec3(1. + (k - .5) * .16, 1., 1. - (k - .5) * .22);      // each hardwood turns its own color: rust, tan, gold or dull brown
  vec3 a = vec3(1.10, .88, .74), b = vec3(1.04, 1., .86), g = vec3(1.13, 1.06, .60), d = vec3(.86, .80, .82); return c * (k < .33 ? mix(a, b, k * 3.03) : k < .66 ? mix(b, g, (k - .33) * 3.03) : mix(g, d, (k - .66) * 2.94)); }
vec3 worldN(vec3 n) { return normalize((vec4(n, 0.) * viewMatrix).xyz); }
vec3 hazeOver(vec3 c, vec3 w) { vec3 d = w - uEye; float l = length(d); d /= l; float low = 1. + .5 * smoothstep(9., 2., w.y); float f = 1. - exp(-pow(l * uDensity * low, 1.35)); float g = max(dot(d, uSun), 0.); return mix(c, uHaze + uHazeSun * (.55 * pow(g, 5.) + .5 * pow(g, 32.)), f); }
`;
// two shadow maps with a penumbra that widens the further the thing casting it is, as the real sun does
const SHADOW = /* glsl */`
uniform highp sampler2DShadow uFine; uniform mat4 uFineM; uniform float uFineR;
float grain(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
float woodsShadow(sampler2D wide, vec4 wc) {
  vec3 w = wc.xyz / wc.w, f = (uFineM * vec4(vW + uSun * .04, 1.)).xyz; float a = grain(gl_FragCoord.xy) * 6.2832, inWide = step(max(abs(w.x - .5), abs(w.y - .5)), .497), edge = max(abs(f.x - .5), abs(f.y - .5)), fineK = 1. - smoothstep(.40, .485, edge); if (inWide < .5) return 1.;
  float zr = w.z - .0016, sum = 0., hit = 0.; vec2 d;
  for (int i = 0; i < 5; i++) { float t = float(i) * 2.4 + a; d = vec2(cos(t), sin(t)) * (float(i) + .5) * .2 * .55 / (2. * uCastR); float z = unpackRGBAToDepth(texture2D(wide, w.xy + d)); if (z < zr) { sum += z; hit += 1.; } }
  float gap = hit > 0. ? (w.z - sum / hit) * 259. : .6, soft = clamp(gap * .0095, .009, .30), lit = 0., s = 0.;
  if (fineK > 0.) { for (int i = 0; i < TAPS; i++) { float t = float(i) * 2.39996 + a, q = sqrt((float(i) + .5) / float(TAPS)); s += texture(uFine, vec3(f.xy + vec2(cos(t), sin(t)) * q * min(soft, .22) / (2. * uFineR), f.z)); } lit += fineK * s / float(TAPS); }
  if (fineK < 1.) { s = 0.; for (int i = 0; i < 9; i++) { float t = float(i) * 2.39996 + a, q = sqrt((float(i) + .5) / 9.); s += step(w.z, unpackRGBAToDepth(texture2D(wide, w.xy + vec2(cos(t), sin(t)) * q * max(soft, .055) / (2. * uCastR)))); } lit += (1. - fineK) * s / 9.; }
  return lit; }
`;
// place an instance: iA = x, y, z, size; iB = turn, tint, cell or squash, spare
const PLACE = /* glsl */`
attribute vec4 iA; attribute vec4 iB; attribute vec4 sf; varying float vShade; varying vec4 vI; varying vec3 vBand; uniform float uTime, uZoom, uWind; uniform vec4 uBand; uniform vec2 uHero, uGale; uniform vec4 uPush[6];
#define shade (sf.x * 2.)
#define flex sf.y
vec3 bands(vec3 o, vec3 eye) { float d = distance(o.xz, eye.xz) * uZoom; if (iB.y > 1.5) { vI.y = iB.y - 2.; d /= .62; } return smoothstep(vec3(uHero.x, uBand.xz), vec3(uHero.y, uBand.yw), vec3(d)); }
vec3 turnY(vec3 v, float a) { float c = cos(a), s = sin(a); return vec3(c * v.x + s * v.z, v.y, -s * v.x + c * v.z); }
float front(vec2 o) { float a = dot(o, uGale), c = dot(o, vec2(-uGale.y, uGale.x)); a -= uTime * 7.; return .55 + .45 * sin(a * .11 + sin(c * .05) * 1.7) * sin(a * .047 + c * .031 + 1.3); }      // gusts run across the woods with the wind instead of everything swaying at once
vec3 aside(vec3 lp, vec3 o) { vec3 m = vec3(0.); for (int i = 0; i < 6; i++) { vec2 d = o.xz - uPush[i].xz; float r = uPush[i].w, l = length(d), k = r > 0. ? smoothstep(r, r * .25, l) * step(abs(o.y - uPush[i].y), 2.) : 0.; m += vec3(d.x, 0., d.y) / max(l, .05) * k * lp.y * .85 - vec3(0., k * lp.y * .52, 0.); } return m; }      // plants lean away from whoever walks through them
vec3 breeze(vec3 p, vec3 o, float leaf) { float g = front(o.xz) * uWind; float h = p.y; vec3 w = vec3(sin(uTime * .9 + o.x * .13 + h * .06), 0., cos(uTime * .77 + o.z * .15 + h * .05)) * h * h * .00016 * g; w.xz += uGale * h * h * .00010 * g * max(uWind - .6, 0.); w += leaf * g * .055 * vec3(sin(uTime * 2.6 + p.x * 1.7 + p.y * 2.1 + o.z), sin(uTime * 3.1 + p.z * 1.9 + o.x) * .7, cos(uTime * 2.3 + p.z * 2.3 + p.y * 1.3)); return w; }
`;
// Physically based surface: GGX sun glint, sky reflection by roughness, energy taken from the diffuse part, and rain that fills the pores (darker, smoother).
//   rough, metal, soak: shader expressions (soak: how much water it drinks up).  wetN: tilt the normal for standing water
const surface = o => o.rough === undefined ? `outgoingLight *= mix(1., .74, uWet * baked.g * ${o.soak || '.6'});` : `{ vec3 pV = normalize(vViewPosition), pN = normal; float up = clamp(worldN(pN).y, 0., 1.), rain = uWet * mix(.35, 1., baked.g) * (.35 + .65 * up), ro = clamp(${o.rough}, .05, 1.), me = ${o.metal || '0.'}, pool = 0.; ${o.pool || ''}
  ro = mix(ro, .30, rain * ${o.gloss || '.62'}); ro = mix(ro, .06, pool); vec3 F0 = mix(vec3(.04), diffuseColor.rgb, me), sL = directionalLights[0].direction, sH = normalize(sL + pV); float nl = max(dot(pN, sL), 0.), nv = max(dot(pN, pV), .02), nh = max(dot(pN, sH), 0.), vh = max(dot(pV, sH), 0.), a2 = ro * ro * ro * ro, dd = nh * nh * (a2 - 1.) + 1.;
  vec3 Fr = F0 + (1. - F0) * pow(1. - vh, 5.); vec3 gl = Fr * (a2 / (3.1416 * dd * dd) * .5 / mix(2. * nl * nv, nl + nv, ro * ro + .001)) * nl * sunSeen;
  vec3 Rf = worldN(reflect(-pV, pN)); vec4 kk = ro * vec4(-1., -.0275, -.572, .022) + vec4(1., .0425, 1.04, -.04); float a4 = min(kk.x * kk.x, exp2(-9.28 * nv)) * kk.x + kk.y; vec2 ab = vec2(-1.04, 1.04) * a4 + kk.zw; vec3 envF = F0 * ab.x + ab.y; float open = smoothstep(-.15 - .5 * ro, .45 + .5 * ro, Rf.y - .35 * (1. - baked.g)); vec3 env = mix(vec3(.10, .085, .055) * (uHaze + uSunCol * .03), mix(uHaze, uZenith, clamp(Rf.y, 0., 1.) * .8) * 1.15, open) + uFlash * .6;
  float drink = mix(1., .56, rain * ${o.soak || '.8'}); outgoingLight = outgoingLight * drink * (1. - me) * (1. - .9 * envF.g) * (1. - pool * .72) + min(gl, vec3(6.)) + env * envF * mix(.35, 1., baked.g) * ${o.env || '1.'}; }\n`;
let TAPS = 8;
function patch(mat, o) {                      // o: { inst, leaf, frag, vert, normal, self, extra }
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, U, o.uniforms || {});
    let v = s.vertexShader, f = s.fragmentShader; const R = (src, a, b) => { if (!src.includes(a)) throw Error('shader piece missing: ' + a); return src.replace(a, b) };
    v = 'varying vec3 vW;\n' + (o.inst ? PLACE + (/uEye/.test(o.vhead || '') ? '' : 'uniform vec3 uEye;\n') : '') + (o.vhead || '') + v;
    if (o.inst) {
      v = R(v, '#include <beginnormal_vertex>', o.vnormal || 'vec3 objectNormal = turnY(normal, iB.x);');
      v = R(v, '#include <begin_vertex>', o.vert || `vShade = shade; vI = iB; vBand = bands(iA.xyz, uEye); vec3 lp = position * iA.w; vec3 transformed = turnY(lp, iB.x) + iA.xyz; transformed += breeze(lp, iA.xyz, flex);`);
    }
    if (o.big) v = R(v, '#include <begin_vertex>', `vec3 transformed = position * vec3(${o.big});`);
    v = R(v, '#include <project_vertex>', (o.vafter || '') + '#include <project_vertex>\nvW = (modelMatrix * vec4(transformed, 1.)).xyz;');
    f = FRAG_COMMON + (o.inst ? 'varying float vShade; varying vec4 vI; varying vec3 vBand;\n' : '') + (o.head || '') + f;
    if (o.lod) f = R(f, '#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\n{ float dz = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) * .998 + .001; if (${{ hero: 'dz < vBand.x', near: 'dz >= vBand.x || dz < vBand.y', mid: 'dz >= vBand.y || dz < vBand.z', flat: 'dz >= vBand.z' }[o.lod]}) discard; }`);
    if (o.leaf) {
      f = R(f, '#include <alphatest_fragment>', `{ vec2 tx = vMapUv * 2048.; float lod = .5 * log2(max(dot(dFdx(tx), dFdx(tx)), dot(dFdy(tx), dFdy(tx)))), cut = diffuseColor.a;
        cut = clamp((cut - .5) / max(fwidth(cut), .0001) + .5, 0., 1.); cut = mix(cut, smoothstep(.08, .92, diffuseColor.a), smoothstep(.2, 1.8, lod));
        ${o.cards ? 'vec3 face = cross(dFdx(vW), dFdy(vW)), see = uEye - vW; float away = length(see); cut *= smoothstep(.03, .20, abs(dot(face, see)) / max(length(face) * away, 1e-9)) * smoothstep(.45, 1.5, away);' : ''} diffuseColor.a = cut; if (cut < .10) discard; }`);
      f = R(f, '#include <normal_fragment_begin>', 'float faceDirection = 1.; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;');
    }
    if (o.map) f = R(f, '#include <map_fragment>', o.map); if (o.normal) f = R(f, '#include <normal_fragment_maps>', o.normal);
    if (o.color) f = R(f, '#include <color_fragment>', '#include <color_fragment>\n' + o.color);
    // the sun, with near shadows from the shadow map and far ones from the baked picture, and light glowing through leaves
    let L = THREE.ShaderChunk.lights_fragment_begin; const at = 'RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );', i = L.lastIndexOf(at);
    if (i < 0) throw Error('lights chunk changed');
    const old = /getShadow\( directionalShadowMap\[ i \][^;]*?vDirectionalShadowCoord\[ i \] \)/; if (!old.test(L)) throw Error('shadow call changed'); const cut = L; L = L.slice(0, i).replace(old, 'woodsShadow( directionalShadowMap[ i ], vDirectionalShadowCoord[ i ] )') + `directLight.color *= mix(hillShade(vW), baked.r, castFade); sunSeen = directLight.color; ${at} ${o.leaf ? `{ float back = max(-dot(geometryNormal, directLight.direction), 0.), see = pow(max(-dot(geometryViewDir, directLight.direction), 0.), 6.); reflectedLight.directDiffuse += directLight.color * diffuseColor.rgb * vec3(1.15, 1., .7) * (.10 + .16 * back + .34 * see); }` : ''}` + cut.slice(i + at.length);
    L = `vec3 sunSeen = vec3(0.); vec2 baked = bakedShade(vW, ${o.self || '0.'}); float castFade = smoothstep(uCastR - 9., uCastR - 1., distance(vW.xz, uCastC.xz));\n` + L;
    f = R(f, '#include <shadowmap_pars_fragment>', '#include <shadowmap_pars_fragment>\n#ifdef USE_SHADOWMAP\n' + SHADOW.replace(/TAPS/g, TAPS) + '#endif\n');
    f = R(f, '#include <lights_fragment_begin>', L);
    f = R(f, '#include <lights_fragment_end>', `#include <lights_fragment_end>\nreflectedLight.indirectDiffuse *= mix(.46, 1.06, baked.g) ${o.inst ? '* mix(.55, 1., vShade)' : ''};`);
    f = R(f, '#include <opaque_fragment>', `${surface(o)}${o.post || ''}\noutgoingLight = hazeOver(outgoingLight, vW);\n#include <opaque_fragment>`);
    s.vertexShader = v; s.fragmentShader = f;
  };
  mat.customProgramCacheKey = () => o.key; return mat;
}

class Batch {                                 // one drawable geometry with a growing list of placed copies
  constructor(g, mat, cap, parent) {
    const q = this.g = new THREE.InstancedBufferGeometry(); this.S = g.userData.S || 1; this.tri = g.index.count / 3; q.index = g.index; for (const k in g.attributes) q.setAttribute(k, g.attributes[k]);
    this.a = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4).setUsage(THREE.DynamicDrawUsage); this.b = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4).setUsage(THREE.DynamicDrawUsage); q.setAttribute('iA', this.a); q.setAttribute('iB', this.b); this.cap = cap; this.n = 0; q.instanceCount = 0;
    this.mesh = new THREE.Mesh(q, mat); this.mesh.frustumCulled = false; this.mesh.receiveShadow = true; this.mesh.matrixAutoUpdate = false; this.mesh.visible = false; parent.add(this.mesh);
  }
  clear() { this.n = 0 }
  add(x, y, z, s, a, t, c = 0, d = 0) { if (this.n >= this.cap) return; const i = this.n++ * 4, A = this.a.array, B = this.b.array; A[i] = x; A[i + 1] = y; A[i + 2] = z; A[i + 3] = s * this.S; B[i] = a; B[i + 1] = t; B[i + 2] = c; B[i + 3] = d }
  done() { for (const q of [this.a, this.b]) { q.clearUpdateRanges(); q.addUpdateRange(0, this.n * 4); q.needsUpdate = true } this.g.instanceCount = this.n; this.mesh.visible = this.n > 0 }
}

export async function createWoods(renderer, { map, quality = 'phone', base = './tex/', onProgress = () => {} } = {}) {
  const Q = { ...QUALITY[quality] }, group = new THREE.Group(), aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy()), breathe = () => new Promise(r => setTimeout(r)); U.uCoverR.value = Q.cover; TAPS = Q.taps; U.uBand.value.set(Q.near - 1.6, Q.near, Q.mid - 3, Q.mid); U.uFineR.value = Q.ring;
  // ---------- textures ----------
  const names = ['litter', 'litter-n', 'straw', 'clay', 'clay-n', 'bark-pine', 'bark-pine-n', 'bark-oak', 'bark-oak-n', 'bark-hickory', 'bark-hickory-n', 'bark-beech', 'rock', 'planks', 'noise', 'foliage'], T = {}, M = {}; let got = 0;
  await Promise.all(names.map(async n => {
    const f = n === 'noise' ? '.png' : n === 'foliage' ? '.webp' : '.jpg', t = await new THREE.TextureLoader().loadAsync(base + n + f); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = n === 'foliage' ? 2 : aniso; if (!/-n$|noise/.test(n)) t.colorSpace = THREE.SRGBColorSpace; if (n === 'foliage') {                 // hand-made mip levels that keep leaves the right thickness (src/mips.py)
      t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; const load = i => new THREE.ImageLoader().loadAsync(`${base}foliage-${i}.${i < 4 ? 'webp' : 'png'}`); t.mipmaps = [t.image, ...await Promise.all([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map(load))]; t.generateMipmaps = false; t.anisotropy = Math.min(4, aniso); t.needsUpdate = true;
    } else if (/^(bark|planks|rock)/.test(n)) t.repeat.set(BARK_UV, BARK_UV);
    T[n] = t; onProgress(++got / (names.length + 2) * .5, 'Loading the woods');
  }).concat(['trees', 'camp'].map(async n => { try { M[n] = await openMeshes(base + n + '.json') } catch (e) { if (n === 'camp') throw e; console.warn('Building the trees here instead', e) } onProgress(++got / (names.length + 2) * .5, 'Loading the woods') })));
  U.uNoise.value = T.noise;

  // ---------- pictures of the whole map: what the ground is made of, and where the shade falls ----------
  const canvas = s => { const c = document.createElement('canvas'); c.width = c.height = s; return c };
  const SP = 1440, sc = canvas(SP), sx = sc.getContext('2d'), px = v => (v + EDGE) / MAPSIZE * SP;
  { // red = bare clay, green = food plot, blue = pine straw
    const n = 240, lo = canvas(n), lx = lo.getContext('2d'), im = lx.createImageData(n, n), d = im.data;
    const pine = new Float32Array(n * n), all = new Float32Array(n * n), k3 = n / MAPSIZE; for (const t of map.trees) if (t.r > .06 || t.kind === 'youngpine') { const p = t.kind === 'loblolly' || t.kind === 'plantation' || t.kind === 'youngpine', i = Math.floor((t.x + EDGE) * k3), j = Math.floor((t.z + EDGE) * k3); for (let a = -2; a < 3; a++) for (let b = -2; b < 3; b++) { const q = (j + b) * n + i + a, w = Math.exp(-(a * a + b * b) / 2.5); if (q >= 0 && q < n * n) { all[q] += w; if (p) pine[q] += w } } }
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = (i + .5) / n * MAPSIZE - EDGE, z = (j + .5) / n * MAPSIZE - EDGE, q = (j * n + i), e = map.edgeOf(x, z), c = map.creekD(x, z); d[q * 4] = 255 * Math.max(0, Math.min(.9, (4.4 - c) / 1.6)); const yard = map.campD(x, z); if (yard < 3) d[q * 4] = Math.max(d[q * 4], 255 * Math.min(.62, Math.max(0, (1.5 - yard) / 3) * (.55 + .5 * noise(x * .25, z * .25, 75)))); d[q * 4 + 1] = 255 * Math.min(1, Math.max(0, e / 2 + .5)); d[q * 4 + 2] = 255 * Math.min(1, pine[q] / (all[q] + .25)) * (e > 0 ? 0 : 1); d[q * 4 + 3] = 255 }
    lx.putImageData(im, 0, 0); sx.imageSmoothingQuality = 'high'; sx.drawImage(lo, 0, 0, SP, SP);
    const stroke = (pts, w, c) => { sx.strokeStyle = c; sx.lineWidth = w * SP / MAPSIZE; sx.lineJoin = sx.lineCap = 'round'; sx.beginPath(); pts.forEach((p, i) => sx[i ? 'lineTo' : 'moveTo'](px(p[0]), px(p[1]))); sx.stroke() };
    for (const w of [4.6, 3.9, 3.2]) stroke(map.road, w, 'rgba(235,0,0,.42)'); 
    { const off = s => map.road.map((p, i, a) => { const q = a[Math.min(a.length - 1, i + 1)], o = a[Math.max(0, i - 1)], dx = q[0] - o[0], dz = q[1] - o[1], l = Math.hypot(dx, dz) || 1; return [p[0] - dz / l * s, p[1] + dx / l * s] }); stroke(map.road, .55, 'rgba(20,60,50,.72)'); for (const s of [-.85, .85]) stroke(off(s), .55, 'rgba(255,0,0,.9)') }
    for (const t of map.trails) for (const [w, a] of [[1.5, .10], [.95, .22], [.5, .34]]) stroke(t, w, `rgba(170,0,40,${a})`);
    for (const s of map.scrapes) { sx.save(); sx.translate(px(s.x), px(s.z)); sx.rotate(s.a); for (const [k, a] of [[1.35, .4], [1, .7], [.7, .9]]) { sx.fillStyle = `rgba(255,0,0,${a})`; sx.beginPath(); sx.ellipse(0, 0, s.r * 2 * k, s.r * 1.5 * k, 0, 0, 7); sx.fill() } sx.restore() }
  }
  const splat = new THREE.CanvasTexture(sc); splat.flipY = false; splat.anisotropy = 4; U.uSplat.value = splat;
  const SH = quality === 'phone' ? 1536 : 2048, hc = canvas(SH), hx = hc.getContext('2d'), shadeTex = new THREE.CanvasTexture(hc); shadeTex.flipY = false; U.uShadeMap.value = shadeTex;
  const dense = { loblolly: .5, plantation: .42, whiteoak: .42, redoak: .32, hickory: .26, beech: .55, wateroak: .6, sweetgum: .33, sycamore: .25, snag: .02, sapling: .16, holly: .4, cedar: .5, youngpine: .36 };
  function bakeShade(sun) {                   // red = how much sun reaches the ground, green = how open the sky is
    const k = SH / MAPSIZE, sxx = -sun.x / Math.max(sun.y, .12), szz = -sun.z / Math.max(sun.y, .12); hx.globalCompositeOperation = 'source-over'; hx.fillStyle = '#fff'; hx.fillRect(0, 0, SH, SH); hx.globalCompositeOperation = 'multiply';
    const ang = Math.atan2(szz, sxx), stretch = Math.hypot(sxx, szz);
    for (const t of map.trees) {
      const K = KINDS[t.kind], x = (t.x + EDGE) * k, z = (t.z + EDGE) * k, a = dense[t.kind], w = t.h * K.reach * .85, m = Math.round(255 * (1 - a * .62)), c0 = t.h * K.clear, c1 = t.h;
      hx.fillStyle = `rgb(255,${Math.round(255 * (1 - a * .5))},255)`; hx.beginPath(); hx.arc(x, z, w * k, 0, 7); hx.fill();
      const cy = (c0 + c1) / 2, len = Math.min(26, (c1 - c0) / 2 * stretch); hx.fillStyle = `rgb(${m},255,255)`;
      for (const q of [1, .62]) { hx.beginPath(); hx.ellipse(x + sxx * cy * k, z + szz * cy * k, (w * .75 + len) * k * q, w * k * q, ang, 0, 7); hx.fill() }
      if (t.r > .09) { hx.fillStyle = 'rgb(255,120,255)'; hx.beginPath(); hx.arc(x, z, Math.max(.7, (t.r + .45) * k), 0, 7); hx.fill(); hx.strokeStyle = 'rgb(105,255,255)'; hx.lineWidth = Math.max(.7, t.r * 2.2 * k); hx.beginPath(); hx.moveTo(x, z); hx.lineTo(x + sxx * cy * k, z + szz * cy * k); hx.stroke() }
    }
    { // hills: walk from each point toward the sun and see if ground rises in the way
      const n = 180, hl = bakeShade.c ||= canvas(n), hq = hl.getContext('2d'), im = hq.createImageData(n, n), H = bakeShade.h ||= (() => { const a = new Float32Array(n * n); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) a[j * n + i] = map._raw((i + .5) / n * MAPSIZE - EDGE, (j + .5) / n * MAPSIZE - EDGE); return a })(), st = MAPSIZE / n, hm = Math.hypot(sun.x, sun.z) || 1, ux = sun.x / hm, uz = sun.z / hm, rise = sun.y / hm * st;
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const h0 = H[j * n + i] + .8; let v = 1; for (let q = 1; q < 48; q++) { const a = i + ux * q, b = j + uz * q; if (a < 0 || b < 0 || a > n - 1 || b > n - 1) break; const x = Math.floor(a), y = Math.floor(b), k1 = Math.min(n - 1, x + 1), k2 = Math.min(n - 1, y + 1), fx = a - x, fy = b - y, g = (H[y * n + x] * (1 - fx) + H[y * n + k1] * fx) * (1 - fy) + (H[k2 * n + x] * (1 - fx) + H[k2 * n + k1] * fx) * fy; v = Math.min(v, 1 - (g - h0 - rise * q) / (.35 + q * .06)); if (v <= 0) break } const o = (j * n + i) * 4; im.data[o] = 255 * Math.max(0, Math.min(1, v)); im.data[o + 2] = im.data[o]; im.data[o + 1] = im.data[o + 3] = 255 }
      hq.putImageData(im, 0, 0); hx.imageSmoothingEnabled = true; hx.imageSmoothingQuality = 'high'; hx.drawImage(hl, 0, 0, SH, SH);
    }
    hx.globalCompositeOperation = 'source-over'; shadeTex.needsUpdate = true;
  }
  onProgress(.56, 'Shaping the hills'); await breathe();

  // ---------- ground: columns bunch up at the creek so its banks stay sharp ----------
  const cols = []; { let s = 0; while (s < 470) { cols.push(s); s += s < 7 ? .5 : s < 20 ? 1.1 : s < 210 ? 2.6 : 6 } } const off = [...cols.slice(1).reverse().map(v => -v), ...cols], NX = off.length, NZ = 300, X = new Float32Array(NX * NZ), Y = new Float32Array(NX * NZ), Z = new Float32Array(NX * NZ);
  for (let j = 0; j < NZ; j++) { const z = -EDGE + j / (NZ - 1) * MAPSIZE, cx = creekX(z); for (let i = 0; i < NX; i++) { const q = j * NX + i, w = Math.max(0, 1 - Math.max(0, Math.abs(off[i]) - 20) / 300), x = Math.max(-EDGE, Math.min(EDGE, off[i] + cx * w + 18 * (1 - w))); X[q] = x; Z[q] = z; Y[q] = map.heightAt(x, z) } if (j % 60 === 0) { onProgress(.56 + .12 * j / NZ, 'Shaping the hills'); await breathe() } }
  const NR = new Float32Array(NX * NZ * 3); for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { const q = j * NX + i, l = j * NX + Math.max(0, i - 1), r = j * NX + Math.min(NX - 1, i + 1), u = Math.max(0, j - 1) * NX + i, d = Math.min(NZ - 1, j + 1) * NX + i, ax = X[r] - X[l], ay = Y[r] - Y[l], az = 0, bx = X[d] - X[u], by = Y[d] - Y[u], bz = Z[d] - Z[u]; let nx = by * az - bz * ay, ny = bz * ax - bx * az, nz = bx * ay - by * ax; const m = Math.hypot(nx, ny, nz) || 1; NR[q * 3] = nx / m; NR[q * 3 + 1] = ny / m || 1; NR[q * 3 + 2] = nz / m }
  const ground = patch(new THREE.MeshLambertMaterial(), {
    key: 'ground', uniforms: { tLit: { value: T.litter }, tLitN: { value: T['litter-n'] }, tStraw: { value: T.straw }, tClay: { value: T.clay }, tClayN: { value: T['clay-n'] } },
    head: 'uniform sampler2D tLit, tLitN, tStraw, tClay, tClayN, uSplat, uNoise; vec4 gMix; vec2 gN; float gPool;\n', rough: 'mix(mix(.86, .74, gMix.x), .92, gMix.y) + .14 * (1. - gMix.w)', soak: 'mix(.80, 1., gMix.x)', gloss: '(.30 + .45 * gMix.x)', pool: 'pool = gPool;',
    map: /* glsl */`{
      vec2 p = vW.xz; vec3 nz = texture2D(uNoise, p * .021).rgb, nf = texture2D(uNoise, p * .19).rgb; float far = smoothstep(14., 60., distance(vW, uEye));
      vec3 s = texture2D(uSplat, p / ${MAPSIZE.toFixed(1)} + .5).rgb; s = clamp((s - .5) * 1.5 + .5 + (nf.g - .5) * .75 * step(.02, s) * step(s, vec3(.985)), 0., 1.);
      vec2 r = vec2(p.x * .8 - p.y * .6, p.x * .6 + p.y * .8); float sw = smoothstep(.42, .58, nz.g);
      vec3 lit = mix(texture2D(tLit, p * .43).rgb, texture2D(tLit, r * .37 + .3).rgb, sw); lit = mix(lit, texture2D(tLit, r * .11).rgb, far * .45);
      vec3 str = mix(texture2D(tStraw, r * .45).rgb, texture2D(tStraw, p * .13).rgb, far * .4), cl = mix(texture2D(tClay, p * .33).rgb, texture2D(tClay, r * .07).rgb, .35);
      float damp = smoothstep(2.6, 1.2, vW.y + p.y * .008 ); cl *= mix(1., .62, damp);
      vec3 green = mix(vec3(.070, .095, .030), vec3(.125, .145, .055), nz.b) * (.35 + .4 * nf.b + 2.6 * texture2D(tStraw, p * .62).g); green = mix(cl * .7, green, smoothstep(.12, .36, nf.r * .6 + nz.r * .4 + far * .3));
      float b = smoothstep(.25, .75, s.b + (lit.g - str.g) * .6); vec3 c = mix(lit, str, b); c *= .78 + .5 * nz.r; c = mix(c, c * vec3(.80, .90, .66), smoothstep(.6, .8, nz.b) * .5);
      float slope = 1. - worldN(vNormal).y, cutB = smoothstep(.17, .33, slope + (nf.b - .5) * .10) * (1. - s.g);      // where a bank is too steep to hold leaves, the bare layers show
      float red = smoothstep(.30, .70, s.r + (.32 - c.g) * .5) * (1. - .85 * smoothstep(.56, .70, nf.g * .6 + nz.g * .4));  cl = mix(vec3(dot(cl, vec3(.3, .59, .11))), cl, .9) * vec3(.94, 1.06, .74) * (.78 + .5 * nf.r); c = mix(c, green, s.g); c = mix(c, cl * (.8 + .4 * nz.r), red);
      gPool = uWet * red * smoothstep(.94, .985, 1. - slope) * smoothstep(.55, .62, nz.r * .62 + nf.g * .38) * smoothstep(3.2, 4.4, vW.y + p.y * .008 + 1.5); vec2 bump = vec2(0.); if (cutB > .01) {                      // strata: warped beds of sand, iron-red clay, pale kaolin clay and gravel, each a little different in thickness and color
        float w1 = (texture2D(uNoise, p * .017 + .4).r - .5) * 2.6 + (nz.g - .5) * .8 + (nf.r - .5) * .22, y = (vW.y + w1 * .8 + p.x * .035) * 4.1, id = floor(y), k = y - id, thin = .35 + .5 * fract(sin(id * 91.7) * 437.5), id2 = id * 2. + step(thin, k), kk = k < thin ? k / thin : (k - thin) / (1. - thin), h = fract(sin(id2 * 57.31) * 4375.85), h2 = fract(sin(id2 * 23.17) * 917.3);
        vec3 bed = h < .34 ? vec3(.36, .105, .038) : h < .56 ? vec3(.44, .21, .080) : h < .76 ? vec3(.47, .31, .17) : h < .93 ? vec3(.24, .12, .062) : vec3(.46, .36, .26);
        float grit = dot(cl, vec3(.6)) * 2.1, line = smoothstep(0., .10, kk) * smoothstep(0., .05, 1. - kk), gravel = h2 > .74 ? smoothstep(.52, .66, texture2D(uNoise, vec2(p.x + p.y, vW.y * 1.6) * 1.9).g) : 0.;
        float rill = texture2D(uNoise, vec2(p.x + p.y * .7, vW.y * .10) * .55).b; bed *= mix(.62, 1.06, line) * (.72 + .56 * grit) * (.74 + .52 * rill); bed = mix(bed, vec3(.46, .38, .29) * (.6 + .8 * grit), gravel * .8); bed *= mix(1., .58, smoothstep(2.6, 1.2, vW.y + p.y * .008)); bed = mix(bed, c, .22 + .5 * smoothstep(.60, .74, nz.b)); c = mix(c, bed, cutB * (1. - .35 * far)); bump = vec2((rill - .5) * 1.4) * cutB * (1. - far); red = max(red, cutB); }
      gMix = vec4(red, s.g, b, 1. - far); vec2 nl = mix(texture2D(tLitN, p * .43).xy, texture2D(tLitN, r * .37 + .3).xy, sw) * 2. - 1., nc = texture2D(tClayN, p * .33).xy * 2. - 1.; gN = mix(nl * 1.1, nc * 1.2, red) * (1. - s.g * .6) * (1. - far * .7) + bump;
      c = mix(vec3(dot(c, vec3(.3, .59, .11))), c, .84); diffuseColor.rgb = c * vec3(1.12, 1.17, 1.14); }`,
    normal: 'normal = normalize(normal + (viewMatrix * vec4(-gN.x * -1., 0., -gN.y, 0.)).xyz * (1. - gPool)); if (gPool > .02) { vec2 q = vW.xz * 9., i = floor(q); vec2 h = fract(sin(vec2(dot(i, vec2(127.1, 311.7)), dot(i, vec2(269.5, 183.3)))) * 43758.5); vec2 e = fract(q) - .2 - h * .6; float l = length(e), k = fract(uTime * 1.6 + h.x * 7.); normal = normalize(normal + (viewMatrix * vec4(e.x, 0., e.y, 0.)).xyz / max(l, .02) * sin((l - k * .7) * 40.) * smoothstep(.12, .0, abs(l - k * .7)) * (1. - k) * .35 * uRain * gPool * gMix.w); }', big: '360., 40., 360.',
  });
  const groundTiles = [];
  { const CX = 9, CZ = 12; const pa = new Int16Array(NX * NZ * 4), na = new Int16Array(NX * NZ * 4), i16 = v => Math.max(-32767, Math.min(32767, Math.round(v * 32767))); for (let q = 0; q < NX * NZ; q++) { pa[q * 4] = i16(X[q] / 360); pa[q * 4 + 1] = i16(Y[q] / 40); pa[q * 4 + 2] = i16(Z[q] / 360); for (let k = 0; k < 3; k++) na[q * 4 + k] = i16(NR[q * 3 + k]) } const posA = new THREE.BufferAttribute(pa, 4, true), nA = new THREE.BufferAttribute(na, 4, true);
    // each tile keeps three triangle lists: every point, every 2nd, every 4th. Edges always use every point, so tiles of different detail meet without cracks.
    const fan = (i0, i1, j0, j1, st) => { const I = []; for (let j = j0; j < j1; j += st) for (let i = i0; i < i1; i += st) { const a = Math.min(i1, i + st), b = Math.min(j1, j + st), at = (x, z) => z * NX + x; if (st === 1) { const q = at(i, j); I.push(q, q + NX, q + 1, q + 1, q + NX, q + NX + 1); continue }
      const c = at((i + a) >> 1, (j + b) >> 1), ring = []; for (let z = j; z < b; z += i === i0 ? 1 : b - j) ring.push(at(i, z)); for (let x = i; x < a; x += b === j1 ? 1 : a - i) ring.push(at(x, b)); for (let z = b; z > j; z -= a === i1 ? 1 : b - j) ring.push(at(a, z)); for (let x = a; x > i; x -= j === j0 ? 1 : a - i) ring.push(at(x, j)); ring.forEach((p, k) => { const n = ring[(k + 1) % ring.length]; if (p !== c && n !== c) I.push(c, p, n) }) } return new THREE.BufferAttribute(new Uint32Array(I), 1) };
    for (let cj = 0; cj < CZ; cj++) for (let ci = 0; ci < CX; ci++) {
      const i0 = Math.floor(ci / CX * (NX - 1)), i1 = Math.floor((ci + 1) / CX * (NX - 1)), j0 = Math.floor(cj / CZ * (NZ - 1)), j1 = Math.floor((cj + 1) / CZ * (NZ - 1)), box = new THREE.Box3(), v = new THREE.Vector3();
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const q = j * NX + i; box.expandByPoint(v.set(X[q], Y[q], Z[q])) }
      const sphere = box.getBoundingSphere(new THREE.Sphere()), lods = [1, 2, 4].map(st => { const g = new THREE.BufferGeometry(); g.setAttribute('position', posA); g.setAttribute('normal', nA); g.setIndex(fan(i0, i1, j0, j1, st)); g.boundingBox = box; g.boundingSphere = sphere; return g }), m = new THREE.Mesh(lods[0], ground); m.receiveShadow = true; m.renderOrder = 5; m.matrixAutoUpdate = false; group.add(m); groundTiles.push({ m, lods, box });
    } }

  // ---------- trees ----------
  const LODS = ['hero', 'near', 'mid'], barkMat = { hero: {}, near: {}, mid: {} }, leafMat = {}, LUM = 'float lum = vI.z > 1.5 ? vI.z - 2. : vI.z;'; for (const lod of LODS) leafMat[lod] = patch(new THREE.MeshLambertMaterial({ map: T.foliage, side: THREE.DoubleSide, alphaToCoverage: true }), { key: 'leaf' + lod, lod, ...(lod === 'mid' ? {} : { rough: 'mix(.62, .80, fract(vI.y * 5.3))', gloss: '.5', env: '.55' }), soak: '.25', cards: true, inst: true, leaf: true, self: 'vI.w', color: `{ ${LUM} diffuseColor.rgb = season(diffuseColor.rgb, vI.y, step(vMapUv.x, .5) * step(.75, vMapUv.y)) * (.86 + .3 * lum) * mix(.62, 1., vShade); }` });
  // bark: one photo per species, then each trunk gets its own mix of damp, moss on the north side, lichen, and in the burned pine rows a charred foot
  const BARK = full => `{ ${LUM} vec3 n = worldN(vNormal); float up = vW.y - vI.w, k1 = fract(vI.y * 7.31), k2 = fract(vI.y * 23.7), k3 = fract(vI.y * 51.3); diffuseColor.rgb *= mix(vec3(1.06, .98, .90), vec3(.90, .98, 1.04), k1) * (.76 + .46 * k2) * vShade;
    ${full ? `vec3 q = texture2D(uNoise, vMapUv * vec2(.35, .22) + k3).rgb; float streak = smoothstep(.56, .72, texture2D(uNoise, vec2(vMapUv.x * .9 + k1, vMapUv.y * .06)).g); diffuseColor.rgb *= 1. - .34 * streak * k3; float lich = smoothstep(.63 - .16 * k3, .70 - .12 * k3, q.b) * smoothstep(.25, .75, k1) * smoothstep(.3, 1.4, up); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.40, .45, .36) * (.45 + 1.1 * dot(diffuseColor.rgb, vec3(.6))), lich * .55);` : 'vec3 q = vec3(.5);'}
    float moss = smoothstep(-.15, .75, -n.z) * smoothstep(3.6 * k2 + .6, 0., up) * smoothstep(.30, .60, q.r + .35 * k3); moss = max(moss, .7 * smoothstep(.55, .0, up) * smoothstep(.35, .6, q.g)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.075, .105, .022) * (.55 + 1.6 * dot(diffuseColor.rgb, vec3(.8))), moss * .72);
    if (vI.z > 1.5) { float char = smoothstep(.25 + 1.3 * k1 * k1, .02 + .5 * k1 * k1, up - q.b * .7) * step(.3, k2); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.012, .011, .010) + diffuseColor.rgb * .10, char * .9); } }`;
  for (const lod of LODS) for (const k of ['pine', 'oak', 'hickory', 'beech']) barkMat[lod][k] = patch(new THREE.MeshLambertMaterial({ map: T['bark-' + k], normalMap: k === 'beech' || lod === 'mid' ? null : T[`bark-${k}-n`], normalScale: new THREE.Vector2(1.5, 1.5) }), { key: 'bark' + lod + (k === 'beech'), lod, ...(lod === 'mid' ? {} : { rough: k === 'beech' ? '.72' : '.90', gloss: '.55' }), soak: '.85', inst: true, self: 'vI.w', head: 'uniform sampler2D uNoise;\n', color: BARK(lod !== 'mid') });
  const living = new THREE.Group(), castScene = new THREE.Scene(); group.add(living);
  const casts = { rgba: 'gl_FragColor = packDepthToRGBA(gl_FragCoord.z);' }, castMat = (body, leaf) => new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { map: { value: T.foliage } }, vertexShader: `varying vec2 u; ${body}`, fragmentShader: `#include <packing>\nvarying vec2 u; uniform sampler2D map; void main() { ${leaf ? 'if (texture2D(map, u).a < .4) discard;' : ''} ${casts.rgba} }` }), ONE = 'attribute vec4 iA; attribute vec4 iB; vec3 turnY(vec3 v, float a) { float c = cos(a), s = sin(a); return vec3(c * v.x + s * v.z, v.y, -s * v.x + c * v.z); } void main() { u = uv; gl_Position = projectionMatrix * viewMatrix * vec4(turnY(position * iA.w, iB.x) + iA.xyz, 1.); }', STILL = 'void main() { u = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }';
  const cm = [castMat(ONE, 0), castMat(ONE, 1)], cmStill = castMat(STILL, 0);
  const kinds = {}, list = Object.keys(KINDS), shapes = []; for (const k of list) { kinds[k] = [];
    for (let v = 0; v < (VARIANTS[k] || 1); v++) {
      const file = M.trees, get = (m, p) => file[`${k}/${v}/${m}/${p}`]; let t; if (file) { const g = get('near', 'bark'); t = { kind: k, bark: KINDS[k].bark, width: g.userData.w, height: g.userData.h, near: { bark: g, leaf: get('near', 'leaf') }, mid: { bark: get('mid', 'bark'), leaf: get('mid', 'leaf') }, hero: { bark: get('hero', 'bark') }, cast: { bark: get('cast', 'bark') } } } else { t = buildTree(k, seedOf(k, v)); for (const m of ['near', 'mid', 'hero', 'cast']) for (const p of ['bark', 'leaf']) if (t[m][p] && !(p === 'leaf' && (m === 'hero' || m === 'cast'))) t[m][p] = pack(t[m][p], p === 'bark' ? BARK_UV : 1) } t.hero.leaf = t.near.leaf; t.cast.leaf = t.mid.leaf;
      const o = { t, slot: shapes.length }; for (const m of LODS) { const cap = { hero: 48, near: 170, mid: 460 }[m]; o[m] = [new Batch(t[m].bark, barkMat[m][t.bark], cap, living), t[m].leaf && new Batch(t[m].leaf, leafMat[m], cap, living)].filter(Boolean) } o.cast = [new Batch(t.cast.bark, cm[0], 420, castScene), t.cast.leaf && new Batch(t.cast.leaf, cm[1], 420, castScene)].filter(Boolean); kinds[k].push(o); shapes.push(o) }
    onProgress(.68 + .2 * list.indexOf(k) / list.length, 'Growing the trees'); if (!M.trees) await breathe() }
  for (const t of map.trees) { const v = kinds[t.kind]; t.vi = Math.floor(hash(t.x * 53, t.z * 71, 9) * v.length); t.v = v[t.vi]; t.tint = hash(t.x * 13, t.z * 17, 4); t.lum = hash(t.x * 23, t.z * 29, 5); t.look = t.kind === 'plantation' ? t.lum * .999 + 2 : t.lum; t.wide = t.h * KINDS[t.kind].reach + 1.2 }

  // flat pictures of every tree shape, colour and surface direction, for the distance
  const AC = 8, AR = Math.ceil(shapes.length / AC), CW = 256, CH = CW * 2, mk = () => new THREE.WebGLRenderTarget(AC * CW, AR * CH, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 2 }), atC = mk(), atN = mk();
  {
    const bake = (leaf, nrm, map) => new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { map: { value: map }, k: { value: leaf ? 1 : BARK_UV } }, vertexShader: 'attribute vec4 sf; uniform float k; varying float s; varying vec2 u; varying vec3 n; void main() { s = sf.x * 2.; u = uv * k; n = normal; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: `uniform sampler2D map; varying float s; varying vec2 u; varying vec3 n; void main() { vec4 c = texture2D(map, u); ${leaf ? 'if (c.a * 1.15 < .08 + .84 * fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(.06711056, .00583715))))) discard; c.rgb *= mix(.55, 1., s);' : 'c.rgb *= s;'} gl_FragColor = vec4(${nrm ? 'normalize(n) * .5 + .5' : 'sqrt(c.rgb)'}, 1.); }` });
    const cam = new THREE.OrthographicCamera(-1, 1, 1, 0, -60, 60), sc2 = new THREE.Scene(), old = renderer.getRenderTarget(), oc = renderer.getClearColor(new THREE.Color()), oa = renderer.getClearAlpha(), ac = renderer.autoClear; renderer.autoClear = false;
    for (const [rt, nrm] of [[atC, 0], [atN, 1]]) {
      renderer.setRenderTarget(rt); renderer.setClearColor(nrm ? 0x80ff80 : 0x5a5038, 0); rt.scissorTest = false; rt.viewport.set(0, 0, rt.width, rt.height); renderer.setRenderTarget(rt); renderer.clear();
      shapes.forEach((o, i) => { const t = o.t; o.hw = Math.max(t.width, t.height / 4) ; cam.left = -o.hw; cam.right = o.hw; cam.top = t.height; cam.bottom = -.35; cam.updateProjectionMatrix(); sc2.clear(); for (const [g, m] of [[t.near.bark, bake(0, nrm, T['bark-' + t.bark])], [t.near.leaf, bake(1, nrm, T.foliage)]]) if (g) { const q = new THREE.Mesh(g, m); q.scale.setScalar(g.userData.S); q.frustumCulled = false; sc2.add(q) } rt.viewport.set((i % AC) * CW + 1, Math.floor(i / AC) * CH + 1, CW - 2, CH - 2); renderer.setRenderTarget(rt); renderer.render(sc2, cam) });
    }
    renderer.setRenderTarget(old); renderer.setClearColor(oc, oa); renderer.autoClear = ac;
  }
  const flatGeo = pack(geo([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], [0, 0, 1, 0, 1, 1, 0, 1], [1, 1, 1, 1], [0, 0, 0, 0], [0, 1, 2, 0, 2, 3]), 1, 1);
  const sizes = shapes.map(o => new THREE.Vector3(o.hw, o.t.height, o.t.bark === 'pine' ? 1 : 0));
  const flatMat = patch(new THREE.MeshLambertMaterial({ alphaToCoverage: true }), {
    key: 'flat', lod: 'flat', inst: true, self: 'vI.w', uniforms: { tC: { value: atC.texture }, tN: { value: atN.texture }, uSize: { value: sizes } },
    vhead: `uniform vec3 uSize[${shapes.length}]; uniform vec3 uEye; varying vec2 vC; varying vec3 vR, vF; varying vec2 vK;\n`, vnormal: 'vec3 objectNormal = vec3(0., 1., 0.);',
    vert: `vShade = 1.; vI = iB; vBand = bands(iA.xyz, uEye); int slot = int(iB.z); vK = vec2(uSize[slot].z, (fract(iB.z) - .02) / .96); vec2 sz = uSize[slot].xy * iA.w; vec3 fw = normalize(vec3(uEye.x - iA.x, 0., uEye.z - iA.z)), rt = vec3(fw.z, 0., -fw.x); vR = rt; vF = fw; float flip = iB.x > 3.14159 ? -1. : 1.; vec3 transformed = iA.xyz + rt * position.x * sz.x + vec3(0., position.y * (sz.y + .35 * iA.w) - .35 * iA.w, 0.);
      vC = (vec2(mod(float(slot), ${AC}.), floor(float(slot) / ${AC}.)) + vec2(${(1 / CW).toFixed(5)}, ${(1 / CH).toFixed(5)}) + vec2(uv.x * flip + (flip < 0. ? 1. : 0.), uv.y) * vec2(${(1 - 2 / CW).toFixed(5)}, ${(1 - 2 / CH).toFixed(5)})) / vec2(${AC}., ${AR}.);`,
    head: 'uniform sampler2D tC, tN; varying vec2 vC, vK; varying vec3 vR, vF;\n',
    map: `vec4 pic = texture2D(tC, vC); { vec2 tx = vC * vec2(${AC * CW}., ${AR * CH}.); float lod = max(0., .5 * log2(max(dot(dFdx(tx), dFdx(tx)), dot(dFdy(tx), dFdy(tx))))); float al = mix(clamp((pic.a - .4) / max(fwidth(pic.a), .15) + .5, 0., 1.), smoothstep(.06, .72, pic.a), clamp(lod, 0., 1.)); if (al < .10) discard; diffuseColor.a = al; } pic.rgb /= max(pic.a, .3); diffuseColor.rgb = season(pic.rgb * pic.rgb, vK.y, vK.x) * (.84 + .32 * vI.y);`,
    normal: 'vec3 pn = texture2D(tN, vC).xyz * 2. - 1.; normal = normalize((viewMatrix * vec4(vR * pn.x * (vI.x > 3.14159 ? -1. : 1.) + vec3(0., pn.y, 0.) + vF * pn.z, 0.)).xyz);',
  });
  const flats = new Batch(flatGeo, flatMat, 9000, living); flats.mesh.receiveShadow = false; flats.mesh.renderOrder = 8;
  onProgress(.9, 'Laying down leaves'); await breathe();

  // ---------- low plants and loose leaves, made in 8 m tiles as you reach them ----------
  const tuftGeo = (() => { const P = [], N = [], UV = [], F = [], I = []; for (let k = 0; k < 3; k++) { const a = k * 1.0472 + .2, c = Math.cos(a), s = Math.sin(a), b = P.length / 3; for (const [i, j] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { P.push(c * (i - .5) - s * j * .12, j, s * (i - .5) + c * j * .12); N.push(-s * .35, 1, c * .35); UV.push(i, j); F.push(j) } I.push(b, b + 1, b + 2, b, b + 2, b + 3) } return pack(geo(P, N, UV, F.map(f => .45 + .55 * f), F, I), 1, 1) })();
  const fernGeo = (() => { const P = [], N = [], UV = [], F = [], I = [], sg = 3; for (let k = 0; k < 7; k++) { const a = k * .8976 + (k % 2) * .25, c = Math.cos(a), s = Math.sin(a), L = .8 + .3 * ((k * 7 % 5) / 5), up = .75 + .35 * ((k * 3 % 4) / 4); for (let i = 0; i <= sg; i++) { const t = i / sg, o = L * t * (.55 + .4 * t), y = L * (up * t - .72 * t * t), w = .19; for (const e of [-1, 1]) { P.push(c * o - s * w * e, y + .03 - .03 * t, s * o + c * w * e); N.push(c * .4 * t, 1, s * .4 * t); UV.push(.5 + e * .28, t); F.push(t * .6) } if (i) { const b = P.length / 3 - 4; I.push(b, b + 1, b + 2, b + 2, b + 1, b + 3) } } } return pack(geo(P.map(v => v * .8), N, UV, F.map(f => .5 + .8 * f), F, I), 1, 1) })();
  const loose = (() => { const P = [], N = [], UV = [], I = []; for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) { const u = i / 2 - .5, v = j - .5; P.push(u, .22 * Math.abs(u) * 2 * .6 + .06, v * .9); N.push(-u * .8, 1, 0); UV.push(i / 2, j) } for (let i = 0; i < 2; i++) { const a = i * 2; I.push(a, a + 1, a + 2, a + 2, a + 1, a + 3) } return pack(geo(P, N, UV, P.map(() => 1).slice(0, 6), null, I), 1, 1) })();
  const coverO = { inst: true, leaf: true, soak: '.35', self: 'vI.w', vhead: 'uniform float uCoverR; uniform vec3 uEye; attribute vec2 dummy;\n'.replace(' attribute vec2 dummy;', ''), color: 'diffuseColor.rgb *= (.72 + .5 * vI.y) * mix(.5, 1., vShade) * (1. + .55 * step(13.5, vI.z) * step(vI.z, 14.5));' };
  const fade = 'float gone = 1. - smoothstep(uCoverR * .72, uCoverR, distance(iA.xz, uEye.xz)); gone *= smoothstep(.55, 1.5, distance(iA.xz, uEye.xz) + max(0., uEye.y - iA.y - 2.2));';
  const tuftMat = patch(new THREE.MeshLambertMaterial({ map: T.foliage, side: THREE.DoubleSide, alphaToCoverage: true }), { ...coverO, key: 'tuft', vert: `vShade = shade; vI = iB; ${fade} float wheat = step(13.5, iB.z) * step(iB.z, 14.5); float wide = 1. + wheat * .9 - .42 * step(10.5, iB.z) * step(iB.z, 11.5); vec3 lp = position * iA.w * vec3(wide, gone, wide); vec3 transformed = turnY(lp, iB.x) + iA.xyz; transformed += breeze(lp, iA.xyz, flex * iA.w) + aside(lp, iA.xyz); { float h = lp.y * lp.y * (.10 + .16 * wheat), g = front(iA.xz) * max(uWind - .5, 0.); transformed.xz += uGale * h * g * 1.6; transformed.y -= h * g * .35; } vMapUv = (vec2(mod(iB.z, 4.), 3. - floor(iB.z / 4.)) + .004 + uv * .992) / 4.;` });
  const looseMat = patch(new THREE.MeshLambertMaterial({ map: T.foliage, side: THREE.DoubleSide, alphaToCoverage: true }), { ...coverO, key: 'loose', vert: `vShade = 1.; vI = iB; ${fade} vec3 lp = position * iA.w * gone; vec3 transformed = turnY(lp, iB.x) + iA.xyz; { float k = floor(iB.z + .5); vMapUv = (vec2(3., 3.) + (vec2(mod(k, 2.), 1. - floor(k / 2.)) + uv) * .5) / 4.; }` });
  // small things on the ground, one instanced shape each: sticks, pine cones, pebbles, mushrooms. What a copy is comes from its place in the tile, and shade by grain and layer from the shared noise
  const join = parts => { const P = [], N = [], X = [], S = [], I = []; for (const [g, s] of parts) { const b = P.length / 3, p = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv; for (let i = 0; i < p.count; i++) { P.push(p.getX(i), p.getY(i), p.getZ(i)); N.push(n.getX(i), n.getY(i), n.getZ(i)); X.push(u.getX(i), u.getY(i)); S.push(typeof s === 'function' ? s(p.getX(i), p.getY(i), p.getZ(i)) : s) } for (const q of g.index.array) I.push(q + b) } return pack(geo(P, N, X, S, null, I), 1, 1) };
  const rod = (x0, y0, z0, x1, y1, z1, r0, r1, k = 5) => { const a = new THREE.Vector3(x0, y0, z0), d = new THREE.Vector3(x1, y1, z1).sub(a), g = new THREE.CylinderGeometry(r1, r0, d.length(), k, 1, true); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize())); g.translate(x0 + d.x / 2, y0 + d.y / 2, z0 + d.z / 2); return g };
  const lathe = (pts, k) => new THREE.LatheGeometry(pts.map(q => new THREE.Vector2(...q)), k), bitGeo = {
    sticks: join([[rod(-.5, .012, 0, .02, .030, .035, .026, .021), 1], [rod(.02, .030, .035, .5, .016, -.03, .021, .010), 1], [rod(.06, .028, .03, .30, .075, .17, .013, .006, 4), 1], [rod(-.16, .024, .02, -.02, .05, -.13, .012, .005, 4), 1]]),
    cones: join([[(() => { const g = lathe([[0, -.5], [.38, -.28], [.29, -.17], [.43, -.06], [.29, .06], [.33, .18], [0, .5]], 7), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const r = Math.hypot(p.getX(i), p.getZ(i)), a = Math.atan2(p.getZ(i), p.getX(i)), k = 1 + .16 * Math.sin(a * 5 + p.getY(i) * 26); p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k) } g.computeVertexNormals(); g.rotateZ(1.45); g.translate(0, .36, 0); return g })(), (x, y, z) => .35 + 1.0 * Math.min(1, Math.hypot(y - .36, z) / .42)]]),
    pebbles: join([[(() => { const g = new THREE.SphereGeometry(.5, 7, 5), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + .13 * Math.sin(x * 9 + z * 5) + .10 * Math.sin(z * 11 - y * 7); p.setXYZ(i, x * k * 1.15, y * k * .62 + .12, z * k * .9) } g.computeVertexNormals(); return g })(), 1]]),
    caps: join([[lathe([[.10, 0], [.085, .30], [.10, .62]], 5), 1.5], [lathe([[0, .60], [.44, .57], [.47, .64], [.33, .81], [0, .91]], 8), (x, y) => y > .62 ? 1 : .55]]),
  };
  const bitMat = patch(new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), { ...coverO, leaf: false, key: 'bits', rough: '.8', soak: '.6', head: 'uniform sampler2D uNoise;\n', vert: `vShade = shade; vI = iB; ${fade.replaceAll('uCoverR', '(uCoverR * .62)').replace('uniform', '')} vec3 lp = position * iA.w * gone; vec3 transformed = turnY(lp, iB.x) + iA.xyz;`,
    color: `{ vec3 q = texture2D(uNoise, vW.xz * 2.7 + vW.y * 3.1).rgb, f = texture2D(uNoise, vW.xz * 11. + vW.y * 7.).rgb; float k = vI.z, r = vI.y; vec3 c = k < .5 ? mix(vec3(.15, .105, .075), vec3(.40, .36, .31), smoothstep(.35, .7, q.r)) * (.6 + .8 * f.g) : k < 1.5 ? vec3(.27, .165, .09) * vShade * (.75 + .5 * f.r) : k < 2.5 ? mix(vec3(.38, .27, .19), vec3(.42, .39, .34), r) * (.55 + .5 * q.g + .4 * f.r) : (r < .35 ? vec3(.62, .52, .38) : r < .7 ? vec3(.50, .27, .11) : vec3(.70, .66, .58)) * vShade * (.8 + .4 * f.g); diffuseColor.rgb = c * (k < 2.5 ? .42 : .55); }` });
  const BITS = ['sticks', 'cones', 'pebbles', 'caps'], bits = BITS.map((k, i) => { const b = new Batch(bitGeo[k], bitMat, [900, 500, 900, 400][i], living); b.mesh.renderOrder = 3; return b });
  const cap = quality === 'phone' ? 13000 : 22000, tufts = new Batch(tuftGeo, tuftMat, cap, living), ferns = new Batch(fernGeo, tuftMat, 2500, living), leaves = new Batch(loose, looseMat, cap, living); ferns.mesh.renderOrder = 2; tufts.mesh.renderOrder = 2; leaves.mesh.renderOrder = 6;
  const KIN = ['tufts', 'ferns', 'leaves', ...BITS], TILE = 8, tiles = new Map(), rich = quality === 'phone' ? .75 : 1.15;
  function tile(i, j) {
    const key = i * 4096 + j; let t = tiles.get(key); if (t) return t; t = { tufts: [], ferns: [], leaves: [], sticks: [], cones: [], pebbles: [], caps: [] }; const r = rng((Math.imul(i, 73856093) ^ Math.imul(j, 19349663)) >>> 0), put = (x, z, s, c, sink = .04) => { const y = map.heightAt(x, z); t[c === CELL.fern ? 'ferns' : 'tufts'].push(x, y - sink, z, c === CELL.fern ? s * 1.25 : s, r() * 6.283, r(), c, y) };
    const mx = (i + .5) * TILE, mz = (j + .5) * TILE; if (Math.abs(mx) > EDGE - 6 || Math.abs(mz) > EDGE - 6) return finish(t);
    const field = map.edgeOf(mx, mz) > -4; for (let n = 0; n < (field ? 900 : 620) * rich; n++) {
      const x = (i + r()) * TILE, z = (j + r()) * TILE, q = r(), e = map.edgeOf(x, z), rd = map.roadD(x, z), td = map.trailD(x, z), cd = map.creekD(x, z);
      if (e > -.4) { if (noise(x * .3, z * .3, 71) > -.7) put(x, z, (.17 + r() * .17) * (r() < .08 ? 1.4 : 1), r() < .93 ? CELL.wheat : CELL.fern, .05); continue }
      const yard = map.campD(x, z); if (cd < 3.2 || yard < 1 && r() < .3 - yard * .09) continue; const zone = map.zoneAt(x, z), track = rd < 2.2 || td < .5 || yard < -1;
      if (!track) {
        if (e > -5 && q < .06) { put(x, z, .7 + r() * .6, r() < .75 ? CELL.sedge : CELL.briar); continue }                                        // broomsedge and briars along the field edge
        if (zone === 'bedding') { if (q < .16) { put(x, z, .7 + r() * .75, r() < .66 ? CELL.sedge : r() < .75 ? CELL.briar : CELL.twigA); continue } }
        else if (cd < 15 && noise(x * .045, z * .045, 72) > .16 && td > 1.7) { if (q < .15) { put(x, z, 1.3 + r() * 1.2, CELL.cane); continue } }                     // canebrake
        else if (rd < 5.5 && q < .035) { put(x, z, .45 + r() * .5, r() < .7 ? CELL.sedge : CELL.briar); continue }
        else { const f = noise(x * .09, z * .09, 73); if (q < .010 + .02 * Math.max(0, f)) { const a = r(), wet = cd < 60; put(x, z, a < .5 ? .38 + r() * .3 : .55 + r() * .75, a < (wet ? .55 : .25) ? CELL.fern : a < .52 ? CELL.briar : a < .74 ? CELL.twigA : a < .9 ? CELL.twigB : CELL.sedge); continue } }
      } else if (rd < .35 && q < .10) { put(x, z, .14 + r() * .16, CELL.wheat); continue }
      if (q > (track ? .93 : zone === 'pines' ? .85 : .42)) { const y = map.heightAt(x, z); t.leaves.push(x, y + .005, z, .085 + r() * .075, r() * 6.283, r(), Math.floor(r() * 4), y) }
    }
    if (map.edgeOf(mx, mz) < -3) {
      const zone = map.zoneAt(mx, mz), cd = map.creekD(mx, mz), some = (k, n, f) => { n = Math.floor(n * rich + r()); for (let q = 0; q < n; q++) { const x = (i + r()) * TILE, z = (j + r()) * TILE; if (map.campD(x, z) < 0 || k !== 2 && map.creekD(x, z) < 3 || k !== 2 && map.roadD(x, z) < 1.6) continue; f(x, z, (s, lift = 0, a = r() * 6.283) => { const y = map.heightAt(x, z); t[BITS[k]].push(x, y + lift, z, s, a, r(), k, y) }) } };
      some(0, 9, (x, z, put) => put(.35 + r() ** 2 * 1.1, .012)); if (zone === 'pines' || r() < .45) some(1, zone === 'pines' ? 15 : 5, (x, z, put) => put(.09 + r() * .06, .004)); some(2, cd < 10 ? 40 : r() < .3 ? 7 : 1, (x, z, put) => put(.03 + r() ** 2 * .13, -.006)); if (r() < .16) { const cx = (i + r()) * TILE, cz = (j + r()) * TILE; for (let q = 3 + r() * 9; q > 0; q--) { const x = cx + (r() - .5) * .7, z = cz + (r() - .5) * .7; if (map.creekD(x, z) < 3 || map.roadD(x, z) < 1.6 || map.campD(x, z) < 0) continue; const y = map.heightAt(x, z); t.caps.push(x, y - .004, z, .07 + r() * .09, r() * 6.283, r() * .1 + (Math.floor(cx * 7) & 1 ? .2 : .55), 3, y) } }
    }
    return finish(t);
    function finish(t) { let lo = 1e9, hi = -1e9; for (const k of KIN) { const s = t[k], n = s.length / 8, A = new Float32Array(n * 4), B = new Float32Array(n * 4); for (let i = 0; i < n; i++) for (let q = 0; q < 4; q++) { A[i * 4 + q] = s[i * 8 + q]; B[i * 4 + q] = s[i * 8 + 4 + q] } for (let i = 1; i < n * 4; i += 4) { lo = Math.min(lo, A[i]); hi = Math.max(hi, A[i]) } t[k] = { A, B, n } } t.x = mx; t.z = mz; t.y = lo < 1e9 ? (lo + hi) / 2 + .6 : 0; t.r = TILE * .72 + (lo < 1e9 ? (hi - lo) / 2 : 0) + .8; t.field = map.edgeOf(mx, mz) > -6; if (tiles.size > 420) tiles.delete(tiles.keys().next().value); tiles.set(key, t); return t }
  }
  // copy the tiles in view, nearest first. New ground is planted a few tiles a frame, so nothing stutters; `all` plants everything at once after a jump.
  const lay = (b, s, k) => { const n = Math.min(b.cap - b.n, Math.floor(s.n * k)); if (n > 0) { b.a.array.set(n === s.n ? s.A : s.A.subarray(0, n * 4), b.n * 4); b.b.array.set(n === s.n ? s.B : s.B.subarray(0, n * 4), b.n * 4); b.n += n } };
  let coverAt = null; function cover(cam, all) {
    const e = cam.position; if (coverAt && !coverAt.short && coverAt.v === view.n) return; const reach = Q.cover / zoom, ti = Math.floor(e.x / TILE), tj = Math.floor(e.z / TILE), R = Math.ceil(reach / TILE), near = []; U.uCoverR.value = reach; let left = all ? 999 : 3; coverAt = { v: view.n, short: false };
    for (let i = -R; i <= R; i++) for (let j = -R; j <= R; j++) { const mx = (ti + i + .5) * TILE, mz = (tj + j + .5) * TILE, d = Math.hypot(Math.max(0, Math.abs(mx - e.x) - 4), Math.max(0, Math.abs(mz - e.z) - 4)); if (d < reach && view.ball(mx, map.heightAt(mx, mz) + .6, mz, 8)) near.push([d, ti + i, tj + j]) } near.sort((a, b) => a[0] - b[0]);
    tufts.clear(); ferns.clear(); leaves.clear(); for (const b of bits) b.clear();
    for (const [d, i, j] of near) { const have = tiles.get(i * 4096 + j); if (!have && left-- <= 0) { coverAt.short = true; continue } const t = have || tile(i, j); if (!view.ball(t.x, t.y, t.z, t.r)) continue; const thin = t.field ? (d * zoom < 3 ? 1 : d * zoom < 12 ? .55 : .28) : 1; lay(tufts, t.tufts, thin); lay(ferns, t.ferns, thin); lay(leaves, t.leaves, d * zoom > 17 ? .7 : 1); if (d * zoom < 11) for (let q = 0; q < 4; q++) lay(bits[q], t[BITS[q]], 1) }
    tufts.done(); ferns.done(); leaves.done(); for (const b of bits) b.done();
  }

  // ---------- fixed things: logs, rocks, rubs, stands ----------
  const rockSets = [];
  const solid = (tex, key, extra = {}, o = {}) => patch(new THREE.MeshLambertMaterial({ map: tex, ...extra }), { key: 'solid' + key, rough: '.82', ...o }), casters = [], solids = [];
  const still = (g, m, { shadow = true, at = null, what = 'wood', reach = 0 } = {}) => { const o = new THREE.Mesh(g, m), S = g.userData.S || 1; o.scale.setScalar(S); if (at) at(o, S); o.updateMatrix(); o.matrixAutoUpdate = false; if (!g.boundingSphere) g.computeBoundingSphere(); o.receiveShadow = true; group.add(o); o.updateMatrixWorld(true); o.userData = { what, reach }; if (reach) reached.push(o); if (shadow) casters.push(o); solids.push(o); return o }, reached = [];
  // cut ends of logs: growth rings, a dark heart, drying cracks and a rim of bark
  const RINGS = 'uniform sampler2D uNoise; vec2 gN; float gR;\n', ringMat = (key, tone, old = 0) => solid(T.planks, 'rings' + key, {}, { head: RINGS, map: `{ vec2 q = (vMapUv / 32. - .5) * 2.6; float d = length(q), a = atan(q.y, q.x); vec3 n = texture2D(uNoise, q * .23 + .1).rgb; float w = d * 21. + n.g * 5. + sin(a * 3.) * .5, f = fwidth(w), ring = mix(.5, .5 + .5 * sin(w * 6.2832), smoothstep(.9, .25, f)); float crack = smoothstep(.035, .0, abs(fract(a * 1.1 + n.r * .6) - .5) * (.3 + d)) * smoothstep(.05, .3, d) * step(.45, fract(floor(a * 1.1 + n.r * .6) * .37 + .2)); vec3 c = vec3(${tone}) * (.74 + .34 * ring) * mix(.62, 1.05, smoothstep(.1, .55, d)); c *= 1. - .75 * crack; c = mix(c, vec3(.075, .055, .04), smoothstep(.90, 1.0, d)); c = mix(c, vec3(dot(c, vec3(.33))) * vec3(.78, .80, .80), ${old.toFixed(2)} * (.6 + .6 * n.b)); diffuseColor.rgb = c * (.8 + .4 * n.r); }` });
  const MOSSY = `{ vec3 n = worldN(vNormal), q = texture2D(uNoise, vW.xz * .41 + vW.y * .57).rgb; float m = smoothstep(.25, .85, n.y + (q.g - .5) * 1.5) * smoothstep(.36, .60, q.r); vec3 f = texture2D(uNoise, vW.xz * 1.9 + vW.y * 1.3).rgb; m *= smoothstep(.30, .56, f.g * .6 + q.r * .45); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.066, .088, .022) * (.4 + 1.9 * dot(diffuseColor.rgb, vec3(.7)) + .6 * f.b), m * MOSS); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.30, .32, .25) * (.4 + 1.3 * dot(diffuseColor.rgb, vec3(.9))), smoothstep(.60, .70, q.b * .45 + f.r * .6) * .3); }`, mossy = k => ({ head: 'uniform sampler2D uNoise;\n', color: MOSSY.replace('MOSS', k.toFixed(2)) });
  {
    // four ways a fallen log ages: bark still on, mossed over, gray and stripped, half rotted
    const skins = [solid(T['bark-oak'], 'log0', { normalMap: T['bark-oak-n'], color: 0xc4bcae }, mossy(.55)), solid(T['bark-hickory'], 'log1', { normalMap: T['bark-hickory-n'], color: 0xb0a596 }, mossy(1)), solid(T['bark-beech'], 'log2', { color: 0xd8d0c4 }, mossy(.25)), solid(T['bark-pine'], 'log3', { normalMap: T['bark-pine-n'], color: 0x9c8a7a }, mossy(.85))], ends = [ringMat('a', '.42, .30, .18', .5), ringMat('b', '.30, .20, .11', .75)];
    map.logs.forEach((l, i) => { const v = l.bridge ? 1 : (i * 7 + 3) % 4, k = Math.floor(hash(i, 3, 91) * 4), at = o => { const S = o.geometry.userData.S; o.position.set(l.x, l.y, l.z); o.rotation.set(0, -l.a, l.pitch, 'YZX'); o.scale.set(l.len * S, l.r * S, l.r * S) };
      const near = still(M.camp[`log/${v}/bark`], skins[k], { at, what: 'bark', reach: 130 }), end = still(M.camp[`log/${v}/rings`], ends[i % 2], { at, what: 'wood', reach: 55 }), far = M.camp[`log/${v}/far`]; near.userData.lod = [near.geometry, far, 26]; near.userData.scales = [near.scale.clone(), new THREE.Vector3(l.len, l.r, l.r).multiplyScalar(far.userData.S)]; near.userData.hit = near.geometry });
    // rocks: five shapes at three levels, laid down as instances. Sandstone, ironstone or pale; bedded, mossed on top, dark where the creek wets them
    const rockMat = patch(new THREE.MeshLambertMaterial({ map: T.rock }), { key: 'rocks', rough: 'mix(.78, .45, smoothstep(.22, .02, vW.y - vI.z))', soak: '.6', gloss: '.8', inst: true, self: 'vI.w', head: 'uniform sampler2D uNoise;\n', color: `{ vec3 n = worldN(vNormal), q = texture2D(uNoise, vW.xz * .31 + vW.y * .2).rgb; float k = vI.y, bed = vW.y * 9. + q.g * 2.4, h = fract(sin(floor(bed) * 37.7) * 437.3), e = min(fract(bed), 1. - fract(bed)); vec3 t = k < .5 ? vec3(1.12, .96, .76) : k < .75 ? vec3(.92, .62, .44) : vec3(1.02, 1.04, 1.02); diffuseColor.rgb *= t * (.66 + .5 * h) * mix(.72, 1., smoothstep(0., .14, e));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.40, .42, .33) * (.5 + dot(diffuseColor.rgb, vec3(.8))), smoothstep(.64, .70, q.b) * .55); float m = smoothstep(.30, .85, n.y + (q.r - .5) * 1.6) * smoothstep(.3, .55, fract(k * 13.7) + q.g - .35); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.065, .10, .020) * (.5 + 1.9 * dot(diffuseColor.rgb, vec3(.6))), m * .85); diffuseColor.rgb *= mix(1., .38, smoothstep(.22, .02, vW.y - vI.z)); }` });
    for (let v = 0; v < 5; v++) { const o = { cast: new Batch(M.camp[`rock/${v}/mid`], cm[0], 200, castScene), lods: ['near', 'mid', 'far'].map(m => new Batch(M.camp[`rock/${v}/${m}`], rockMat, 400, living)) }; rockSets.push(o) }
    map.rocks.forEach((q, i) => { q.v = q.v ?? Math.floor(hash(i, 7, 92) * 5); q.k = q.k ?? hash(i, 9, 93); q.wet = map.waterAt(q.x, q.z) !== null || map.creekD(q.x, q.z) < 4 ? map.bed(q.z) + .34 : -99; q.gy = map.heightAt(q.x, q.z) });
    const rubMat = solid(T.planks, 'rub', { color: 0xffd9a0 }), rubs = map.rubs.map(t => { const g = new THREE.CylinderGeometry(t.r * .98 + .006, t.r * 1.02 + .007, .55, 7, 1, true); g.translate(t.x, t.y + .62, t.z); const u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i), (.15 + .7 * u.getY(i)) / 6); return g }); for (const g of rubs) still(pack(g, 32), rubMat, { shadow: false, reach: 60 });
  }
  {
    const metal = [], box = (o, w, h, d, x, y, z) => { const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, z); o.push(g) }, [h, l] = map.stands;
    const yaw = Math.atan2(h.look[0] - h.x, h.look[1] - h.z), at = o => { o.position.set(h.x, map.heightAt(h.x, h.z), h.z); o.rotation.y = yaw }, gray = { head: 'uniform sampler2D uNoise;\n', color: '{ vec3 q = texture2D(uNoise, vec2(vW.x + vW.z, vW.y * .3) * .4).rgb; diffuseColor.rgb *= .72 + .6 * q.g; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.07, .09, .035), smoothstep(.58, .72, q.r) * .5); }' };
    still(M.camp['house/walls'], solid(T.planks, 'house', { color: 0xc4bfb2 }, gray), { at, reach: 260 }); still(M.camp['house/cuts'], solid(T.planks, 'house', { color: 0xe6d3b0 }, gray), { at, reach: 120 }); still(M.camp['house/roof'], solid(null, 'roof', { color: 0x59635a, side: THREE.DoubleSide }), { at, reach: 260, what: 'metal' });
    { const y0 = map.heightAt(l.x, l.z), f = y0 + l.floor, m = metal; for (const s of [-1, 1]) box(m, .045, l.floor, .045, s * .22, y0 + l.floor / 2, .52); for (let k = 1; k < 15; k++) box(m, .44, .03, .03, 0, y0 + k * .31, .52); box(m, .62, .04, .62, 0, f, .2); box(m, .55, .06, .3, 0, f + .46, -.12); box(m, .55, .42, .05, 0, f + .72, -.28); for (const s of [-1, 1]) { box(m, .04, .5, .04, s * .29, f + .24, -.1); box(m, .04, .04, .55, s * .29, f + .7, .1); box(m, .035, .035, 1.2, s * .2, y0 + 2.3, -.05) } box(m, .62, .03, .03, 0, f + .74, .5);
      const P = [], N = [], X = [], I = []; for (const g of m) { const b = P.length / 3; P.push(...g.attributes.position.array); N.push(...g.attributes.normal.array); X.push(...g.attributes.uv.array); I.push(...[...g.index.array].map(i => i + b)) } still(geo(P, N, X, P.slice(0, P.length / 3).map(() => 1), null, I), solid(null, 'metal', { color: 0x2c3128 }), { at: o => { o.position.set(l.x, 0, l.z); o.rotation.y = Math.atan2(l.look[0] - l.x, l.look[1] - l.z) }, reach: 200, what: 'metal' }) }
  }
  const camp = createCamp({ map, group, M: M.camp, T, U, still, solid, ringMat, patch, mossy, FRAG_COMMON });

  // ---------- creek ----------
  {
    const P = [], D = [], I = [], n = 360, m = 12; for (let j = 0; j <= n; j++) { const z = -EDGE + j / n * MAPSIZE; for (let i = 0; i <= m; i++) { const x = creekX(z) + (i / m - .5) * 13, y = map.bed(z) + .34; P.push(x, y, z); D.push(y - map.heightAt(x, z)); if (i && j) { const b = j * (m + 1) + i; I.push(b - 1, b, b - m - 2, b, b - m - 1, b - m - 2) } } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3)); g.setAttribute('deep', new THREE.BufferAttribute(new Float32Array(D), 1)); g.setIndex(I);
    // Light dies with depth: each color is absorbed at its own rate along the bent path down to the bed and back up (Beer and Lambert's law), so the
    // shallows are clear, the pools go tea-brown and the deepest water is nearly black. Two draws: the first multiplies what is already on screen by the
    // light that gets through (with caustics), the second adds what the silt scatters, the sky's reflection, foam and glints.
    const W_COMMON = FRAG_COMMON.replace('varying vec3 vW;', 'varying vec3 vW; varying float d; uniform sampler2D uNoise, uSkyA; uniform vec4 uRings[5];') + /* glsl */`
      vec2 slope(vec2 p) { float s = 1. - .55 * smoothstep(.10, .5, d); vec2 f = vec2(.05 * sin(p.y * .4), 1.), sum = vec2(0.); for (int k = 0; k < 2; k++) { float ph = fract(uTime * .22 + float(k) * .5), w = 1. - abs(ph * 2. - 1.); vec2 o = f * (ph - .5) * 2.1 * s + float(k) * .37; vec3 a = texture2D(uNoise, (p - o) * vec2(.27, .16)).rgb, b = texture2D(uNoise, (p - o * 1.25) * vec2(.63, .42) + .3).rgb; sum += w * ((a.rg - .5) * .16 + (b.gb - .5) * .11) * (.7 + .7 * s); }
        for (int i = 0; i < 5; i++) { vec2 e = p - uRings[i].xy; float l = length(e), t = uTime - uRings[i].z, r = t * .85; if (t > 0. && t < 3.) sum += e / max(l, .02) * sin((l - r) * 22.) * exp(-abs(l - r) * 5.) * exp(-t * 1.4) * uRings[i].w * .55; }
        if (uRain > .02) { for (int k = 0; k < 2; k++) { vec2 q = p * (3.1 + float(k) * 1.7) + float(k) * 9.1, i = floor(q); vec2 h = fract(sin(vec2(dot(i, vec2(127.1, 311.7)), dot(i, vec2(269.5, 183.3)))) * 43758.5); float tt = uTime * 1.1 + h.x * 9.; vec2 e = fract(q) - .3 - .4 * fract(h * 7.3 + floor(tt) * .37); float l = length(e), t = fract(tt), r = t * .42; sum += e / max(l, .02) * sin((l - r) * 55.) * smoothstep(.09, 0., abs(l - r)) * (1. - t) * .22 * step(h.y, uRain); } } return sum; }
      const vec3 SIG = vec3(1.55, 2.35, 4.6);      // how fast red, green and blue are lost, per metre: creek water stained by leaves
      vec3 through(vec3 v, vec3 n, out float path) { float c = max(dot(v, n), .0), ct = sqrt(1. - (1. - c * c) / 1.777); path = max(d, 0.) * (1. / ct + 1. / max(sqrt(1. - (1. - uSun.y * uSun.y) / 1.777), .4)) ; return exp(-SIG * path * 1.25); }
      float fres(float c) { return .02 + .98 * pow(1. - max(c, 0.), 5.); }
      float web(vec2 p, float t) { vec2 q = p; float c = 1.; for (int n = 0; n < 3; n++) { float k = t * (1. - 3.5 / float(n + 1)); q = p + vec2(cos(k - q.x) + sin(k + q.y), sin(k - q.y) + cos(k + q.x)); c += 1. / length(vec2(p.x / (sin(q.x + k) / .006), p.y / (cos(q.y + k) / .006))); } c = 1.17 - pow(c / 3., 1.4); return pow(abs(c), 8.); }\n`;
    const wv = 'attribute float deep; varying float d; varying vec3 vW; void main() { d = deep; vW = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }', wu = { ...U, uZen: { value: new THREE.Color() } };
    const clearM = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor, uniforms: wu, vertexShader: wv, fragmentShader: W_COMMON + `void main() { if (d < -.02) discard; vec2 s = slope(vW.xz); vec3 n = normalize(vec3(-s.x, 1., -s.y)), v = normalize(uEye - vW); float path; vec3 T = through(v, n, path); float in1 = smoothstep(-.02, .035, d), away = smoothstep(40., 14., distance(uEye, vW)); vec2 sb = bakedShade(vW, vW.y); float c = away > .01 ? web(mod((vW.xz + s * 1.5 - v.xz * d * .6) * 5.5, 6.2832) - 250., uTime * .55) : .25; T *= 1. + (c - .22) * 1.3 * away * sb.r * smoothstep(.02, .16, d) * exp(-d * 1.2); gl_FragColor = vec4(mix(vec3(1.), T * (1. - fres(dot(n, v))) * mix(1., .80, smoothstep(0., .03, d)), in1), 1.); }` });
    const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, uniforms: wu, vertexShader: wv, fragmentShader: W_COMMON.replace('uniform vec4 uRings', 'uniform vec3 uZen; uniform vec4 uRings') + /* glsl */`void main() { if (d < -.02) discard;
        vec2 p = vW.xz, sl = slope(p); vec3 n = normalize(vec3(-sl.x, 1., -sl.y)), v = normalize(uEye - vW), q = reflect(-v, n); q.y = abs(q.y); vec2 s = bakedShade(vW, vW.y); float path; vec3 T = through(v, n, path); float in1 = smoothstep(.0, .06, d), f = fres(dot(n, v));
        // overhead: sky and clouds between dark trunks and crowns
        float trunk = texture2D(uNoise, vec2(atan(q.x, q.z) * 1.9 + p.x * .02, q.y * .06)).g, crown = texture2D(uNoise, q.xz / (q.y + .35) * .55 + p * .012).g, open = smoothstep(.16, .74, q.y + (crown - .5) * .85) * smoothstep(.36, .46, trunk + q.y * .35); vec4 cl = texture2D(uSkyA, q.xz / (1. + q.y) * .5 + .5); vec3 sky = mix(uHaze, uZen, pow(clamp(q.y, 0., 1.), .62)); sky = sky * (1. - cl.a) + cl.rgb + uFlash; vec3 wood = vec3(.10, .085, .055) * (.35 * uHaze / max(uHaze.g, .02) * uHaze.g + uHaze + uSunCol * .02);
        vec3 c = mix(wood, sky * 1.1, open) * f; vec3 lit = uSunCol * s.r * .26 + uHaze * 1.25 + uFlash; c += vec3(.105, .070, .030) * lit * (1. - T) * (1. - f); 
        vec3 h = normalize(uSun + v); float nh = max(dot(n, h), 0.); c += uSunCol * s.r * (pow(nh, 900.) * 7. + pow(nh, 140.) * .35);
        float fo = texture2D(uNoise, p * vec2(.9, .45) - vec2(0., uTime * .10)).r * .6 + texture2D(uNoise, p * vec2(2.1, 1.3) - vec2(0., uTime * .16)).g * .4; float edge = smoothstep(.09, .0, d); c += vec3(.55, .52, .45) * lit * .30 * smoothstep(.62, .78, fo + edge * .08) * (.12 + edge * .5) * smoothstep(0., .02, d);
        gl_FragColor = vec4(hazeOver(c, vW) * in1, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        }` });
    const w0 = new THREE.Mesh(g, clearM), w = new THREE.Mesh(g, mat); w0.frustumCulled = w.frustumCulled = false; w0.renderOrder = 19; w0.receiveShadow = false; group.add(w0); w.renderOrder = 20; group.add(w); group.userData.water = mat;
  }

  // ---------- sky and lights ----------
  const skyMat = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: { ...U, uZen: group.userData.water.uniforms.uZen }, vertexShader: 'varying vec3 v; void main() { v = position; vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.); gl_Position = p.xyww; }',
    fragmentShader: `uniform vec3 uSun, uSunCol, uHaze, uHazeSun, uZen, uFlash, uBoltAt; uniform sampler2D uSkyA, uSkyB; uniform float uDark, uSkyMix, uGloom; varying vec3 v; void main() { vec3 d = normalize(v); float h = max(d.y, 0.), g = max(dot(d, uSun), 0.); vec3 c = mix(uHaze, uZen, pow(smoothstep(0., .75, h), .62)); c += uHazeSun * (.55 * pow(g, 5.) * (1. - h) + .5 * pow(g, 32.)); c += uSunCol * (smoothstep(.99975, .99990, g) * 6. + pow(g, 700.) * .8);
      vec2 q = d.xz / (1. + h) * .5 + .5; vec4 k = mix(texture2D(uSkyA, q), texture2D(uSkyB, q), uSkyMix); c = (c * (1. - k.a) + k.rgb) * (1. - .58 * uGloom); float b = max(dot(d, uBoltAt), 0.); c += uFlash * (.12 + k.a * (.30 + 1.5 * pow(b, 9.))); gl_FragColor = vec4(c, 1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    }` });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(10, 24, 16), skyMat); dome.frustumCulled = false; dome.renderOrder = 15; group.add(dome);
  const sun = new THREE.DirectionalLight(0xffffff, 3), sky = new THREE.HemisphereLight(0xffffff, 0x554433, 1), CASTR = quality === 'phone' ? 34 : 46; sun.castShadow = true; sun.shadow.mapSize.set(Q.shadow, Q.shadow); sun.shadow.bias = -.0006; sun.shadow.normalBias = .06; sun.shadow.radius = 2.2; group.add(sun, sun.target, sky); U.uCastR.value = CASTR; Object.assign(sun.shadow.camera, { left: -CASTR, right: CASTR, top: CASTR, bottom: -CASTR, near: 1, far: 260 }); sun.shadow.camera.updateProjectionMatrix();
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.shadowMap.autoUpdate = false;
  const fog = new THREE.FogExp2(0xffffff, .004); let time = null, castAt = null, fineAt = null, zoom = 1, detail = 1;
  const day = { sun: new THREE.Color(), haze: new THREE.Color(), hazeSun: new THREE.Color(), zenith: new THREE.Color(), density: .004, amb: 1, power: 1 }, GRAY = new THREE.Color(), lumOf = c => c.r * .2126 + c.g * .7152 + c.b * .0722; let haze = 1;
  // what the weather does to the light. over: how closed the clouds are, storm: how dark, rain: how thick the air
  function tone({ over = 0, storm = 0, rain = 0, flash = 0 }) {
    const k = (1 - .90 * over) , g = (c, b, m, dim) => { const l = lumOf(b); c.copy(b).lerp(GRAY.setRGB(l * .97, l, l * 1.05), m).multiplyScalar(dim) }; U.uOver.value = over; U.uGloom.value = over * storm; sun.intensity = day.power * k; U.uSunCol.value.copy(day.sun).multiplyScalar(k); U.uHazeSun.value.copy(day.hazeSun).multiplyScalar(1 - over);
    g(U.uHaze.value, day.haze, over * .85, 1 - .62 * over * storm); g(skyMat.uniforms.uZen.value, day.zenith, over * .9, 1); skyMat.uniforms.uZen.value.lerp(U.uHaze.value, over * .7); U.uZenith.value.copy(skyMat.uniforms.uZen.value); sky.intensity = day.amb * (1 - .38 * over * storm) + flash * 5.2; haze = day.density * (1 + .35 * over + .95 * rain); fog.color.copy(U.uHaze.value); fog.density = haze * .75;
  }
  function setTime(name) {
    const t = TIMES[name], a = t.az * Math.PI / 180, e = t.el * Math.PI / 180; time = name; U.uSun.value.set(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)); const s = new THREE.Color().setRGB(...t.sun); sun.color.copy(s); sun.intensity = t.power; U.uSunCol.value.copy(s).multiplyScalar(t.power); sky.color.setRGB(...t.sky); sky.groundColor.setRGB(...t.ground); sky.intensity = t.amb;
    U.uHaze.value.setRGB(...t.horizon).multiplyScalar(.56); U.uHazeSun.value.copy(s).multiplyScalar(t.dark ? .055 : 1.05); U.uDensity.value = t.haze; U.uDark.value = t.dark || 0; camp.setTime(t); skyMat.uniforms.uZen.value.setRGB(...t.zenith); day.sun.copy(U.uSunCol.value); day.haze.copy(U.uHaze.value); day.hazeSun.copy(U.uHazeSun.value); day.zenith.copy(skyMat.uniforms.uZen.value); day.density = t.haze; day.amb = t.amb; day.power = t.power; U.uZenith.value.copy(day.zenith); fog.color.copy(U.uHaze.value); fog.density = t.haze * .75; tone({}); look.setTime(name); bakeShade(U.uSun.value); castAt = fineAt = null; wide.job = fine.job = null;
  }

  // ---------- fine shadow map: true leaf, twig and grass shapes near you, read with hardware filtering ----------
  const fineRT = () => { const t = new THREE.WebGLRenderTarget(Q.fine, Q.fine, { format: THREE.RedFormat, depthTexture: new THREE.DepthTexture(Q.fine, Q.fine, THREE.UnsignedIntType) }); Object.assign(t.depthTexture, { compareFunction: THREE.LessEqualCompare, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }); return t }, wideRT = () => new THREE.WebGLRenderTarget(Q.shadow, Q.shadow, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  const fine = { maps: [fineRT(), fineRT()], k: 0, job: null }, wide = { maps: [wideRT(), wideRT()], k: 0, job: null }; U.uFine.value = fine.maps[0].depthTexture; sun.shadow.map = wide.maps[0];      // each map has a spare: the one on screen is never half drawn
  const fineCam = new THREE.OrthographicCamera(-Q.ring, Q.ring, Q.ring, -Q.ring, 1, 130), fineScene = new THREE.Scene(), FV = body => `attribute vec4 iA; attribute vec4 iB; varying vec2 u; uniform vec3 uEye; uniform float uCoverR; vec3 turnY(vec3 v, float a) { float c = cos(a), s = sin(a); return vec3(c * v.x + s * v.z, v.y, -s * v.x + c * v.z); } void main() { vec3 p; ${body} gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }`;
  const fineMat = (vert, leaf, side = THREE.DoubleSide) => new THREE.ShaderMaterial({ side, colorWrite: false, polygonOffset: true, polygonOffsetFactor: 2.4, polygonOffsetUnits: 6, uniforms: { map: { value: T.foliage }, uEye: U.uEye, uCoverR: U.uCoverR }, vertexShader: vert, fragmentShader: leaf ? 'uniform sampler2D map; varying vec2 u; void main() { if (texture2D(map, u).a < .45) discard; gl_FragColor = vec4(1.); }' : 'void main() { gl_FragColor = vec4(1.); }' });
  const fmBark = fineMat(FV('u = uv; p = turnY(position * iA.w * vec3(.97, 1., .97), iB.x) + iA.xyz;'), 0), fmLeaf = fineMat(FV('u = uv; p = turnY(position * iA.w, iB.x) + iA.xyz;'), 1), fmTuft = fineMat(FV('float wheat = step(13.5, iB.z) * step(iB.z, 14.5), wide = 1. + wheat * .9 - .42 * step(10.5, iB.z) * step(iB.z, 11.5); p = turnY(position * iA.w * vec3(wide, 1., wide), iB.x) + iA.xyz; u = (vec2(mod(iB.z, 4.), 3. - floor(iB.z / 4.)) + .004 + uv * .992) / 4.;'), 1), fmStill = fineMat('varying vec2 u; void main() { u = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', 0);
  const fineTufts = new Batch(tuftGeo, fmTuft, 5000, fineScene), fineFerns = new Batch(fernGeo, fmTuft, 900, fineScene); for (const o of rockSets) o.fine = new Batch(o.cast.g, fmBark, 120, fineScene);
  for (const o of shapes) o.fine = [new Batch(o.t.near.bark, fmBark, 70, fineScene), o.t.near.leaf && new Batch(o.t.near.leaf, fmLeaf, 70, fineScene)].filter(Boolean);
  const twin = (o, m, sc) => { const q = new THREE.Mesh(o.userData.hit || o.geometry, m); q.matrixAutoUpdate = false; q.matrix.copy(o.matrixWorld); q.matrixWorld.copy(o.matrixWorld); q.matrixWorldAutoUpdate = false; sc.add(q); return q }, fineStill = casters.map(o => twin(o, fmStill, fineScene)), wideStill = casters.map(o => twin(o, cmStill, castScene));
  const look = createLook(renderer, { quality }), lm = new THREE.Vector3(), bias01 = new THREE.Matrix4().set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1);

  // ---------- per-frame work ----------
  const dir = new THREE.Vector3(), ball = new THREE.Sphere(), wideView = new THREE.PerspectiveCamera(), PV = new THREE.Matrix4(), fr = new THREE.Frustum();
  // what the camera can see, widened a little so it stays good for a small turn. `n` goes up each time it is worked out again.
  const view = { n: 0, at: null, ball(x, y, z, r) { ball.center.set(x, y, z); ball.radius = r; return fr.intersectsSphere(ball) }, mast(x, y0, y1, z, r) { for (const p of fr.planes) { const a = p.normal.x * x + p.normal.z * z + p.constant; if (Math.max(a + p.normal.y * y0, a + p.normal.y * y1) < -r) return false } return true } };
  // the bark of a tree at the level of detail on the screen now, for bullets: corners in metres and triangles
  const barks = new Map(), skin = t => { const d = Math.hypot(t.x - U.uEye.value.x, t.z - U.uEye.value.z) * zoom / (t.h < 8 ? .62 : 1), g = t.v.t[d < Q.hero - .6 ? 'hero' : d < Q.near - .8 ? 'near' : 'mid'].bark; let b = barks.get(g); if (!b) { const p = g.attributes.position, S = g.userData.S || 1, P = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { P[i * 3] = p.getX(i) * S; P[i * 3 + 1] = p.getY(i) * S; P[i * 3 + 2] = p.getZ(i) * S } barks.set(g, b = { P, I: g.index.array }) } return b };
  function lookAround(cam) {
    const e = cam.position, a = view.at; cam.getWorldDirection(dir); const asp = cam.aspect * (cam.userData.seen || 1), z = Math.max(.42, Math.tan(cam.fov * Math.PI / 360) / Math.tan((cam.userData.baseFov || cam.fov) * Math.PI / 360)) * detail;      // seen: how much of the width is not hidden by the scope if (a && !view.stale && Math.hypot(e.x - a.x, e.y - a.y, e.z - a.z) < 1.5 * Math.min(1, zoom) && dir.x * a.dx + dir.y * a.dy + dir.z * a.dz > 1 - .0055 * Math.min(1, zoom * zoom) && Math.abs(z / a.k - 1) < .04 && a.asp === asp) return false;
    view.at = { x: e.x, y: e.y, z: e.z, dx: dir.x, dy: dir.y, dz: dir.z, k: z, asp }; view.stale = false; view.n++; zoom = Math.min(1.6, z); U.uZoom.value = zoom;
    const pad = 13 * Math.min(1, zoom); wideView.position.copy(e); wideView.quaternion.copy(cam.quaternion); wideView.fov = Math.min(150, cam.fov + pad); wideView.aspect = Math.tan(Math.min(1.35, Math.atan(Math.tan(cam.fov * Math.PI / 360) * asp) + pad * Math.PI / 360)) / Math.tan(wideView.fov * Math.PI / 360); wideView.near = .05; wideView.far = Q.far + 30; wideView.updateProjectionMatrix(); wideView.updateMatrixWorld(); fr.setFromProjectionMatrix(PV.multiplyMatrices(wideView.projectionMatrix, wideView.matrixWorldInverse)); return true;
  }
  function sortTrees(e) {
    for (const o of shapes) for (const m of LODS) o[m].forEach(b => b.clear()); flats.clear(); const rings = sortTrees.r ||= [[], [], [], [], [], []]; rings.forEach(r => r.length = 0); const far = Q.far, small2 = 21000 / (zoom * zoom);
    const put = (L, t, T1) => { if (L[0].n < L[0].cap) for (const b of L) b.add(t.x, t.y, t.z, t.s, t.a, T1, t.look, t.y) };
    for (const t of map.trees) {
      const dx = t.x - e.x, dz = t.z - e.z, d2 = dx * dx + dz * dz; if (d2 > far * far) continue; const small = t.h < 8; if (small && d2 > small2) continue; if (!view.mast(t.x, t.y, t.y + t.h, t.z, t.wide)) continue;
      const d = Math.sqrt(d2) * zoom / (small ? .62 : 1), o = t.v, m = 1.6, T1 = small ? t.tint * .999 + 2 : t.tint;      // versions overlap while they dissolve into each other
      if (d < Q.hero + m) put(o.hero, t, T1); if (d > Q.hero - 1.2 - m && d < Q.near + m) put(o.near, t, T1); if (d > Q.near - 1.6 - m && d < Q.mid + m) put(o.mid, t, T1); if (d > Q.mid - 3 - m) rings[Math.min(5, Math.floor(d2 / far / far * 6))].push(t);
    }
    for (const r of rings) for (const t of r) flats.add(t.x, t.y, t.z, t.s, t.a, t.h < 8 ? t.lum * .999 + 2 : t.lum, t.v.slot + .02 + t.tint * .96, t.y);
    for (const o of shapes) for (const m of LODS) o[m].forEach(b => b.done()); flats.done();
    for (const o of rockSets) o.lods.forEach(b => b.clear()); for (const q of map.rocks) { const d = Math.hypot(q.x - e.x, q.z - e.z) * zoom / Math.sqrt(q.s / .5); if (d > 120 || !view.ball(q.x, q.y, q.z, q.s * 1.4)) continue; rockSets[q.v].lods[d < 9 ? 0 : d < 34 ? 1 : 2].add(q.x, q.y + q.s * .05, q.z, q.s, q.a, q.k, q.wet, q.gy) } for (const o of rockSets) o.lods.forEach(b => b.done());
    for (const g of groundTiles) { const d = g.box.distanceToPoint(e) * zoom; g.m.geometry = g.lods[d < 26 ? 0 : d < 85 ? 1 : 2]; g.m.visible = fr.intersectsBox(g.box) }
    for (const o of reached) { const d = Math.hypot(o.position.x - e.x, o.position.z - e.z) * zoom, u = o.userData; o.visible = d < u.reach; if (u.lod) { const k = d < u.lod[2] ? 0 : 1; if (o.geometry !== u.lod[k]) { o.geometry = u.lod[k]; o.scale.copy(u.scales[k]); o.updateMatrix(); o.matrixWorld.copy(o.matrix) } } }
  }
  // ---------- shadow maps, kept between frames ----------
  // a job is a list of small drawing steps into the spare map; it swaps in when the last one is done
  const run = (w, all) => { const j = w.job; if (!j) return; const old = renderer.getRenderTarget(), ac = renderer.autoClear, en = renderer.shadowMap.enabled; renderer.autoClear = false; renderer.shadowMap.enabled = false; do { const list = j.steps.shift(); j.scene.children.forEach(o => { o.visible = false }); for (const m of list) m.visible = true; renderer.setRenderTarget(w.maps[1 - w.k]); if (!j.begun) { renderer.setClearColor(0xffffff, 1); renderer.clear(); j.begun = true } renderer.render(j.scene, j.cam) } while (all && j.steps.length); renderer.setRenderTarget(old); renderer.autoClear = ac; renderer.shadowMap.enabled = en; if (!j.steps.length) { w.k = 1 - w.k; w.job = null; j.show() } };
  const slices = (batches, k) => { const L = batches.filter(b => b.n).map(b => [b.mesh, b.n * b.tri]).sort((a, b) => b[1] - a[1]), out = Array.from({ length: k }, () => ({ s: 0, m: [] })); for (const [m, w] of L) { const o = out.reduce((a, b) => a.s <= b.s ? a : b); o.m.push(m); o.s += w } return out.map(o => o.m) };
  const shades = (t, x, z, kx, kz, R, reach) => { const dx = t.x - x, dz = t.z - z, L = Math.min(t.h, reach), vx = kx * L, vz = kz * L, q = Math.max(0, Math.min(1, -(dx * vx + dz * vz) / (vx * vx + vz * vz || 1))); return Math.hypot(dx + vx * q, dz + vz * q) < R };
  const wideCam = new THREE.OrthographicCamera(-CASTR, CASTR, CASTR, -CASTR, 1, 260);
  function castShadows(cam, now) {
    const e = cam.position; cam.getWorldDirection(dir); const m = Math.hypot(dir.x, dir.z) || 1, ahead = CASTR * .45, x = e.x + dir.x / m * ahead, z = e.z + dir.z / m * ahead; if (!now && (wide.job || Math.hypot(x - castAt[0], z - castAt[1]) < CASTR * .14)) return; castAt = [x, z];
    const y = map.heightAt(x, z), s = U.uSun.value, kx = -s.x / Math.max(s.y, .1), kz = -s.z / Math.max(s.y, .1), reach = 60 / Math.hypot(kx, kz); wideCam.position.set(x, y, z).addScaledVector(s, 130); wideCam.lookAt(x, y, z); wideCam.updateMatrixWorld();
    lm.set(0, 0, 0).applyMatrix4(wideCam.matrixWorldInverse); { const px = 2 * CASTR / Q.shadow; wideCam.translateX(lm.x - Math.round(lm.x / px) * px); wideCam.translateY(lm.y - Math.round(lm.y / px) * px); wideCam.updateMatrixWorld() } const M4 = new THREE.Matrix4().copy(bias01).multiply(wideCam.projectionMatrix).multiply(wideCam.matrixWorldInverse);
    for (const o of shapes) o.cast.forEach(b => b.clear()); const R = CASTR + 5; for (const t of map.trees) if (Math.abs(t.x - x) < R + 80 && Math.abs(t.z - z) < R + 80 && shades(t, x, z, kx, kz, R + t.h * .2, reach)) for (const b of t.v.cast) b.add(t.x, t.y, t.z, t.s, t.a, 0); for (const o of shapes) o.cast.forEach(b => b.done());
    for (const o of rockSets) o.cast.clear(); for (const q of map.rocks) if (Math.hypot(q.x - x, q.z - z) < R + 4) rockSets[q.v].cast.add(q.x, q.y + q.s * .05, q.z, q.s, q.a, 0); for (const o of rockSets) o.cast.done();
    const steps = slices([...shapes.flatMap(o => o.cast), ...rockSets.map(o => o.cast)], 5); steps[0].push(...wideStill.filter(o => Math.hypot((o.userData.mid?.x ?? o.matrixWorld.elements[12]) - x, (o.userData.mid?.z ?? o.matrixWorld.elements[14]) - z) < R + 14));
    wide.job = { scene: castScene, cam: wideCam, steps, show() { sun.shadow.map = wide.maps[wide.k]; sun.shadow.matrix.copy(M4); U.uCastC.value.set(x, y, z); sun.target.position.set(x, y, z); sun.position.set(x, y, z).addScaledVector(U.uSun.value, 130); sun.target.updateMatrixWorld(); sun.updateMatrixWorld() } }; run(wide, now);
  }
  function fineShadows(cam, now) {
    const e = cam.position; cam.getWorldDirection(dir); const m = Math.hypot(dir.x, dir.z) || 1, x = e.x + dir.x / m * Q.ring * .5, z = e.z + dir.z / m * Q.ring * .5; if (!now && (fine.job || Math.hypot(x - fineAt[0], z - fineAt[1]) < Q.ring * .12)) return; fineAt = [x, z];
    const s = U.uSun.value, y = Math.min(e.y, map.heightAt(x, z) + 6), kx = -s.x / Math.max(s.y, .1), kz = -s.z / Math.max(s.y, .1), reach = 60 / Math.hypot(kx, kz);
    fineCam.position.set(x, y, z).addScaledVector(s, 75); fineCam.lookAt(x, y, z); fineCam.updateMatrixWorld();          // step in whole texels so shadow edges hold still as you walk
    lm.set(0, 0, 0).applyMatrix4(fineCam.matrixWorldInverse); const px = 2 * Q.ring / Q.fine, ox = Math.round(lm.x / px) * px - lm.x, oy = Math.round(lm.y / px) * px - lm.y; fineCam.translateX(-ox); fineCam.translateY(-oy); fineCam.updateMatrixWorld(); const M4 = new THREE.Matrix4().copy(bias01).multiply(fineCam.projectionMatrix).multiply(fineCam.matrixWorldInverse);
    for (const o of shapes) o.fine.forEach(b => b.clear()); const R = Q.ring * 1.3; for (const t of map.trees) if (Math.abs(t.x - x) < R + 75 && Math.abs(t.z - z) < R + 75 && shades(t, x, z, kx, kz, R + t.wide, reach)) for (const b of t.v.fine) b.add(t.x, t.y, t.z, t.s, t.a, 0); for (const o of shapes) o.fine.forEach(b => b.done());
    for (const o of rockSets) o.fine.clear(); for (const q of map.rocks) if (Math.hypot(q.x - x, q.z - z) < R + 2) rockSets[q.v].fine.add(q.x, q.y + q.s * .05, q.z, q.s, q.a, 0); for (const o of rockSets) o.fine.done();
    fineTufts.clear(); fineFerns.clear(); for (let i = Math.floor((x - R) / TILE); i <= (x + R) / TILE; i++) for (let j = Math.floor((z - R) / TILE); j <= (z + R) / TILE; j++) { if (Math.hypot(Math.max(0, Math.abs((i + .5) * TILE - x) - 4), Math.max(0, Math.abs((j + .5) * TILE - z) - 4)) > R) continue; const t = tiles.get(i * 4096 + j) || tile(i, j); lay(fineTufts, t.tufts, t.field ? .55 : 1); lay(fineFerns, t.ferns, 1) } fineTufts.done(); fineFerns.done();
    const steps = slices([...shapes.flatMap(o => o.fine), ...rockSets.map(o => o.fine), fineTufts, fineFerns], 4); steps[0].push(...fineStill.filter(o => Math.hypot((o.userData.mid?.x ?? o.matrixWorld.elements[12]) - x, (o.userData.mid?.z ?? o.matrixWorld.elements[14]) - z) < R + 14)); fine.job = { scene: fineScene, cam: fineCam, steps, show() { U.uFine.value = fine.maps[fine.k].depthTexture; U.uFineM.value.copy(M4) } }; run(fine, now);
  }
  // after a jump both maps are redrawn before anything is shown; walking redraws them a slice a frame
  function update(cam, seconds, away) {      // away: the camera has left the player for a moment, so keep the player's shadow maps
    U.uTime.value = seconds; cam.updateMatrixWorld(); U.uEye.value.copy(cam.position); const e = cam.position, jump = !castAt || !fineAt || Math.hypot(e.x - castAt[0], e.z - castAt[1]) > CASTR * .8 || Math.hypot(e.x - fineAt[0], e.z - fineAt[1]) > Q.ring * 1.1;
    U.uHero.value.set(Q.hero - 1.2, Q.hero); if (lookAround(cam)) sortTrees(e); if (away) cover(cam); else if (jump) { wide.job = fine.job = null; cover(cam, true); fineShadows(cam, true); castShadows(cam, true) } else { cover(cam); fineShadows(cam); if (fine.job) run(fine); else { castShadows(cam); if (wide.job) run(wide) } } camp.update(cam, seconds);
  }
  setTime('morning'); onProgress(1, 'Ready');
  // up to six walkers bend the plants near them: woods.push(i, x, y, z, reach). woods.ripple(x, z, size) rings the creek
  let ringN = 0; const push = (i, x, y, z, r) => { U.uPush.value[i].set(x, y, z, r) }, ripple = (x, z, k = 1) => { U.uRings.value[ringN++ % 5].set(x, z, U.uTime.value, k) };
  return { look, group, sun, sky, fog, map, skin, tone, base: day, push, ripple, cast(o) { o.updateMatrixWorld(true); const f = twin(o, fmStill, fineScene), w = twin(o, cmStill, castScene); fineStill.push(f); wideStill.push(w); for (const q of [f, w]) { if (!o.matrixWorld.elements[12] && o.geometry.boundingSphere) q.userData.mid = o.geometry.boundingSphere.center } }, windAt: 0, get haze() { return haze }, casters: { fine: fineScene, wide: castScene }, zenith: skyMat.uniforms.uZen.value, setTime, get time() { return time }, update, quality: Q, shade: hc, solids, camp, shapes, uniforms: U, patch, FRAG_COMMON, textures: T, get jobs() { return [wide.job?.steps.length || 0, fine.job?.steps.length || 0] },
    get detail() { return 1 / detail }, set detail(k) { detail = 1 / k; view.stale = true } };                    // detail below 1 brings the simpler models closer
}
