// Capture the Flag on the wire (pure). The host sends { t: 'ctf', d: [...] }: one flat list
// of integers, so the boundary check is a length and a range per slot. The bases and the rules are not on the
// wire: the 'start' carries them once (and a late joiner's 'start' carries a snapshot too).
//   encode(state) -> number[]         decode(list, { bases, rules }) -> state | null
//   cleanCtf(list) -> number[] | null the host-only boundary check (net_validate.js)
//   cleanBases(v) -> [[x,y,z],[x,y,z]] | null
// Layout (version 1, 24 slots):
//   0 version   1 phase   2 winner (0 none, 1 blue, 2 red, 3 draw)   3-4 captures blue, red   5 clock (ms)
//   then per flag (blue at 6, red at 15): state, carrier id, x, y, z (cm), ms until it returns, seq, last event,
//   who did it
import { createState, FLAG, PHASE, EV, DRAW } from './ctf_rules.js';
import { NET_LIMITS } from './config_net.js';

// posMax: NET_LIMITS.pos in cm; idMax: NET_LIMITS.id (combatant ids); msMax: the longest match plus overtime
export const CTF_WIRE = Object.freeze({ version: 1, len: 24, flag0: 6, per: 9, posMax: NET_LIMITS.pos * 100, idMax: NET_LIMITS.id, msMax: 72 * 60 * 1000 });

const W = CTF_WIRE;
const int = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
const cm = (v) => Math.round(v * 100);

export function encode(st, out = []) {
  out.length = W.len;
  out[0] = W.version; out[1] = st.phase; out[2] = st.win < 0 ? 0 : st.win + 1;
  out[3] = st.score[0]; out[4] = st.score[1]; out[5] = Math.round(st.us / 1000);
  for (let i = 0; i < 2; i++) {
    const f = st.flags[i], o = W.flag0 + i * W.per;
    out[o] = f.s; out[o + 1] = f.s === FLAG.carried ? f.by : 0;
    out[o + 2] = cm(f.x); out[o + 3] = cm(f.y); out[o + 4] = cm(f.z);
    out[o + 5] = f.s === FLAG.dropped ? Math.max(0, Math.round((f.back - st.us) / 1000)) : 0;
    out[o + 6] = f.seq; out[o + 7] = f.ev; out[o + 8] = f.evId;
  }
  return out;
}

// every slot in range, or null
export function cleanCtf(v) {
  if (!Array.isArray(v) || v.length !== W.len || v[0] !== W.version) return null;
  if (!int(v[1], 0, PHASE.over) || !int(v[2], 0, 3) || !int(v[3], 0, 255) || !int(v[4], 0, 255) || !int(v[5], 0, W.msMax)) return null;
  for (let i = 0; i < 2; i++) {
    const o = W.flag0 + i * W.per;
    if (!int(v[o], 0, FLAG.dropped) || !int(v[o + 1], 0, W.idMax)) return null;
    if (!int(v[o + 2], -W.posMax, W.posMax) || !int(v[o + 3], -W.posMax, W.posMax) || !int(v[o + 4], -W.posMax, W.posMax)) return null;
    if (!int(v[o + 5], 0, W.msMax) || !int(v[o + 6], 0, 0xffff) || !int(v[o + 7], 0, EV.capture) || !int(v[o + 8], 0, W.idMax)) return null;
    if (v[o] === FLAG.carried && v[o + 1] === 0) return null;
  }
  return v.slice();
}

export function decode(v, { bases, rules } = {}) {
  const c = cleanCtf(v);
  if (!c) return null;
  const st = createState({ bases, rules });
  st.phase = c[1]; st.win = c[2] === 0 ? -1 : c[2] === 3 ? DRAW : c[2] - 1;
  st.score[0] = c[3]; st.score[1] = c[4]; st.us = c[5] * 1000;
  for (let i = 0; i < 2; i++) {
    const f = st.flags[i], o = W.flag0 + i * W.per;
    f.s = c[o]; f.by = c[o + 1]; f.x = c[o + 2] / 100; f.y = c[o + 3] / 100; f.z = c[o + 4] / 100;
    f.back = f.s === FLAG.dropped ? st.us + c[o + 5] * 1000 : 0;
    f.seq = c[o + 6]; f.ev = c[o + 7]; f.evId = c[o + 8];
  }
  return st;
}

// the two bases of a 'start': exactly two [x, y, z] within the coordinate limit
export function cleanBases(v, lim = 1e4) {
  if (!Array.isArray(v) || v.length !== 2) return null;
  const out = [];
  for (const p of v) {
    if (!Array.isArray(p) || p.length !== 3 || !p.every((n) => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= lim)) return null;
    out.push([p[0], p[1], p[2]]);
  }
  return out;
}
