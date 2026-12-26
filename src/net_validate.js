import { PRACTICE } from './config_practice.js';
import { restOwner, validRest } from './corpse_rest.js';
// Boundary checks of in-match network messages (pure: no THREE / DOM; tests in test/net_validate.test.mjs).
//   cleanMsg(d)                         a new message with only known, well-formed fields, or null
//   senderOk(d, f, roster, hostId, mode) may member f say this? (the relay stamps f; it is never trusted from d)
//   maxDamage(w, lethal)                the most one 'hit' of weapon w can do (a sanity cap on the victim's side)
// Numbers must be finite and inside NET_LIMITS, vectors exactly three numbers, weapon ids known, lists capped.
// Optional state fields that a trimmed team-mode 'st' / 'S' leaves out get their defaults here (ST_DEFAULTS),
// so the sender and every receiver agree on them.
// LOBBY_TYPES (and a 'start' / 'end' of a team match) belong to the lobby code (next phase): they pass through
// untouched here and are validated there (net_game.js _onLobbyMsg).
import { WEAPONS, GRENADE } from './config.js';
import { NET_LIMITS as L } from './config_net.js';
import { cleanPs } from './match_stats.js';
import { cleanDuelEndMsg } from './matchend_net.js';
import { SKIP, cleanSpecial, cleanBeam, cleanDown } from './specials_logic.js';

import { MAX_RELOAD, validReload } from './net_reload.js';
import { NEUTRAL_MOVE, validMove } from './move_net.js';
// Hold mode's 18-byte snapshot (src/dom_wire.js): host-only, length + version + every field in range
import { cleanDom } from './dom_wire.js';
// kill-streak rewards: the host's snapshot, players' requests, the two reward weapons (src/streaks_wire.js)
import { cleanKs, KU_KINDS } from './streaks_wire.js';
import { STREAK_WEAPONS as KSW, STRIKE as KS_STRIKE, SENTRY as KS_SENTRY } from './config_streaks.js';
import { WIRE_KINDS } from './config_voice.js';
import { KILLCAM } from './config_killcam.js';
// Capture the Flag's snapshot (src/ctf_wire.js): host-only, 24 integers each in range
import { cleanCtf, cleanBases } from './ctf_wire.js';
import { cleanCoop } from './coop_wire.js'; // Co-op Survival's snapshot: host-only, 40 integers each in range
// the one touch-preset list (src/touch_profile.js); the wire accepts it, plus 'mouse' for the desktop preset
import { order as TOUCH_ORDER } from './touch_profile.js';

export const LOBBY_TYPES = new Set(['lobby', 'want', 'ros', 'sc', 'prep', 'prepProg']);
export const ST_DEFAULTS = { vx: 0, vy: 0, vz: 0, pitch: 0, g: 1, hp: 100, a: 1, fx: 0, mv: NEUTRAL_MOVE };
const HOST_ONLY = new Set(['start', 'round', 'end', 'S', 'lobby', 'ros', 'sc', 'dom', 'ctf', 'coop', 'opts', 'prep', 'prepProg', 'me', 'ks', 'vo']);
const SHOOTER = new Set(['fire', 'proj', 'nade', 'stk', 'boom', 'pboom', 'stkb', 'hit', 'pass', 'mark']); // spoken for combatant s by its owner
const KINDS = new Set(['rocket', 'bolt', 'arrow', 'homing', 'frost', 'disc']);
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const WEAPON_IDS = new Set(Object.keys(WEAPONS));
const HIT_WEAPONS = new Set([...WEAPON_IDS, 'grenade', 'dronebomb', KSW.strike, KSW.sentry]); // dronebomb: the spy drone's frag; airstrike / sentry: kill-streak rewards
const BAD = Symbol('bad');

