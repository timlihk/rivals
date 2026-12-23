// Recorded footsteps over the synthesised ones (pack step_<surface>_1: six single steps in fixed slots). A sprite is cut apart once per surface, each step brought to the loudness its
// synthesised contact has (STEP_LEVEL, the recipe's level), then the sprite itself is let go. The synthesis steps
// back while a recording plays (STEP_REC.synth), so a step keeps the loudness the game was balanced for and only its
// character changes. Without the pack every function returns null / does nothing.
import { STEP_REC } from './config_audio.js';
import { STEP_RECIPES, STEP_LEVEL } from './config_steps.js';
import { levelStep } from './audio_synth_steps.js';

export const stepRecKey = (surf) => `step_${STEP_REC.alias[surf] || surf}_1`;

// single steps of a sprite x at sr -> Float32Arrays at the step's loudness
export function cutSteps(x, sr, level = 1) {
  const R = STEP_REC, slot = Math.round(R.slot * sr), lead = Math.round(R.lead * sr), win = Math.round(R.search * sr), n = Math.round(R.len * sr);
  const out = [];
  for (let i = 0; i < R.count; i++) {
    const a = i * slot, b = Math.min(x.length, a + slot);
    let pk = 0;
    for (let k = a; k < Math.min(b, a + lead + win); k++) pk = Math.max(pk, Math.abs(x[k]));
    if (!(pk > 1e-4)) continue;
    let s = a;
    while (s < b && Math.abs(x[s]) < pk * R.gate) s++;   // decoder delay differs by browser: find the contact itself
    s = Math.max(a, s - Math.round(R.pre * sr));
    const y = x.slice(s, Math.min(b, s + n)), f = Math.min(y.length, Math.round(R.fade * sr));
    for (let k = 0; k < f; k++) y[y.length - 1 - k] *= k / f;
    out.push(levelStep(y, sr, level * firstShare(y, sr)));
  }
  return out;
}

// levelStep reads the first STEP_LEVEL.window s; a splash or a creak peaks later than its contact, so measure the
// loudest such window and hand back first / loudest (<= 1)
function firstShare(y, sr) {
  const w = Math.max(1, Math.min(y.length, Math.round(STEP_LEVEL.window * sr))), hop = Math.max(1, w >> 2);
  let first = 0, top = 0;
  for (let s = 0; s === 0 || s + w <= y.length; s += hop) {
    let e = 0;
    for (let i = s; i < s + w; i++) e += y[i] * y[i];
    if (s === 0) first = e;
    if (e > top) top = e;
  }
  return top > 0 ? Math.sqrt(first / top) : 1;
}

// the recorded steps of a surface (AudioBuffers), or null until its sprite is decoded
export function recordedSteps(sys, surf) {
  const pack = sys.pack;
  if (!pack || !sys.bank || !sys.bank.wrap) return null;
  const key = stepRecKey(surf);
  if (!pack.has(key)) return null;
  const cuts = pack.cuts || (pack.cuts = new Map());
  const have = cuts.get(surf);
  if (have) return have;
  const b = pack.get(key);
  if (!b) return null;
  const level = STEP_LEVEL.rms * ((STEP_RECIPES[surf] || STEP_RECIPES.concrete).level || 1);
  const list = cutSteps(b.getChannelData(0), b.sampleRate, level).map((y) => sys.bank.wrap(y, b.sampleRate));
  cuts.set(surf, list.length ? list : null);
  if (pack.release) { pack.release([key]); for (const c of list) pack.bytes += (c.length || 0) * 4; }   // the cuts replace the sprite
  return list.length ? list : null;
}

// cut at most one sprite that has finished decoding (a frame's worth of work: src/audio.js, so the first step on a
// surface does not pay for it); true when it did
export function cutReady(sys, surfaces) {
  const pack = sys.pack;
  if (!pack || !surfaces) return false;
  for (const s of surfaces) {
    if ((pack.cuts && pack.cuts.has(s)) || !pack.bufs.has(stepRecKey(s))) continue;
    recordedSteps(sys, s);
    return true;
  }
  return false;
}

// ask for the sprites of these surfaces (a map's: src/audio.js)
export function wantSteps(sys, surfaces) {
  if (sys.pack && surfaces) sys.pack.want(surfaces.map(stepRecKey));
}

// one recorded step of `surf` for this action, or null: { buf, gain, rate, synth (level of the synthesised layers) }
const OUT = { buf: null, gain: 1, rate: 1, synth: 1 };
export function pickStep(sys, surf, act, rnd) {
  const list = recordedSteps(sys, surf);
  if (!list) return null;
  const A = STEP_REC.action[act] || STEP_REC.action.walk;
  OUT.buf = list[sys.picker.pick('sr' + surf, list.length, rnd, 2)];
  const trim = Math.pow(10, (STEP_REC.trim[surf] || 0) / 20);
  OUT.gain = STEP_REC.gain * A[0] * trim;
  OUT.synth = STEP_REC.synth * trim;
  OUT.rate = A[1] * (1 + (rnd() * 2 - 1) * STEP_REC.spread);
  return OUT;
}
