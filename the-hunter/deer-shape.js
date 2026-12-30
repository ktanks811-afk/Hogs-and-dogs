// Changes a deer's shape and coat without new model files: pregnancy, fawns, summer necks, growing antlers, summer red, fawn spots.
// Everything works on the plain geometry, so it costs nothing per frame. Used by deer-body.js on the map; the deer viewer uses `pregnant` too.
//   const geo2 = pregnant(geo, .9)          0 = not showing, .5 = about four months, 1 = days from fawning
//   const { geometries, rest, tips } = proportions(...)   see fawnScales
import { TORCH, TORCH_GLSL } from './pistol-lights.js';
import * as THREE from 'three';
const S = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }, bell = (x, c, w) => Math.exp(-(((x - c) / w) ** 2));

// move every vertex by f(p) and turn its normal to match. f changes p in place; i is the vertex number.
export function warp(geo, f) {
  const g = new THREE.BufferGeometry(), P = geo.attributes.position, N = geo.attributes.normal, n = P.count, pos = new Float32Array(n * 3), nor = new Int8Array(n * 4), e = .004;
  for (const k in geo.attributes) g.setAttribute(k, geo.attributes[k]); g.index = geo.index;
  const p = new THREE.Vector3(), q = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), t = new THREE.Vector3(), m = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    p.fromBufferAttribute(P, i); m.fromBufferAttribute(N, i).normalize(); t.set(Math.abs(m.x) > .7 ? 0 : 1, Math.abs(m.x) > .7 ? 1 : 0, 0).cross(m).normalize(); const u = t.clone().cross(m).negate();   // t x u = m
    a.copy(p).addScaledVector(t, e); b.copy(p).addScaledVector(u, e); q.copy(p); f(q, i); f(a, i); f(b, i); a.sub(q); b.sub(q); a.cross(b).normalize(); if (a.dot(m) < 0) a.negate();
    pos.set([q.x, q.y, q.z], i * 3); nor.set([a.x * 127, a.y * 127, a.z * 127].map(Math.round), i * 4);
  }
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); const ib = new THREE.InterleavedBuffer(nor, 4); g.setAttribute('normal', new THREE.InterleavedBufferAttribute(ib, 3, 0, true)); return g;
}

// how much of each vertex belongs to the given bones
export function share(geo, bones, names) { const set = new Set(names.map(n => bones.indexOf(n))), J = geo.attributes.skinIndex, W = geo.attributes.skinWeight, o = new Float32Array(J.count); for (let i = 0; i < J.count; i++) { let s = 0, t = 0; for (const c of ['X', 'Y', 'Z', 'W']) { const w = W['get' + c](i); t += w; if (set.has(J['get' + c](i))) s += w } o[i] = s / (t || 1) } return o }

// The belly drops and widens behind the ribs, lowest just ahead of the udder, and the flanks hollow a little above it as the weight pulls down.
export function bellyAt(p, k, m = 1) {
  const low = S(.80, .56, p.y), len = S(-.42, -.20, p.x) * S(.25, -.02, p.x), side = S(.0, .06, Math.abs(p.z)), mid = bell(p.y, .635, .105) * len, y0 = p.y;
  p.y -= m * k * (.118 * low * len * (.75 + .25 * bell(p.x, -.13, .12)));
  p.z += Math.sign(p.z) * m * k * (.070 * mid * side - .006 * bell(y0, .80, .05) * len * side);
  // udder: fills in the last weeks
  const u = S(.55, 1, k) * bell(p.x, -.275, .055) * bell(p.z, 0, .055) * S(.68, .58, y0); p.y -= m * .030 * u;
}
export const pregnant = (geo, bones, k) => { const m = share(geo, bones, ['hips', 'spine', 'spine2', 'chest']); return warp(geo, (p, i) => { if (m[i] > .02) bellyAt(p, k, S(0, .9, m[i])) }) };

