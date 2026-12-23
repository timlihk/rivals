// Wire packing & boundary validation for host-synced match-end extended stats (pure: no DOM, no THREE).
//   mx (optional field on team/Hold 'end' and 'sc'):
//     [[id, assists, longest, bestStreak, aliveS, cap, def, holdS], ...]
//   me (host-only message for 1v1 online duel match end):
//     { t: 'me', ts, rows: [[id, k, d, dmg, sh, hi, hd, longest, bestStreak, aliveS], ...] }
import { TEAM } from './config_team.js';
import { NET_LIMITS as L } from './config_net.js';
import { MATCHEND } from './config_matchend.js';

const isId = (x) => Number.isInteger(x) && x > 0 && x <= L.id;
const isIntIn = (x, hi) => Number.isInteger(x) && x >= 0 && x <= hi;
const clamp = (v, hi) => Math.min(hi, Math.max(0, Math.round(Number.isFinite(v) ? v : 0)));

// Pack extended per-player rows for team / Hold matches.
export function packExtraRows({ ids = [], tracker = null, holdBoard = null } = {}) {
  const tr = tracker || {};
  const hb = holdBoard && holdBoard.byId ? holdBoard.byId : null;
  return [...new Set(ids)].filter(isId).sort((a, b) => a - b).slice(0, TEAM.scRowsMax).map((id) => {
    const h = hb && hb[id] ? hb[id] : null;
    return [
      id,
      clamp(tr.assists?.[id], MATCHEND.mxMaxVal),
      clamp(tr.longest?.[id], MATCHEND.mxMaxDistM),
      clamp(tr.bestStreak?.[id], MATCHEND.mxMaxVal),
      clamp(tr.aliveS?.[id], MATCHEND.mxMaxTimeS),
      clamp(h?.cap, MATCHEND.mxMaxVal),
      clamp(h?.def, MATCHEND.mxMaxVal),
      clamp(h?.time, MATCHEND.mxMaxTimeS),
    ];
  });
}

// Validate mx field from 'end' / 'sc' -> cleaned rows or null.
export function cleanExtraRows(v) {
  if (!Array.isArray(v) || v.length > TEAM.scRowsMax) return null;
  const seen = new Set(), out = [];
  for (let i = 0; i < v.length; i++) {
    const r = v[i];
    if (!Array.isArray(r) || r.length !== MATCHEND.mxCols || !isId(r[0]) || seen.has(r[0])) return null;
    if (!isIntIn(r[1], MATCHEND.mxMaxVal) || !isIntIn(r[2], MATCHEND.mxMaxDistM) || !isIntIn(r[3], MATCHEND.mxMaxVal)
      || !isIntIn(r[4], MATCHEND.mxMaxTimeS) || !isIntIn(r[5], MATCHEND.mxMaxVal)
      || !isIntIn(r[6], MATCHEND.mxMaxVal) || !isIntIn(r[7], MATCHEND.mxMaxTimeS)) return null;
    seen.add(r[0]);
    out.push([r[0], r[1], r[2], r[3], r[4], r[5], r[6], r[7]]);
  }
  return out;
}

export function extraById(mx) {
  const out = {};
  if (!Array.isArray(mx)) return out;
  for (let i = 0; i < mx.length; i++) {
    const r = mx[i];
    if (!Array.isArray(r) || r.length !== MATCHEND.mxCols) continue;
    out[r[0]] = { a: r[1], longest: r[2], bestStreak: r[3], aliveS: r[4], cap: r[5], def: r[6], holdS: r[7] };
  }
  return out;
}

// Extract full stats including shots and hits from existing host st rows [id, dmg, sh, hi, hd].
export function fullStatsById(st) {
  const out = {};
  if (!Array.isArray(st)) return out;
  for (let i = 0; i < st.length; i++) {
    const r = st[i];
    if (!Array.isArray(r) || r.length !== 5) continue;
    const sh = r[2], hi = Math.min(r[3], sh);
    out[r[0]] = { dmg: r[1], shots: sh, hits: hi, heads: Math.min(r[4], hi), acc: sh > 0 ? hi / sh : null };
  }
  return out;
}

// Pack authoritative host rows for 1v1 online duel match end.
export function packDuelEndRows({ ids = [], tracker = null, shots = {}, dmgByShooter = {} } = {}) {
  const tr = tracker || {};
  return [...new Set(ids)].filter(isId).sort((a, b) => a - b).slice(0, L.meRows).map((id) => {
    const s = shots[id] || {};
    const sh = clamp(s.sh, MATCHEND.mxMaxVal);
    const hi = Math.min(sh, clamp(s.hi, MATCHEND.mxMaxVal));
    const hd = Math.min(hi, clamp(s.hd, MATCHEND.mxMaxVal));
    return [
      id,
      clamp(tr.kills?.[id], MATCHEND.mxMaxVal),
      clamp(tr.deaths?.[id], MATCHEND.mxMaxVal),
      clamp(dmgByShooter[id] ?? tr.dmg?.[id], MATCHEND.mxMaxVal),
      sh,
      hi,
      hd,
      clamp(tr.longest?.[id], MATCHEND.mxMaxDistM),
      clamp(tr.bestStreak?.[id], MATCHEND.mxMaxVal),
      clamp(tr.aliveS?.[id], MATCHEND.mxMaxTimeS),
    ];
  });
}

// Validate host-only duel match-end message 'me' -> cleaned { t, ts, rows } or null.
export function cleanDuelEndMsg(d) {
  if (!d || typeof d !== 'object' || Array.isArray(d) || d.t !== 'me') return null;
  if (typeof d.ts !== 'number' || !Number.isFinite(d.ts) || Math.abs(d.ts) > 1e15) return null;
  if (!Array.isArray(d.rows) || d.rows.length < 1 || d.rows.length > L.meRows) return null;
  const seen = new Set(), rows = [];
  for (let i = 0; i < d.rows.length; i++) {
    const r = d.rows[i];
    if (!Array.isArray(r) || r.length !== MATCHEND.meCols || !isId(r[0]) || seen.has(r[0])) return null;
    if (!isIntIn(r[1], MATCHEND.mxMaxVal) || !isIntIn(r[2], MATCHEND.mxMaxVal) || !isIntIn(r[3], MATCHEND.mxMaxVal)
      || !isIntIn(r[4], MATCHEND.mxMaxVal) || !isIntIn(r[5], MATCHEND.mxMaxVal) || !isIntIn(r[6], MATCHEND.mxMaxVal)
      || !isIntIn(r[7], MATCHEND.mxMaxDistM) || !isIntIn(r[8], MATCHEND.mxMaxVal) || !isIntIn(r[9], MATCHEND.mxMaxTimeS)) return null;
    seen.add(r[0]);
    const hi = Math.min(r[5], r[4]);
    const hd = Math.min(r[6], hi);
    rows.push([r[0], r[1], r[2], r[3], r[4], hi, hd, r[7], r[8], r[9]]);
  }
  return { t: 'me', ts: d.ts, rows };
}

export function duelEndById(rows) {
  const out = {};
  if (!Array.isArray(rows)) return out;
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (!Array.isArray(r) || r.length !== MATCHEND.meCols) continue;
    const sh = r[4], hi = r[5];
    out[r[0]] = {
      k: r[1], d: r[2], dmg: r[3], shots: sh, hits: hi, heads: r[6],
      acc: sh > 0 ? hi / sh : null,
      longest: r[7], bestStreak: r[8], aliveS: r[9],
    };
  }
  return out;
}
