// Light from hot things: the color of a glowing body at a temperature in kelvin, worked out from Planck's law and the eye's response
// (CIE 1931 color matching, Wyman, Sloan and Shirley's 2013 fits), as linear sRGB.
//   blackbody(1900) -> [r, g, b] with brightness 1      blackbodyRamp(THREE) -> texture, 800 K at the left edge to 6800 K at the right
const G = (x, m, a, b) => { const t = (x - m) / (x < m ? a : b); return Math.exp(-.5 * t * t) };
export function blackbody(K) {
  let X = 0, Y = 0, Z = 0; for (let n = 380; n <= 780; n += 5) { const l = n * 1e-9, e = 1 / (l ** 5 * (Math.exp(.014387769 / (l * K)) - 1)); X += e * (1.056 * G(n, 599.8, 37.9, 31.0) + .362 * G(n, 442.0, 16.0, 26.7) - .065 * G(n, 501.1, 20.4, 26.2)); Y += e * (.821 * G(n, 568.8, 46.9, 40.5) + .286 * G(n, 530.9, 16.3, 31.1)); Z += e * (1.217 * G(n, 437.0, 11.8, 36.0) + .681 * G(n, 459.0, 26.0, 13.8)) }
  X /= Y; Z /= Y; const c = [3.2406 * X - 1.5372 - .4986 * Z, -.9689 * X + 1.8758 + .0415 * Z, .0557 * X - .2040 + 1.0570 * Z].map(v => Math.max(0, v)), y = .2126 * c[0] + .7152 * c[1] + .0722 * c[2]; return c.map(v => v / y);
}
export const RAMP = [800, 6800];
export function blackbodyRamp(THREE) { const n = 128, d = new Float32Array(n * 4); for (let i = 0; i < n; i++) { const c = blackbody(RAMP[0] + (RAMP[1] - RAMP[0]) * i / (n - 1)); d.set([Math.min(c[0], 60), c[1], c[2], 1], i * 4) } const h = new Uint16Array(d.length); d.forEach((v, i) => { h[i] = THREE.DataUtils.toHalfFloat(v) }); const t = new THREE.DataTexture(h, n, 1, THREE.RGBAFormat, THREE.HalfFloatType); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t }
