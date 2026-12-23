// The 'vo' message: a host bot's perception callout for the clients (pure; tests in test/voice_wire.test.mjs).
//   { t: 'vo', s: bot id, k: index into VOICE_KINDS (< WIRE_KINDS), m: match id, p?: [x, y, z] the subject }
// Wire checklist: shapes and ranges at the boundary
// (src/net_validate.js SCHEMA.vo), host only (HOST_ONLY, from the relay-stamped sender), timestamps through
// playable. acceptVo adds what needs the game: this match and live play, the speaker a living bot the host owns,
// a position inside the map, at most one 'vo' per bot per VOICE.wireMinGap and a per-sender token budget
// (NET_LIMITS.voRate / voBurst). The host sends one line of a kind per team per VOICE.wireKindGap (voKindOk) and
// through the same budget (voSendOk), so honest play is never cut.
// Location words are made by each receiver for its own listener (src/voice_place.js).
import { VOICE, VOICE_KINDS, WIRE_KINDS } from './config_voice.js';
import { NET_LIMITS as L } from './config_net.js';
import { takeBudget } from './net_rate.js';

const round = (v, k) => Math.round(v * k) / k;

export function wireKind(kind) {
  const k = VOICE_KINDS.indexOf(kind);
  return k >= 0 && k < WIRE_KINDS ? k : -1;
}

// kind name, bot id, optional { x, y, z }, match id -> the message, or null for a kind that does not travel
export function encodeVo(kind, s, pos, m = 0, cfg = VOICE) {
  const k = wireKind(kind);
  if (k < 0 || !Number.isInteger(s)) return null;
  const msg = { t: 'vo', s, k, m: Number.isInteger(m) && m >= 0 ? m : 0 };
  if (pos && Number.isFinite(pos.x) && Number.isFinite(pos.y) && Number.isFinite(pos.z)) {
    msg.p = [round(pos.x, cfg.wireRound), round(pos.y, cfg.wireRound), round(pos.z, cfg.wireRound)];
  }
  return msg;
}

// the host's gate per team and kind (kinds: a Map kept for the match; now in s): at the start of a fight every bot
// spots every enemy within a second, and a client could say only one of those lines anyway
export function voKindOk(kinds, team, kind, now, cfg = VOICE) {
  const key = team + ':' + kind, last = kinds.get(key);
  if (last !== undefined && now - last < cfg.wireKindGap) return false;
  kinds.set(key, now);
  return true;
}

// the host's own send budget (budget: a Map kept for the match; now in s): the receivers' limit, spent first here
export function voSendOk(budget, now) {
  return takeBudget(budget, 'host', now * 1000, 1, L.voRate, L.voBurst);
}

const inside = (p, b) => !b || (p[0] >= b.minX && p[0] <= b.maxX && p[2] >= b.minZ && p[2] <= b.maxZ);

// a cleaned 'vo' -> { kind, speaker, pos } or null.
//   ctx { roster, hostId, from (relay sender), last: Map bot -> s, budget: Map sender -> bucket, now (s),
//         matchId, live, bounds? { minX, maxX, minZ, maxZ } }
export function acceptVo(d, ctx, cfg = VOICE) {
  if (!d || d.t !== 'vo' || !(d.k >= 0 && d.k < WIRE_KINDS) || !ctx) return null;
  if (ctx.from !== ctx.hostId || !ctx.live || d.m !== ctx.matchId) return null;
  const c = ctx.roster && ctx.roster.get(d.s);
  if (!c || c.kind !== 'bot' || c.owner !== ctx.hostId || !c.ent || c.ent.alive === false) return null;
  if (Array.isArray(d.p) && !inside(d.p, ctx.bounds)) return null;
  if (ctx.now - (ctx.last.get(d.s) ?? -1e9) < cfg.wireMinGap) return null;
  if (!takeBudget(ctx.budget, ctx.from, ctx.now * 1000, 1, L.voRate, L.voBurst)) return null;
  ctx.last.set(d.s, ctx.now);
  const pos = Array.isArray(d.p) ? { x: d.p[0], y: d.p[1], z: d.p[2] } : null;
  return { kind: VOICE_KINDS[d.k], speaker: d.s, pos };
}