// field checkers: value -> clean value or BAD
const num = (lim) => (v) => (typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= lim ? v : BAD);
const pos = (lim) => (v) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= lim ? v : BAD);
const int = (lo, hi) => (v) => (Number.isInteger(v) && v >= lo && v <= hi ? v : BAD);
const bit = (v) => (v === 1 || v === true ? 1 : v === 0 || v === false ? 0 : BAD);
const bool = (v) => (v === true || v === 1 ? true : v === false || v === 0 ? false : BAD);
const oneOf = (set) => (v) => (typeof v === 'string' && set.has(v) ? v : BAD);
const str = (max) => (v) => (typeof v === 'string' && v.length <= max ? v : BAD);
const vec = (lim) => (v) => (Array.isArray(v) && v.length === 3 && v.every((x) => typeof x === 'number' && Number.isFinite(x) && Math.abs(x) <= lim) ? [v[0], v[1], v[2]] : BAD);
const weapon = oneOf(WEAPON_IDS);
const id = int(0, L.id);
const objId = int(0, L.objId);
const ts = num(1e15);
const P = vec(L.pos), V = vec(L.vel);
const obj = (v) => (v && typeof v === 'object' ? v : BAD); // a team 'start' rules / sc: checked by net_validate_lobby.js

const STATE = {
  req: { x: num(L.pos), y: num(L.pos), z: num(L.pos), yaw: num(L.yaw), w: weapon, l: int(0, L.life) },
  opt: { vx: num(L.vel), vy: num(L.vel), vz: num(L.vel), pitch: num(L.pitch), g: bit, hp: pos(L.hp), a: bit, fx: int(0, L.fx), rl:int(0, MAX_RELOAD), mv: v => validMove(v) ? v : BAD, sg: v => cleanSpecial(v, 'g'), sd: v => cleanSpecial(v, 'd'), ss: v => cleanSpecial(v, 's'), sb: cleanBeam, se: cleanBeam, sx: cleanDown },
};
const INFO = { weapon: oneOf(new Set([...HIT_WEAPONS, 'fall'])), head: bool, lethal: bool, timeout: bool, self: bool, by: id };

