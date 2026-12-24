// The face bones of the soldier's head (the avatar has the library's full set): the blink, eyes that close on a
// fallen man and a mouth that opens for a moment when he is hit. Offsets from the bind pose, written whole every
// frame: the gait clips key some of these bones, so nothing accumulates. Head-bone space: x up, y forward (metres).
// Tried and dropped: per-man proportions through the jaw, cheek, nose, brow and lip bones. At twice any sane
// offset they did not read at half a metre, and the lip and chin bones open the mouth.
import { FACE } from './soldier_look_config.js';

const pair = (name) => ['Bip01_L' + name, 'Bip01_R' + name];
const NAMES = { jaw: ['Bip01_MJaw'], lidTop: pair('EyeBlinkTop'), lidLow: pair('EyeBlinkBottom') };

// Seconds until the next blink (u: a random number 0..1) and the lid's closure (0..1) t seconds into one.
export function blinkGap(u) { return FACE.blink.gap[0] + (FACE.blink.gap[1] - FACE.blink.gap[0]) * u; }
export function blinkAt(t) {
  const { close, open } = FACE.blink;
  if (t <= 0 || t >= close + open) return 0;
  return t < close ? t / close : 1 - (t - close) / open;
}

export class FaceRig {
  // seed: any integer; each man blinks on his own clock (no shared random stream is drawn from)
  constructor(scene, seed = 1) {
    this.seed = (seed * 2654435761) >>> 0 || 1;
    this.b = {};
    for (const [key, names] of Object.entries(NAMES)) {
      this.b[key] = names.map((name) => scene.getObjectByName(name)).filter(Boolean).map((bone) => ({ bone, x: bone.position.x }));
    }
    this.t = 0; this.next = blinkGap(this.rand()); this.open = 0; this.shut = 0;
  }
  rand() { this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0; return this.seed / 4294967296; }
  reset() { this.open = 0; this.shut = 0; this.t = 0; }
  // the mouth opens with a hit (amount 0..1) and closes again
  jolt(amount) { this.open = Math.max(this.open, Math.min(1, amount)); }
  // dt s; closed: 0..1 target for the lids (a fallen man)
  update(dt, closed = 0) {
    const B = FACE.blink, b = this.b;
    this.t += dt;
    if (this.t > this.next + B.close + B.open) { this.t = 0; this.next = blinkGap(this.rand()); }
    if (dt > 0) {
      this.shut += (closed - this.shut) * Math.min(1, dt * B.rest);
      this.open += (closed * FACE.slack - this.open) * Math.min(1, dt * FACE.mouthRate);
    }
    const lid = Math.max(blinkAt(this.t - this.next), this.shut);
    for (const e of b.jaw) e.bone.position.x = e.x - FACE.mouth * this.open;
    for (const e of b.lidTop) e.bone.position.x = e.x - B.top * lid;
    for (const e of b.lidLow) e.bone.position.x = e.x + B.low * lid;
  }
}
