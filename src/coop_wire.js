// Co-op Survival on the wire (pure). The host sends { t: 'coop', m, d: [...], ts }: one flat list
// of integers, so the boundary check is a length and a range per slot. The relay knows nothing of it.
//   encode(state) -> number[]      decode(list) -> state | null      cleanCoop(list) -> number[] | null
//   fits(list, { m, id, ts, lastTs, has }) belongs to this match, is not older than the last one, ids in the roster
// Layout (version 3, 48 slots; version 2 had the first 46 and no '3' in a man's state; version 1 the first 40):
//   0 version  1 phase  2 wave  3 wave kind  4 left  5 total  6 clock (ms)  7 score  8 last stand (ms)  9 revives
//   10.. four rows of the blue team: id, down | waiting | waiting after the second chance (0..3), progress (0..100),
//        times brought back, reviver's id
//   30.. four rows of the enemies: id, kind (1..6; 0: none yet)
//   38 mission won (0 | 1)  39 beacons charged so far
//   40 beacon (0 none, 1 charging, 2 full)  41 its charge (0..1000)  42 people in it  43..45 its x, y, z (dm)
//   46 second chance: time until everybody stands up (ms; 0: not running)  47 second chances used
import { COOP, KINDS, WAVE_KINDS } from './config_coop.js';
import { NET_LIMITS as L } from './config_net.js';
import { createCoop, PHASE } from './coop_rules.js';
import { takeBudget } from './net_rate.js';

export const COOP_WIRE = Object.freeze({ version: 3, len: 48, again: 46, chanceMax: 9, men: 10, menPer: 5, reds: 30, redPer: 2, rows: 4, msMax: 120000, scoreMax: 1e7, rvMax: 1e6, won: 38, beacon: 40, chargeMax: 1000, inMax: 8, posMax: 30000 });
const W = COOP_WIRE;
const int = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
const ms = (s) => Math.min(W.msMax, Math.max(0, Math.round(s * 1000)));

export function encode(st) {
  const d = new Array(W.len).fill(0);
  d[0] = W.version; d[1] = st.phase; d[2] = st.wave; d[3] = Math.max(0, WAVE_KINDS.indexOf(st.kind));
  d[4] = st.left; d[5] = st.total; d[6] = ms(st.clock); d[7] = Math.min(W.scoreMax, st.score); d[8] = ms(st.stand); d[9] = Math.min(W.rvMax, st.revives);
  Object.keys(st.men).map(Number).sort((a, b) => a - b).slice(0, W.rows).forEach((id, i) => {
    const m = st.men[id], o = W.men + i * W.menPer;
    d[o] = id; d[o + 1] = m.down ? 1 : m.wait > 0 ? (m.sc ? 3 : 2) : 0; d[o + 2] = Math.round(m.prog * 100); d[o + 3] = Math.min(W.rvMax, m.rv); d[o + 4] = m.by;
  });
  Object.keys(st.reds).map(Number).sort((a, b) => a - b).slice(0, W.rows).forEach((id, i) => {
    d[W.reds + i * W.redPer] = id; d[W.reds + i * W.redPer + 1] = KINDS.indexOf(st.reds[id]) + 1;
  });
  const b = st.beacon, dm = (v) => Math.min(W.posMax, Math.max(-W.posMax, Math.round(v * 10)));
  d[W.won] = st.won ? 1 : 0; d[W.won + 1] = Math.min(W.rvMax, st.beacons || 0);
  if (b) [d[W.beacon], d[W.beacon + 1], d[W.beacon + 2], d[W.beacon + 3], d[W.beacon + 4], d[W.beacon + 5]] = [b.done ? 2 : 1, Math.round(Math.min(1, Math.max(0, b.charge)) * W.chargeMax), Math.min(W.inMax, Math.max(0, b.in)), dm(b.x), dm(b.y), dm(b.z)];
  d[W.again] = ms(st.again || 0); d[W.again + 1] = Math.min(W.chanceMax, st.chance || 0);
  return d;
}

export function cleanCoop(v) {
  if (!Array.isArray(v) || v.length !== W.len || v[0] !== W.version) return null;
  if (!int(v[1], 0, PHASE.won) || !int(v[2], 0, COOP.waveMax) || !int(v[3], 0, WAVE_KINDS.length - 1)) return null;
  if (!int(v[4], 0, COOP.size.max) || !int(v[5], 0, COOP.size.max) || !int(v[6], 0, W.msMax) || !int(v[7], 0, W.scoreMax) || !int(v[8], 0, W.msMax) || !int(v[9], 0, W.rvMax)) return null;
  for (let i = 0; i < W.rows; i++) {
    const o = W.men + i * W.menPer, r = W.reds + i * W.redPer;
    if (!int(v[o], 0, L.id) || !int(v[o + 1], 0, 3) || !int(v[o + 2], 0, 100) || !int(v[o + 3], 0, W.rvMax) || !int(v[o + 4], 0, L.id)) return null;
    if (!int(v[r], 0, L.id) || !int(v[r + 1], 0, KINDS.length)) return null;
  }
  const o = W.beacon;
  if (!int(v[W.won], 0, 1) || !int(v[W.won + 1], 0, W.rvMax) || !int(v[o], 0, 2) || !int(v[o + 1], 0, W.chargeMax) || !int(v[o + 2], 0, W.inMax)) return null;
  for (let i = 3; i < 6; i++) if (!int(v[o + i], -W.posMax, W.posMax)) return null;
  if (!int(v[W.again], 0, W.msMax) || !int(v[W.again + 1], 0, W.chanceMax)) return null;
  return v.slice();
}

export function decode(list) {
  const v = cleanCoop(list);
  if (!v) return null;
  const men = {}, reds = {};
  for (let i = 0; i < W.rows; i++) {
    const o = W.men + i * W.menPer, r = W.reds + i * W.redPer;
    if (v[o]) men[v[o]] = { down: v[o + 1] === 1, wait: v[o + 1] >= 2 ? 1 : 0, sc: v[o + 1] === 3, prog: v[o + 2] / 100, rv: v[o + 3], by: v[o + 4] };
    if (v[r] && v[r + 1]) reds[v[r]] = KINDS[v[r + 1] - 1];
  }
  const o = W.beacon, beacon = v[o] ? { x: v[o + 3] / 10, y: v[o + 4] / 10, z: v[o + 5] / 10, charge: v[o + 1] / W.chargeMax, in: v[o + 2], done: v[o] === 2 } : null;
  return { ...createCoop(), phase: v[1], wave: v[2], kind: WAVE_KINDS[v[3]], left: v[4], total: v[5], clock: v[6] / 1000, score: v[7], stand: v[8] / 1000, revives: v[9], men, reds, won: v[W.won] === 1, beacons: v[W.won + 1], beacon, again: v[W.again] / 1000, chance: v[W.again + 1] };
}

export function fits(v, o) {
  if (o.m !== o.id || (Number.isFinite(o.lastTs) && Number.isFinite(o.ts) && o.ts < o.lastTs)) return false;
  for (let i = 0; i < W.rows; i++) {
    const man = v[W.men + i * W.menPer], by = v[W.men + i * W.menPer + 4], red = v[W.reds + i * W.redPer];
    if ((man && !o.has(man)) || (by && !o.has(by)) || (red && !o.has(red))) return false;
  }
  return true;
}

export const rateOk = (budgets, sender, now) => takeBudget(budgets, sender, now, 1, L.coopRate, L.coopBurst);
