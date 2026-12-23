// Recorded layers from the sound pack for weapon handling (reload / draw events), explosions and UI / round
// stingers. Each function returns false when nothing recorded is ready, and the caller then plays today's
// embedded recording or synthesis, so a missing pack or a failed decode changes nothing audible.
import { HANDLING, UI_REC, EXPLO_REC, PRIORITY, SPACE } from './config_audio.js';
import { tierOf } from './audio_voice.js';
import { posOf } from './audio_util.js';
import { fadeBetween } from './audio_space.js';
import { cat } from './audio_events.js';

const P = { dist: 0, gain: 1, delay: 0, cutoff: 1e9, near: 1, mech: 1, thump: 1, send: 0, sendIn: 0, sendOut: 0, occl: 0, back: 0, srcIn: 0 };

// a decoded buffer for a HANDLING key ('*name' = the embedded recording), or null (queued if in the pack)
function buf(sys, key) {
  if (key[0] === '*') return (sys.bank && sys.bank.samples[key.slice(1)]) || null;
  return sys.pack ? sys.pack.get(key) : null;
}
const level = (sys, key) => (key[0] === '*' || !sys.pack ? 1 : sys.pack.gain(key));

// a voice for a handling sound of src (entity / point, placed and quiet) or of the player (src null)
function handVoice(sys, src, gain, dur) {
  const now = sys.ctx.currentTime;
  if (src && (src.body || Number.isFinite(src.x))) {
    const p = posOf(src, 1.2), k = sys.world.relation(src.team) === 'mate' ? SPACE.mate : 1;
    sys.world.place(p.x, p.y, p.z, SPACE.handling * k, P);
    return sys.voices.open({ prio: PRIORITY.misc * P.gain, tier: tierOf(PRIORITY.misc), at: now + P.delay, dur, pos: p, gain: gain * P.gain, cutoff: P.cutoff, sendIn: P.sendIn, sendOut: P.sendOut });
  }
  return sys.voices.open({ prio: PRIORITY.own, tier: tierOf(PRIORITY.own), at: now, dur, pos: null, gain, cutoff: 0, sendIn: 0.05, sendOut: 0.05 });
}

// event: a HANDLING name. One variant (no immediate repeat) among the decoded ones; swap layers every key
// (raise and cloth) and a selector click as the weapon settles.
export function handlingRec(sys, event, src = null) {
  const H = HANDLING[event];
  if (!H || !sys.live()) return false;
  const all = event === 'swap';
  let n = 0, pickKey = null;
  for (const k of H.keys) if (buf(sys, k)) n++;
  if (!n || (all && n < H.keys.length)) return false;
  if (!all) {
    let i = sys.picker.pick('h' + event, n, sys.rnd);
    for (const k of H.keys) if (buf(sys, k) && i-- === 0) { pickKey = k; break; }
  }
  const v = handVoice(sys, src, H.gain * cat(sys, 'handling'), 0.9);
  if (!v) return true;
  const rate = () => 1 + (sys.rnd() - 0.5) * 0.06;
  if (all) {
    for (const k of H.keys) sys.voices.layer(v, buf(sys, k), level(sys, k), rate());
    const S = HANDLING.selector, sk = sys.picker.item('hsel', S.keys, sys.rnd), sb = sk && buf(sys, sk);
    if (sb) sys.voices.layer(v, sb, (S.gain / H.gain) * level(sys, sk), rate(), 0.32);
  } else sys.voices.layer(v, buf(sys, pickKey), level(sys, pickKey), rate());
  return true;
}

// a UI clip or stinger (UI bus, never pooled or ducked); false when not decoded
export function uiRec(sys, name) {
  const U = UI_REC[name];
  if (!U || !sys.live() || !sys.pack) return false;
  const b = sys.pack.get(U[0]);
  if (!b) return false;
  const ctx = sys.ctx, s = ctx.createBufferSource(), g = ctx.createGain();
  s.buffer = b; g.gain.value = U[1] * sys.pack.gain(U[0]);
  s.connect(g); g.connect(sys.uiBus);
  s.onended = () => { try { s.disconnect(); g.disconnect(); } catch (e) { /* already */ } };
  s.start();
  return true;
}

// is a recorded explosion ready? (the synthesised one then steps back to EXPLO_REC.synth)
export function exploReady(sys) {
  if (!sys.pack) return false;
  return EXPLO_REC.close.some((k) => !!sys.pack.get(k));
}

// recorded close / far explosion crossfaded by distance d, plus falling debris near by, into voice v
// (null: the player's own position, an unplaced voice is opened); delay: the voice's own start offset
export function exploRec(sys, v, d) {
  const E = EXPLO_REC, pack = sys.pack;
  if (!pack) return false;
  const vv = v || sys.voices.open({ prio: PRIORITY.explosion, tier: tierOf(PRIORITY.explosion), at: sys.ctx.currentTime, dur: 3, pos: null, gain: 1, cutoff: 0, sendIn: 0.1, sendOut: 0.2 });
  if (!vv) return false;
  const near = fadeBetween(d, E.fade[0], E.fade[1]);
  const ck = sys.picker.item('xc', E.close, sys.rnd), fk = sys.picker.item('xf', E.far, sys.rnd);
  const cb = ck && pack.get(ck), fb = fk && pack.get(fk);
  const rate = 1 + (sys.rnd() - 0.5) * 0.08;
  if (cb && near > 0.02) sys.voices.layer(vv, cb, E.gain * near * pack.gain(ck), rate);
  if (fb && near < 0.98) sys.voices.layer(vv, fb, E.gain * (1 - near) * pack.gain(fk), rate);
  if (d < E.debrisNear) {
    const dk = sys.picker.item('xd', E.debris, sys.rnd), db = dk && pack.get(dk);
    if (db) sys.voices.layer(vv, db, E.debrisGain * pack.gain(dk) * (1 - d / E.debrisNear), 1 + (sys.rnd() - 0.5) * 0.1, E.debrisDelay);
  }
  return !!(cb || fb);
}
