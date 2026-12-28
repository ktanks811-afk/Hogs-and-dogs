// Real hair for a deer that stands close to the camera: the coat is drawn again in thin layers, each a little further out and combed back,
// and every layer keeps only the hairs long enough to reach it. One extra draw call for each deer.
//   const fur = createFur(body, { layers, sun, sunCol })     body: from DeerPen.make; sun, sunCol: the woods' shared uniforms
//   fur.show(true)                                           only worth it when the deer fills a good part of the picture
// Used by the opening screen (front-scene.js) and by the hunt for deer seen through the scope (D.hair in hunt-deer.js).
import * as THREE from 'three';

const cut = new WeakMap();      // the layers of one shape, shared by every deer that has it
export function createFur(body, { layers = 8, sun, sunCol, wind }) {
  const skin = body.near.children.find(o => o.material.name === 'Coat'); if (!skin) return { show() { } };
  let g = cut.get(skin.geometry); if (!g) { cut.set(skin.geometry, g = new THREE.InstancedBufferGeometry()); g.index = skin.geometry.index; for (const k in skin.geometry.attributes) g.setAttribute(k, skin.geometry.attributes[k]);
  g.setAttribute('shell', new THREE.InstancedBufferAttribute(Float32Array.from({ length: layers }, (_, i) => (i + 1) / layers), 1)); g.instanceCount = layers }
  const base = skin.material, mat = new THREE.MeshStandardMaterial({ name: 'Shell', map: base.map, roughness: .78, alphaToCoverage: true }), dress = base.onBeforeCompile, mine = { uSunDir: sun, uSunTint: sunCol, uTime: wind };
  mat.onBeforeCompile = (s, r) => {
    dress(s, r); Object.assign(s.uniforms, mine); const swap = (t, a, b) => { if (!t.includes(a)) throw Error('fur: shader piece missing ' + a); return t.replace(a, b) };
    // hair length in metres: longest on the neck, chest, rump and belly line, close on the face and legs. The head is at +x, the ground at y 0
    s.vertexShader = 'attribute float shell; uniform float uTime; varying float vShell; varying vec3 vRestN;\n' + swap(s.vertexShader, '#include <begin_vertex>\nvRest = position;', `vec3 transformed = position; vShell = shell; vRestN = normal;
      { float leg = smoothstep(.58, .42, position.y), head = smoothstep(.50, .66, position.x) * smoothstep(1.02, 1.16, position.y), neck = smoothstep(.22, .42, position.x) * (1. - head) * (1. - leg), rump = smoothstep(-.34, -.56, position.x) * (1. - leg);
        float len = mix(.015, .021, max(neck, rump)); len = mix(len, .0045, leg); len = mix(len, .0036 - .0018 * smoothstep(1.24, 1.34, position.y), head); vec3 comb = mix(vec3(-1., -.42, 0.), vec3(-.12, -1., 0.), max(leg, neck * .7)); comb -= normal * dot(comb, normal); comb /= max(length(comb), .25);
        float stir = sin(uTime * 2.1 + position.x * 9. + position.y * 6.) * .12; transformed += (normal * (.92 - .30 * shell) + comb * (.55 + stir) * shell) * shell * len; }
      vRest = position;`);
    let f = 'varying float vShell; varying vec3 vRestN; uniform vec3 uSunDir, uSunTint; float hairs, tuft;\nfloat h31(vec3 p) { p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }\n' + s.fragmentShader;
    // hairs are cells on the skin, laid on from the side the skin faces most, a little longer than wide, along the lie of the coat
    f = swap(f, '#include <alphatest_fragment>', `{ vec3 n = abs(vRestN); vec2 q = n.z > n.x && n.z > n.y ? vRest.xy : n.y > n.x ? vRest.xz : vRest.zy; vec2 c = q * vec2(330., 420.), id = floor(c), e = fract(c) - .5; float r = h31(vec3(id, 7.)), big = h31(vec3(floor(q * vec2(46., 70.)), 3.)); tuft = big; hairs = r;
      float tall = .45 + .55 * r - .18 * big; float a = smoothstep(.0, .22, tall - vShell) * smoothstep(.62, .30, length(e) * (.55 + .75 * vShell)); a = mix(a, max(0., 1. - vShell * 1.15) * .8, smoothstep(.45, 1.4, max(fwidth(c.x), fwidth(c.y)))); diffuseColor.a = a; if (a < .06) discard; }
      diffuseColor.rgb *= mix(.80, 1.75, vShell) * (.80 + .34 * hairs) * (.90 + .2 * tuft);`);
    // low sun shines through the outer hairs, which is the bright line round an animal with the sun behind it
    f = swap(f, '#include <opaque_fragment>', `{ vec3 v = normalize(vViewPosition), sd = normalize((viewMatrix * vec4(uSunDir, 0.)).xyz); float edge = pow(1. - abs(dot(normal, v)), 2.2), back = pow(max(dot(-v, sd), 0.), 1.5) * .9 + .10, side = smoothstep(-.35, .45, dot(normal, sd)); outgoingLight += uSunTint * uLit * (diffuseColor.rgb * .6 + vec3(.055, .042, .026)) * edge * back * side * vShell * 3.4; }\n#include <opaque_fragment>`);
    s.fragmentShader = f;
  };
  mat.customProgramCacheKey = () => 'fur'; const m = new THREE.SkinnedMesh(g, mat); m.bind(skin.skeleton, new THREE.Matrix4()); m.frustumCulled = false; m.receiveShadow = true; m.renderOrder = 2; m.visible = false; body.near.add(m);
  const end = body.dispose; body.dispose = () => { end(); mat.dispose() };
  return { mesh: m, show(on) { if (on && mat.map !== base.map) { mat.map = base.map; mat.needsUpdate = true } m.visible = on } };      // a white or spotted coat arrives a little later
}