const touchCaps = new Set(TOUCH_ORDER);
const SCHEMA = {
  touchPreset: { req: { preset: oneOf(new Set([...TOUCH_ORDER, 'mouse'])), ts }, opt: { cap: oneOf(touchCaps) } },
  st: { req: { ...STATE.req, ts }, opt: { ...STATE.opt, pr:int(0,PRACTICE.all), r: int(0, 1e6), pg: pos(L.ping) }, def: ST_DEFAULTS },
  fire: { req: { w: weapon, m: P, e: (v) => list(v, L.ends, P, true), s: id, ts } },
  pass: { req: { v:id, s:id, l:int(0,L.life), m:int(0,L.objId), r:int(0,L.objId), w:weapon,
    p:P, dir:vec(1), k:pos(1), speed:pos(L.dmg), ts }, opt:{ vt:ts } },
  proj: { req: { k: oneOf(KINDS), w: weapon, p: P, v: V, id: objId, s: id, ts }, opt: { tg: id } },
  nade: { req: { p: P, v: V, id: objId, s: id, ts }, opt: { k: weapon, held: bit, fuse: pos(GRENADE.fuse), m:int(0,L.objId), r:int(0,L.objId), dr: bit } },
  stk: { req: { p: P, v: V, id: objId, s: id, ts } },
  boom: { req: { id: objId, p: P, s: id, ts }, opt:{ frag:bit, m:int(0,L.objId), r:int(0,L.objId) } },
  pboom: { req: { id: objId, p: P, s: id, ts } },
  stkb: { req: { id: objId, p: P, s: id, ts } },
  hurtAck: { req: { v:id, s:id, l:int(0,L.life), q:int(1,L.objId), loss:pos(L.hp), kill:bool, ts } },
  hit: {
    req: { v: id, s: id, l: int(0, L.life), dmg: pos(L.dmg), w: oneOf(HIT_WEAPONS), x: num(L.pos), z: num(L.pos), ts },
    opt: { q:int(1,L.objId), limb: bit, leg: bit, pressure: pos(1), head: bool, lethal: bool, vt: ts, r: int(0, 1e6), dk: bit }, def: { head: false, lethal: false },
  },
  kill: { req: { v: id, s: id, ts }, opt: { l: int(0, L.life), w: str(L.str), head: bool, lethal: bool, r: int(0, 1e6), info: cleanInfo } },
  dead: { req: { v: id, s: id, ts }, opt: { l: int(0, L.life), r: int(0, 1e6), info: cleanInfo, kc: bit } }, // kc: the guest can show its kill replay (src/mode_duel.js)
  start: { req: { id: int(0, 1e9), map: str(L.str), ts }, opt: { wx: str(L.str), ws: pos(4294967295), mode: oneOf(new Set(['duel', 'tdm', 'hold', 'ctf', 'coop'])), roster: cleanRoster, t0: ts, dur: pos(1e9), rules: obj, sc: obj, pts: cleanPts, limit: int(1, 255), dom: cleanDomField, bases: cleanBasesField, caps: int(1, 255), ctf: cleanCtfField, coop: cleanCoopField, rp: str(L.str), rff: bool, wn: int(1, 99), noAssist: bool, drone: str(L.str), wc: int(0, 2), wt: pos(1e15) } },
  // Hold mode's rules snapshot: the body is checked byte by byte (dom_wire.js cleanDom)
  dom: { req: { d: cleanDomField, ts } },
  // Capture the Flag's rules snapshot: 24 integers, each slot range-checked (ctf_wire.js cleanCtf)
  ctf: { req: { d: cleanCtfField, m: int(0, 1e9), ts } },
  // Co-op Survival's snapshot (coop_wire.js cleanCoop)
  coop: { req: { d: cleanCoopField, m: int(0, 1e9), ts } },
  round: { req: { n: int(0, 1e6), flip: bool, ia: int(0, 64), ib: int(0, 64), ts } },
  end: { req: { w: oneOf(new Set(['host', 'guest', 'draw'])), ts }, opt: { n: int(0, 1e6), timeout: bool, info: cleanInfo, x: pos(KILLCAM.duelExtraMax) } }, // x: s the round end grows for a kill replay
  ver: { req: { v: str(L.str), ts }, opt: { q: bit } },
  // a duel host's menu choices, shown read-only to the guest before the match (src/menu_net.js)
  opts: { req: { ts }, opt: { map: str(L.str), wx: str(L.str), rp: str(L.str), wn: int(1, 99), drone: str(L.str) } },
  rest: { req: { m: int(0, 1e9), v: id, l: int(0, L.life), pose: a => validRest(a) ? a.slice() : BAD, ts } },
  dx: { req: { r: int(0, 1e9), ts }, opt: { i: int(0, L.dxObj), s: int(1, L.dxLevel), p: P, v: vec(1), a: (v) => list(v, L.dxList, int(0, L.dxObj), true),
    m: (v) => list(v, L.dxMarks, int(-L.dxMarkInt, L.dxMarkInt), true), w: bit,
    b: (v) => list(v, L.dxStruct, int(-L.dxMarkInt, L.dxMarkInt), true), q: bit } }, // b: structural records, q: a burst for the host (src/struct.js) // src/destruct.js; m: building damage marks (src/damage.js)
  again: { req: { ts }, opt: { a: bit } }, // a guest's restart request; a: 0 is the host's "keep playing" (src/duel_restart.js)
  ku: { req: { k: oneOf(new Set(KU_KINDS)), ts }, opt: { p: P, y: num(L.yaw), i: int(1, 1e6), o: id, s: id, dmg: pos(L.dmg), w: oneOf(HIT_WEAPONS) } },
  ready: { req: { id: int(0, 1e9), ts } },
  quit: { req: { ts } },
  vo: { req: { s: id, k: int(0, WIRE_KINDS - 1), m: int(0, 1e9), ts }, opt: { p: P } }, // a host bot's callout (src/voice_wire.js)
  mark: { req: { s: id, p: P, m: int(0, 1e9), ts } }, // a team ping: placer, point, match (src/ping.js; receipt rules in net_validate_play.js)
};

// a Hold 'dom' snapshot inside a 'start' (a late join): the bytes, or BAD when they are not one
function cleanDomField(v) { const b = cleanDom(v); return b ? Array.from(b) : BAD; }

