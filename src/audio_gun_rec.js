// The recorded side of one gunshot (src/audio_events.js shot): which body recording plays (a pack variant of
// the weapon, never the same twice running, else the embedded recording), the independent jitter of
// body / mech / sub, the class's distant report, and the tail of the shooter's space (open, urban slapback,
// indoor, small room) crossfaded by the space weights, with the convolver sends turned down while a recorded
// tail plays so the space is not heard twice. One scratch record, reused: nothing here allocates per shot.
import { GUNS_AUDIO, GUN_TUNE, TAILS, MAP_AUDIO, SPACE_PROBE } from './config_audio.js';
import { classAudio, gunBodies, farKeys, shotJitter, EMBEDDED } from './audio_variants.js';
import { guessSpace } from './audio_space_probe.js';

const SPACES = ['open', 'urban', 'indoor', 'room'];
const L = {
  body: null, bodyGain: 1, bodyRate: 1, bodyAt: 0, mechGain: 1, mechRate: 1, mechAt: 0, subGain: 1, subRate: 1, subAt: 0,
  far: null, farGain: 1, farRate: 1, recorded: false,
  tailBuf: [null, null, null, null], tailGain: [0, 0, 0, 0], tailRate: 1, tailDelay: TAILS.delay, nTails: 0,
  sys: null, kind: '',
  tails: null, playTails: null,
};

// fill L for one shot of `kind`
export function gunLayers(sys, kind) {
  const G = GUNS_AUDIO[kind], B = sys.bank, rnd = sys.rnd, pack = sys.pack, T = GUN_TUNE[kind], C = classAudio(kind);
  shotJitter(rnd, L);
  L.sys = sys; L.kind = kind; L.nTails = 0;
  let key = null, body = null;
  if (pack && T && C) {
    key = sys.picker.item('g' + kind, gunBodies(kind), rnd);
    body = key && key !== EMBEDDED ? pack.get(key) : null;
  }
  if (body) {
    L.body = body; L.recorded = true;
    L.bodyGain *= G.body * C.body * T.gain * pack.gain(key);
    L.bodyRate *= T.rate;
  } else {
    L.body = B.body(kind); L.recorded = false;
    L.bodyGain *= G.body;
    L.bodyRate *= G.rate * (1 + (rnd() * 2 - 1) * G.vary);
  }
  const fk = pack && C ? sys.picker.item('f' + kind, farKeys(kind), rnd) : null, fb = fk ? pack.get(fk) : null;
  if (fb) { L.far = fb; L.farGain = C.farGain * pack.gain(fk); L.farRate = (1 + (G.far - 1) * 0.5) * (1 + (rnd() - 0.5) * 0.04); } else {
    L.far = B.far(); L.farGain = 1; L.farRate = G.far * (1 + (rnd() - 0.5) * 0.06);
  }
  return L;
}

// space weights of a source at (x, y, z) (feet): the cached probe, else the shelter grid and the map type
export function shotSpace(sys, x, y, z, srcIn, out, meta = null) {
  if (meta) {
    meta.probed = false;
    meta.delay = TAILS.delay;
    meta.enclosure = 0;
    meta.wallDist = SPACE_PROBE.reach;
  }
  if (sys.space && sys.space.read(x, y, z, sys.ctx.currentTime, out, meta)) return out;
  const W = sys.world;
  return guessSpace(srcIn || 0, (W.map || MAP_AUDIO.default).outdoor, out);
}

// indoor vs outdoor reverb send balance from space weights
export function roomSendBalance(w, out = {}) {
  out.inW = (w.room || 0) * 0.72 + (w.indoor || 0) * 1.15 + (w.urban || 0) * 0.35;
  out.outW = (w.open || 0) + (w.urban || 0) * 0.85 + (w.indoor || 0) * 0.2 + (w.room || 0) * 0.08;
  return out;
}

// choose the tails for space weights w; distGain: the shot's distance gain (0 for the player's own shot).
// Returns the multiplier for the voice's convolver sends.
L.tails = function tails(w, distGain, own, delay = TAILS.delay, lift = 1) {
  const sys = L.sys, pack = sys.pack, C = classAudio(L.kind);
  L.nTails = 0;
  L.tailDelay = Number.isFinite(delay) ? delay : TAILS.delay;
  if (!pack || !C) return 1;
  const grow = own ? TAILS.own * lift : Math.min(TAILS.growMax, Math.pow(1 / Math.max(1e-3, distGain), TAILS.grow));
  for (let i = 0; i < SPACES.length; i++) {
    const s = SPACES[i], k = w[s];
    if (!(k >= TAILS.minWeight)) continue;
    const key = sys.picker.item('t' + s, TAILS[s].keys, sys.rnd), b = key ? pack.get(key) : null;
    if (!b) continue;
    L.tailBuf[L.nTails] = b;
    L.tailGain[L.nTails] = TAILS[s].gain * k * C.tail * grow * pack.gain(key);
    L.nTails++;
  }
  L.tailRate = C.tailRate * (1 + (sys.rnd() - 0.5) * 0.04);
  return L.nTails ? TAILS.sendKeep : 1;
};

L.playTails = function playTails(v) {
  for (let i = 0; i < L.nTails; i++) L.sys.voices.layer(v, L.tailBuf[i], L.tailGain[i], L.tailRate, L.tailDelay + L.bodyAt);
  L.nTails = 0;
};
