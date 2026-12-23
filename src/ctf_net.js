// Capture the Flag's receiver checks past the shape (the design notes 3 and 4; the shape is ctf_wire.js
// cleanCtf / cleanBases called from net_validate*.js). Pure: the game passes what it knows.
//   snapshotFits(list, { m, id, lastTs, ts, has, bounds })   the 'ctf' belongs to this match, is not older than
//                       the last one taken, every carrier is in the roster and every flag is on the map
//   basesFit(bases, bounds)   both bases of a 'start' on the receiver's map
//   rateOk(budgets, sender, nowMs)   the per-sender budget (NET_LIMITS.ctfRate / ctfBurst)
import { CTF_WIRE as W } from './ctf_wire.js';
import { NET_LIMITS as L } from './config_net.js';
import { takeBudget } from './net_rate.js';

const PAD = 2; // m past the map bounds a flag may lie (a carrier pressed against the outer wall)

export const onMap = (x, z, b) => !b || (x >= b.minX - PAD && x <= b.maxX + PAD && z >= b.minZ - PAD && z <= b.maxZ + PAD);

export function snapshotFits(v, o) {
  if (o.m !== o.id) return false;
  if (Number.isFinite(o.lastTs) && Number.isFinite(o.ts) && o.ts < o.lastTs) return false;
  for (let i = 0; i < 2; i++) {
    const k = W.flag0 + i * W.per;
    if (v[k + 1] !== 0 && !o.has(v[k + 1])) return false;
    if (!onMap(v[k + 2] / 100, v[k + 4] / 100, o.bounds)) return false;
  }
  return true;
}

export const basesFit = (bases, bounds) => Array.isArray(bases) && bases.every((p) => onMap(p[0], p[2], bounds));

export const rateOk = (budgets, sender, now) => takeBudget(budgets, sender, now, 1, L.ctfRate, L.ctfBurst);