// Capture the Flag: the snapshot (also inside a late joiner's 'start') and the two bases of a 'start'
function cleanCtfField(v) { return cleanCtf(v) || BAD; }
function cleanCoopField(v) { return cleanCoop(v) || BAD; }
function cleanBasesField(v) { return cleanBases(v, L.pos) || BAD; }

// the three capture points of a Hold match's 'start' (three [x, y, z]): bad entries drop the field
function cleanPts(v) {
  if (!Array.isArray(v) || v.length !== 3) return BAD;
  const out = [];
  for (const p of v) {
    const c = vec(L.pos)(p);
    if (c === BAD) return BAD;
    out.push(c);
  }
  return out;
}

// a duel kill's info { weapon, head, lethal, ... }: bad fields are left out, never the whole message
function cleanInfo(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return BAD;
  const out = {};
  for (const k in INFO) if (own(v, k)) { const c = INFO[k](v[k]); if (c !== BAD) out[k] = c; }
  return out;
}

// a list of at most max items, each cleaned (whole: every item must pass, else drop the bad ones)
function list(v, max, check, whole) {
  if (!Array.isArray(v) || v.length > (whole ? max : L.objId)) return BAD;
  const out = [];
  for (const x of v.slice(0, max)) {
    const c = check(x);
    if (c === BAD || c === null) { if (whole) return BAD; continue; }
    out.push(c);
  }
  return out;
}

// copy the fields a schema knows from d (an object) into a new object; null if a required one is bad
function clean(d, sc) {
  if (!d || typeof d !== 'object' || Array.isArray(d)) return BAD;
  const out = {};
  for (const k in sc.req || {}) {
    const v = own(d, k) ? sc.req[k](d[k]) : BAD;
    if (v === BAD) return null;
    out[k] = v;
  }
  for (const k in sc.opt || {}) {
    if ((k === 'mv' || k === 'rl') && own(d, k) && d[k] == null) return null;
    if (!own(d, k) || d[k] === undefined || d[k] === null) { if (sc.def && own(sc.def, k)) out[k] = sc.def[k]; continue; }
    const v = sc.opt[k](d[k]);
    if (v === SKIP) continue;
    if (v === BAD || v === null) return null;
    out[k] = v;
  }
  return out;
}

// roster entries of a team 'start' { id, n, team, bot, diff }; bad entries are dropped (the lobby code
// cleans the names with names.js before showing them; they are rendered with textContent only)
function cleanRoster(v) {
  return list(v, L.roster, (x) => clean(x, {
    req: { id: int(1, L.id), team: int(-1, 1) },
    opt: { n: str(L.name), bot: bit, diff: str(L.str) }, def: { n: '', bot: 0 },
  }), false);
}

// one bot state of an 'S' bundle: the st fields plus its id i (>= 100), stamped with the bundle's ts
function cleanBotState(x, t) {
  const c = clean(x, { req: { ...STATE.req, i: int(100, L.id) }, opt: STATE.opt, def: ST_DEFAULTS });
  return c && c !== BAD && validReload(c, WEAPONS[c.w]) ? { ...c, ts: t } : null;
}

