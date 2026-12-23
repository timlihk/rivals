// A recorded shout in the world (pack voice_*): placed, occluded and reverberant like a shot, on the sfx bus. Returns
// false when the recording is not decoded yet (it is queued) or no voice is free.
import { PRIORITY } from './config_audio.js';
import { FOE_VOICE } from './config_foe_voice.js';
import { tierOf } from './audio_voice.js';

const P = { dist: 0, gain: 1, delay: 0, cutoff: 1e9, near: 1, mech: 1, thump: 1, send: 0, sendIn: 0, sendOut: 0, occl: 0, back: 0, srcIn: 0 };

export function shout(sys, key, pos, gain, rate = 1, delay = 0) {
  if (!sys || !sys.live() || !sys.pack || !(gain > 0)) return false;
  const buf = sys.pack.get(key);
  if (!buf) return false;
  sys.world.place(pos.x, pos.y, pos.z, FOE_VOICE.reach, P);
  const g = gain * sys.pack.gain(key) * P.gain;
  const v = sys.voices.open({ prio: PRIORITY.shout * P.gain, tier: tierOf(PRIORITY.shout), at: sys.ctx.currentTime + P.delay + delay,
    dur: buf.duration / rate, pos, gain: g, cutoff: P.cutoff, sendIn: P.sendIn, sendOut: P.sendOut });
  if (!v) return false;
  sys.voices.layer(v, buf, 1, rate);
  return true;
}
