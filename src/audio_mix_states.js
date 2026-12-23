// Mix states on the world path built in src/audio_mix.js (sfx, ambience and reverbs; never enemy footsteps,
// never UI): a gentle low-pass and level dip below MIX_STATES.lowHealth.below hp that recovers with health,
// a short dip when a round passes close, and the ambience bus dipping a little under nearby gunfire.
// Each sets AudioParam targets only when its target changes, so nothing here is per-frame automation spam.
import { MIX_STATES } from './config_audio.js';

const OPEN = 22000;

// { cutoff Hz, gain } of the world path at hp (pure); full health and above `below` -> open, 1
export function lowHealthTarget(hp, out = {}) {
  const L = MIX_STATES.lowHealth;
  const k = Number.isFinite(hp) && hp < L.below ? Math.min(1, Math.max(0, 1 - hp / L.below)) : 0;
  out.cutoff = OPEN * Math.pow(L.cutoff / OPEN, k);   // log interpolation: equal steps per hp in octaves
  out.gain = Math.pow(10, (L.dipDb * k) / 20);
  return out;
}

const T = {};
// per frame from AudioSys.update: hp of the local player (Infinity when dead, in the menu or not playing)
export function applyHealth(sys, hp) {
  if (!sys.stateF) return;
  lowHealthTarget(hp, T);
  if (sys._hpCut !== undefined && Math.abs(T.cutoff - sys._hpCut) < 40 && Math.abs(T.gain - sys._hpGain) < 0.005) return;
  sys._hpCut = T.cutoff; sys._hpGain = T.gain;
  const now = sys.ctx.currentTime, tau = MIX_STATES.lowHealth.tau;
  sys.stateF.frequency.setTargetAtTime(T.cutoff, now, tau);
  sys.stateG.gain.setTargetAtTime(T.gain, now, tau);
}

// a round passed `miss` m from the listener: a dip of MIX_STATES.nearMiss.ms on the world path
export function nearMiss(sys, miss) {
  const N = MIX_STATES.nearMiss;
  if (!sys.missG || !(miss <= N.miss)) return false;
  const g = sys.missG.gain, t = sys.ctx.currentTime, lo = Math.pow(10, N.dipDb / 20);
  g.cancelScheduledValues(t);
  g.setValueAtTime(g.value, t);
  g.linearRampToValueAtTime(lo, t + N.attack);
  g.setValueAtTime(lo, t + N.ms / 1000);
  g.linearRampToValueAtTime(1, t + N.ms / 1000 + N.attack * 4);
  return true;
}

// gunfire heard at `level` (its gain at the listener) arriving at AudioContext time `at`:
// bounded queue of pending envelopes merged within D.merge, projected onto ambDuck without allocations
const AMB_BP = new Float64Array(17);

function maxAmbLevel(q, t) {
  let hi = 0;
  for (let i = 0; i < q.count; i++) {
    const e = q.items[i];
    if (e.at <= t + 1e-6 && t < e.end - 1e-6 && e.level > hi) hi = e.level;
  }
  return hi;
}

function getAmbQueue(sys, maxQueue, now) {
  let q = sys._ambQ;
  if (!q) {
    const items = new Array(maxQueue);
    for (let i = 0; i < maxQueue; i++) items[i] = { at: 0, end: 0, level: 0 };
    q = { items, count: 0, lastNow: now };
    sys._ambQ = q;
  }
  if (now < q.lastNow) q.count = 0;
  q.lastNow = now;
  return q;
}

export function duckAmbience(sys, level, at) {
  const D = MIX_STATES.ambDuck;
  if (!sys.ambDuck || !(level >= D.minShot)) return false;
  const now = sys.ctx.currentTime;
  const when = Math.max(now, Number.isFinite(at) ? at : now);
  const k = Math.min(1, level);
  const maxQueue = D.maxQueue || 8;
  const q = getAmbQueue(sys, maxQueue, now);
  const prevAtNow = maxAmbLevel(q, now);

  // Prune expired envelopes in-place
  for (let i = q.count - 1; i >= 0; i--) {
    if (q.items[i].end <= now + 1e-6) {
      q.count--;
      if (i < q.count) {
        const tmp = q.items[i];
        q.items[i] = q.items[q.count];
        q.items[q.count] = tmp;
      }
    }
  }

  // Merge with an existing arrival within D.merge (40 ms)
  let merged = false;
  for (let i = 0; i < q.count; i++) {
    const e = q.items[i];
    if (Math.abs(e.at - when) <= (D.merge || 0.04)) {
      const oldAt = e.at, oldEnd = e.end, oldLvl = e.level;
      e.at = Math.min(e.at, when);
      e.end = Math.max(e.end, when + D.hold);
      e.level = Math.max(e.level, k);
      if (e.at === oldAt && e.end === oldEnd && e.level === oldLvl) return false;
      merged = true;
      break;
    }
  }

  if (!merged) {
    if (q.count < maxQueue) {
      const slot = q.items[q.count++];
      slot.at = when; slot.end = when + D.hold; slot.level = k;
    } else {
      let weakIdx = -1;
      for (let i = 0; i < q.count; i++) {
        if (weakIdx < 0 || q.items[i].level < q.items[weakIdx].level ||
            (q.items[i].level === q.items[weakIdx].level && q.items[i].at > q.items[weakIdx].at)) {
          weakIdx = i;
        }
      }
      if (weakIdx < 0 || k <= q.items[weakIdx].level) return false;
      const slot = q.items[weakIdx];
      slot.at = when; slot.end = when + D.hold; slot.level = k;
    }
  }

  const g = sys.ambDuck.gain;
  const relTau = D.release / 3;
  g.cancelScheduledValues(now);
  const nextAtNow = maxAmbLevel(q, now);
  let cur = prevAtNow;
  if (nextAtNow > 0 || nextAtNow !== prevAtNow) {
    g.setTargetAtTime(1 - (1 - D.gain) * nextAtNow, now, nextAtNow >= prevAtNow ? D.attack : relTau);
    cur = nextAtNow;
  }

  // Collect and sort future breakpoints (e.at and e.end strictly after now)
  let bpLen = 0;
  for (let i = 0; i < q.count; i++) {
    const e = q.items[i];
    if (e.at > now + 1e-6) AMB_BP[bpLen++] = e.at;
    if (e.end > now + 1e-6) AMB_BP[bpLen++] = e.end;
  }
  for (let i = 1; i < bpLen; i++) {
    const v = AMB_BP[i];
    let j = i - 1;
    while (j >= 0 && AMB_BP[j] > v) { AMB_BP[j + 1] = AMB_BP[j]; j--; }
    AMB_BP[j + 1] = v;
  }
  let lastT = now;
  for (let i = 0; i < bpLen; i++) {
    const tp = AMB_BP[i];
    if (tp - lastT <= 1e-6) continue;
    lastT = tp;
    const lvl = maxAmbLevel(q, tp);
    if (lvl !== cur) {
      g.setTargetAtTime(1 - (1 - D.gain) * lvl, tp, lvl > cur ? D.attack : relTau);
      cur = lvl;
    }
  }
  return true;
}
