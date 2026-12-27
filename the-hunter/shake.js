// Camera shake: "trauma" from 0 to 1 that drains away; the picture moves by its square along smooth noise, so big hits jolt and small ones only tremble.
import { noise } from './woods-map.js';
export class Shake {
  constructor() { this.trauma = 0; this.t = 0; this.off = false }
  add(v) { this.trauma = Math.min(1, this.trauma + v) }
  apply(cam, dt, zoom = 1) {
    if (this.off) return; this.t += dt; this.trauma = Math.max(0, this.trauma - dt * 1.7); if (!this.trauma) return; const s = this.trauma ** 2, n = k => noise(this.t * 19, k * 9.7, 5);
    cam.rotation.x += s * .030 * n(1) * zoom; cam.rotation.y += s * .026 * n(2) * zoom; cam.rotation.z += s * .038 * n(3); cam.position.x += s * .020 * n(4); cam.position.y += s * .020 * n(5);
  }
}