// new proportions: every bone gets a stretch along forward, up and side, applied from its own joint and carried down to its children
export function proportions(geos, bones, stretch) {        // bones: [name, parent, [x, y, z]]
  const S0 = bones.map(([n]) => stretch(n) || [1, 1, 1]), J = bones.map(b => b[2]), N = [];
  bones.forEach(([, p], i) => { N[i] = p < 0 ? [...J[i]] : J[i].map((v, c) => N[p][c] + S0[p][c] * (v - J[p][c])) });
  const move = (p, js, ws) => { let x = 0, y = 0, z = 0, t = 0; js.forEach((j, k) => { const w = ws[k]; if (!w) return; t += w; x += w * (N[j][0] + S0[j][0] * (p.x - J[j][0])); y += w * (N[j][1] + S0[j][1] * (p.y - J[j][1])); z += w * (N[j][2] + S0[j][2] * (p.z - J[j][2])) }); p.set(x / t, y / t, z / t) };
  const at = n => bones.findIndex(b => b[0] === n), tip = (b, x) => { const p = new THREE.Vector3(x, 0, J[at(b)][2]); move(p, [at(b)], [1]); return p };
  const F = tip('fore_hoofL', .343), H = tip('hind_hoofL', -.355), drop = -F.y;       // keep the hooves on the ground
  N.forEach(j => { j[1] += drop });
  const geometries = geos.map(g => { const A = g.attributes.skinIndex, W = g.attributes.skinWeight; return warp(g, (p, i) => { move(p, [A.getX(i), A.getY(i), A.getZ(i), A.getW(i)], [W.getX(i), W.getY(i), W.getZ(i), W.getW(i)]) }) });
  return { geometries, bones: bones.map(([n, p], i) => [n, p, N[i]]), tips: [F.x, H.x], hindDrop: H.y - F.y };
}
// A fawn is all leg and ear, with a short face and a shallow, short body. g: 0 newborn .. 1 grown.
export const fawnScales = g => { const m = (a, b = 1) => a + (b - a) * g; return n =>
  /cannon/.test(n) ? [m(.82), m(1.24), m(.80)] : /arm|shin/.test(n) ? [m(.86), m(1.10), m(.82)] : /upper|thigh/.test(n) ? [m(.88), m(1.02), m(.80)] : /foot|hoof/.test(n) ? [m(.92), 1, m(.84)]
  : /scapula/.test(n) ? [m(.86), m(.90), m(.82)] : /hips|spine|chest/.test(n) ? [m(.84), m(.86), m(.80)] : /neck/.test(n) ? [m(.90), m(.96), m(.86)]
  : /head/.test(n) ? [m(.88), m(1.13), m(1.16)] : /jaw|lip|tongue/.test(n) ? [m(.88), m(1.06), m(1.10)] : /ear/.test(n) ? [m(1.2), m(1.24), m(1.2)] : /tail/.test(n) ? [m(.8), m(.8), m(.9)] : null };
// outside the rut a buck's neck is no thicker than a doe's
export const slimNeck = k => n => /neck/.test(n) ? [1, 1, 1 - .30 * k] : null;

// antlers: grow 0..1, velvet 0..1. They grow from the tips, so a half-grown rack is short, thick and blunt.
export function antlers(geo, grow, velvet) {
  const P = geo.attributes.position; let sx = 0, n = 0, y0 = 1e9; for (let i = 0; i < P.count; i++) y0 = Math.min(y0, P.getY(i)); const base = [0, 0].map(() => new THREE.Vector3()), c = [0, 0];
  for (let i = 0; i < P.count; i++) if (P.getY(i) < y0 + .02) { const s = P.getZ(i) > 0 ? 1 : 0; base[s].add(new THREE.Vector3().fromBufferAttribute(P, i)); c[s]++ } base.forEach((b, i) => b.divideScalar(c[i] || 1));
  const N = geo.attributes.normal, q = new THREE.Vector3(); return warp(geo, (p, i) => { const b = base[P.getZ(i) > 0 ? 1 : 0], fat = .0035 * velvet + .004 * Math.max(0, 1 - grow); p.sub(b); q.fromBufferAttribute(N, i); p.multiplyScalar(grow).add(b).addScaledVector(q, fat) });
}