export function cleanMsg(d) {
  if (!d || typeof d !== 'object' || typeof d.t !== 'string') return null;
  // lobby messages, and the start / end of a team match, are the lobby code's to check (pass-through)
  // a team 'end' belongs to the lobby code (net_validate_lobby.js); so does a Hold 'end'
  if (LOBBY_TYPES.has(d.t) || (d.t === 'end' && (d.mode === 'tdm' || d.mode === 'hold' || d.mode === 'ctf' || d.mode === 'coop'))) return d;
  if (d.t === 'S') {
    const t = ts(d.ts);
    if (t === BAD || !Array.isArray(d.a)) return null;
    const a = list(d.a, L.bundle, (x) => cleanBotState(x, t), false);
    return a !== BAD && a.length ? { t: 'S', ts: t, a } : null;
  }
  if (d.t === 'ks') { // the host's kill-streak snapshot (src/streaks_wire.js)
    const t = ts(d.ts), m = int(0, 1e9)(d.m), c = cleanKs(d.d);
    return t !== BAD && m !== BAD && c ? { t: 'ks', m, d: c, ts: t } : null;
  }
  if (d.t === 'ps') { // a team client's stats report (match_stats.js)
    const t = ts(d.ts), c = cleanPs(d);
    return t !== BAD && c ? { t: 'ps', ts: t, ...c } : null;
  }
  if (d.t === 'me') return cleanDuelEndMsg(d);
  // the schema already refuses every other bad cap; an explicit null is the one value clean() would read as
  // "absent", and a cap is a value or nothing
  if (d.t === 'touchPreset' && own(d, 'cap') && d.cap === null) return null;
  if (!own(SCHEMA, d.t)) return null;
  const c = clean(d, SCHEMA[d.t]);
  if (!c || c === BAD) return null;
  if (d.t === 'st' && !validReload(c, WEAPONS[c.w])) return null;
  if (d.t === 'start' && c.mode === 'tdm' && !(c.roster && c.roster.length)) return null;
  if (d.t === 'pass' && !WEAPONS[c.w].muzzleVel) return null;
  if (d.t === 'hit' && ((c.pressure && c.w !== 'grenade' && c.w !== 'dronebomb' && c.w !== KSW.strike && !WEAPONS[c.w]?.radius) || (c.leg && !c.limb) || (c.head && c.limb))) return null;
  return { t: d.t, ...c };
}

// f: the sender's member id (stamped by the relay). A message speaking for combatant s (a state: for its
// sender) passes only if f owns s; host-only types only from the host. mode 'duel': a 'kill' is reported by
// the killer (s), in team play by the victim's owner (v); a duel 'dead' by the one who died (v). A 'ps' (a
// team client's stats report) comes from a member other than the host, about itself.
export function senderOk(d, f, roster, hostId, mode = 'tdm', members) {
  if (!d || !Number.isInteger(f) || f <= 0) return false;
  if (d.t === 'touchPreset') return !!members?.some(m => m.id === f) && (!own(d, 'cap') || f === hostId);
  if (HOST_ONLY.has(d.t)) return f === hostId;
  const owns = (cid) => { const c = roster && roster.get(cid); return !!c && c.owner === f; };
  if (d.t === 'rest') return mode !== 'duel' && !!roster?.get(d.v) && f === restOwner(d.v,hostId,members);
  if (d.t === 'st') return owns(f);
  if (d.t === 'ps') return owns(f) && f !== hostId; // stats of the sender's own player, for the host
  if (d.t === 'hit' && d.w === KSW.sentry) return f === hostId; // a sentry's rounds: the host simulates every sentry
  if (SHOOTER.has(d.t)) return owns(d.s);
  if (d.t === 'kill') return owns(mode === 'duel' ? d.s : d.v);
  if (d.t === 'dead' || d.t === 'hurtAck') return owns(d.v);
  if (d.t === 'ku') return !!roster?.get(f); // a reward request: any member about itself (f); the host checks it (src/streaks_host.js)
  return true;
}

// the most one hit of weapon w can do: body damage x the best zone multiplier x pellets; a blast at its
// centre; a frag; 999 for a backstab (the only lethal hit). 0 for anything unknown.
export function maxDamage(w, lethal, rules = null) {
  if (lethal) return w === 'knife' ? L.lethal : 0;
  if (w === 'grenade' || w === 'dronebomb') return GRENADE.dmg * L.dmgSlack + 0.1;
  if (w === KSW.strike) return KS_STRIKE.dmg * L.dmgSlack + 0.1;
  if (w === KSW.sentry) return KS_SENTRY.dmg * L.dmgSlack + 0.1;
  const d = own(WEAPONS, w) ? WEAPONS[w] : null;
  if (!d) return 0;
  const rd = rules && rules.damage && own(rules.damage, w) ? rules.damage[w] : d;
  if (!Number.isFinite(rd.dmg)) return 0;
  const zone = Math.max(1, rd.head || 1, rd.limb || 1);
  return rd.dmg * zone * Math.max(1, d.pellets || 1) * L.dmgSlack + 0.1;
}