// ---------- coat ----------
// uRed: summer red 0..1. uSpots: fawn spots. uLit: how much sun reaches this deer from the baked shade. One shader for every deer on the map.
export function coat(mat, U, kind) {
  mat.onBeforeCompile = s => { Object.assign(s.uniforms, U, TORCH);
    s.vertexShader = 'varying vec3 vRest;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = position;');
    let f = TORCH_GLSL + 'varying vec3 vRest; uniform float uRed, uSpots, uLit, uSky;\n' + s.fragmentShader;
    if (kind === 'Coat') f = f.replace('#include <color_fragment>', `#include <color_fragment>
      { vec3 c = diffuseColor.rgb; float l = dot(c, vec3(.3, .59, .11)), hi = max(c.r, max(c.g, c.b)), sat = (hi - min(c.r, min(c.g, c.b))) / max(hi, .001);
        float tan1 = smoothstep(.16, .42, sat) * smoothstep(.012, .05, l) * smoothstep(.62, .34, l);        // brown hair, not the white throat, belly or black nose
        c = mix(c, (l * .82 + .030) * vec3(1.98, .92, .40), uRed * tan1 * .82);
        if (uSpots > .001) { float top = .885 + .10 * smoothstep(.1, .3, vRest.x), v = abs(vRest.z) + (top - vRest.y), u = vRest.x; vec2 g = vec2(u, v) / vec2(.052, .046); float row = floor(g.y); g.x += row * .5; vec2 id = floor(g), h = fract(sin(vec2(dot(id, vec2(127.1, 311.7)), dot(id, vec2(269.5, 183.3))) + step(0., vRest.z) * 5.) * 43758.5);
          vec2 o = fract(g) - .5 - (h - .5) * .42; float r = length(o * vec2(1., .92)), d = smoothstep(.27, .17, r) * step(.12, h.x) * smoothstep(-.50, -.44, u) * smoothstep(.36, .27, u) * smoothstep(.245, .20, v) * smoothstep(.0, .02, v);
          c = mix(c, vec3(.62, .56, .46), d * uSpots * .88); }
        diffuseColor.rgb = c; }`);
    // tree shade falls on the coat as a wide soft blur: the map's shadow squares are far bigger than a deer's hair. Only trees cast here, so the cut-off can be a metre
    const soft = /getShadow\( directionalShadowMap\[ i \][^;]*?vDirectionalShadowCoord\[ i \] \)/, chunk = THREE.ShaderChunk.lights_fragment_begin; if (!soft.test(chunk)) throw Error('shadow call changed');
    f = f.replace('#include <shadowmap_pars_fragment>', `#include <shadowmap_pars_fragment>
      #ifdef USE_SHADOWMAP
      float treeShade(sampler2D m, vec4 c, vec2 size) { vec3 w = c.xyz / c.w; if (max(abs(w.x - .5), abs(w.y - .5)) > .49 || w.z > 1.) return 1.; float a = 6.2832 * fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(.0671, .00584)))) * .35, s = 0.; for (int i = 0; i < 12; i++) { float t = float(i) * 2.39996 + a, q = sqrt((float(i) + .5) / 12.) * 5.5; s += step(w.z - .004, unpackRGBAToDepth(texture2D(m, w.xy + vec2(cos(t), sin(t)) * q / size))); } return smoothstep(0., 1., s / 12.); }
      #endif`);
    f = f.replace('#include <lights_fragment_begin>', chunk.replace(soft, 'treeShade( directionalShadowMap[ i ], vDirectionalShadowCoord[ i ], directionalLightShadow.shadowMapSize )').replace(/RE_Direct\( directLight/g, 'directLight.color *= uLit;\n\t\tRE_Direct( directLight')).replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.indirectDiffuse *= uSky * mix(.62, 1., smoothstep(-.6, .5, geometryNormal.y));\nif (uTorch.g > 0.) reflectedLight.indirectDiffuse += diffuseColor.rgb * .13 * torch(-vViewPosition, geometryNormal, (viewMatrix * vec4(uTorchP, 1.)).xyz, (viewMatrix * vec4(uTorchD, 0.)).xyz);');
    s.fragmentShader = f; };
  mat.customProgramCacheKey = () => 'deer' + kind; return mat;
}
