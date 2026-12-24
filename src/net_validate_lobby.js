// Boundary checks of the team lobby / match-control messages (pure: no THREE / DOM; tests in
// test/net_validate_lobby.test.mjs). net_validate.js passes these through; net_game.js hands them here.
//   cleanLobbyMsg(d, f, hostId) -> a new message with only known, well-formed fields, or null
// Sender rule: 'want' comes from any member and is about that member only (its id is f, never a field of the
// message); 'lobby', 'start', 'ros', 'sc' and 'end' only from the host (f === hostId). 'sc' / 'end' may carry
// the per-player stats rows st (match_stats.js cleanStatRows); bad rows drop the whole message.
// Names go through names.js cleanName; map / weather / difficulty keys must be known; lists are capped.
// A map id from an older build resolves to pier, so an old
// client's lobby still joins a real arena; any other unknown id is still refused.
import { TEAM } from './config_team.js';
import { DIFFICULTY, WEATHER } from './config.js';
import { resolveMap } from './maps.js';
import { PRESETS } from './weather_presets.js';
import { validChange, wireChange } from './weather_change_plan.js';
import { WX_CHANGE } from './config_weather_change.js';
import { cleanName } from './names.js';
import { validSc } from './tdm_rules.js';
import { cleanStatRows } from './match_stats.js';
import { cleanExtraRows } from './matchend_net.js';
import { NET_LIMITS as L } from './config_net.js';
import { cleanDom } from './dom_wire.js';
import { DOM } from './dom_config.js';
import { cleanKillcam } from './killcam_plan.js';
import { CTF, CTF_CAPABLE_MAPS } from './config_ctf.js';
import { cleanCtf, cleanBases } from './ctf_wire.js';
import { cleanCoop } from './coop_wire.js';
import { cleanRuleId, wireRules } from './rules.js';
import { wireDrone } from './drone_rules.js';
import { ksField } from './streaks_rules.js';

// the team modes this build runs; anything else is not a match start
const MODES = new Set(['tdm', 'hold', 'ctf', 'coop']);

const own = (o, k) => !!o && typeof k === 'string' && Object.prototype.hasOwnProperty.call(o, k);
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const intIn = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
const isTeam = (t) => t === 0 || t === 1;
const strMax = (v, n) => typeof v === 'string' && v.length <= n;
const isDiff = (k) => typeof k === 'string' && own(DIFFICULTY, k);
const flag = (v) => (v === true || v === 1 ? true : v === false || v === 0 ? false : null);
const isTs = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1e15;
// rules { kills, mins, ff, limit? }: small custom limits are allowed (a test host); friendly fire is always
// off. limit is Hold's score limit (dom_config DOM.limitOptions); Team Deathmatch's normRules drops it.
const MAX_KILLS = Math.max(...TEAM.killOptions), MAX_MINS = Math.max(...TEAM.minOptions);
const HUMAN_MAX = TEAM.botId0 - 1;

export function cleanRules(r) {
  if (!isObj(r) || !intIn(r.kills, 1, MAX_KILLS) || !intIn(r.mins, 1, MAX_MINS)) return null;
  const out = { kills: r.kills, mins: r.mins, ff: false, specials: !(r.specials === false || r.specials === 0) };
  if (own(r, 'companions') && typeof r.companions !== 'boolean') return null;
  if (r.companions) out.companions = true;
  if (own(r, 'noAssist') && typeof r.noAssist !== 'boolean') return null;
  if (r.noAssist) out.noAssist = true;
  if (own(r, 'practice') && typeof r.practice !== 'boolean') return null;
  if (r.practice) out.practice = true;
  if (intIn(r.limit, 1, DOM.limitMax)) out.limit = r.limit;
  if (intIn(r.caps, 1, CTF.capsMax)) out.caps = r.caps; // Capture the Flag's capture limit
  const kc = cleanKillcam(r); // the host's kill replay switch: kc false, or no field (src/killcam_plan.js)
  if (!kc) return null;
  const w = wireRules(r);
  return { ...out, ...kc, ...w, ...wireDrone(r), ...ksField({ ks: r.ks, rp: w.rp }) }; // rule preset and drone: unknown ids fall back to standard (no field); kill-streak switch
}

// the three capture points of a Hold match: exactly three [x, y, z] inside the coordinate limit
function cleanPts(v) {
  if (!Array.isArray(v) || v.length !== DOM.points) return null;
  const out = [];
  for (const p of v) {
    if (!Array.isArray(p) || p.length !== 3 || !p.every((n) => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= L.pos)) return null;
    out.push([p[0], p[1], p[2]]);
  }
  return out;
}

// a list of at most max entries, each cleaned; null when any entry is bad or an id repeats
function cleanList(v, max, one) {
  if (!Array.isArray(v) || v.length > max) return null;
  const out = [], ids = new Set();
  for (const x of v) {
    const c = isObj(x) ? one(x) : null;
    if (!c || ids.has(c.id)) return null;
    ids.add(c.id);
    out.push(c);
  }
  return out;
}

function member(x) {
  if (!intIn(x.id, 1, HUMAN_MAX) || !isTeam(x.team) || !strMax(x.n, L.name)) return null;
  const ready = own(x, 'ready') ? flag(x.ready) : false;
  if (ready === null || (own(x, 'ver') && !strMax(x.ver, L.str))) return null;
  return { id: x.id, n: cleanName(x.n, 'PLAYER ' + x.id), team: x.team, ready, ver: own(x, 'ver') ? x.ver : '' };
}

function bot(x) {
  if (!intIn(x.id, TEAM.botId0, L.id) || !isTeam(x.team) || !strMax(x.n, L.name) || !isDiff(x.diff)) return null;
  return { id: x.id, n: cleanName(x.n, 'BOT ' + x.id), team: x.team, diff: x.diff };
}

// a match roster entry { id, n, team, bot: 0 | 1, diff? }: humans 1..99, bots 100+
function rosterEntry(x) {
  const b = own(x, 'bot') ? flag(x.bot) : false;
  if (b === null || !isTeam(x.team) || !strMax(x.n, L.name)) return null;
  if (b ? !intIn(x.id, TEAM.botId0, L.id) : !intIn(x.id, 1, HUMAN_MAX)) return null;
  if (own(x, 'diff') && x.diff !== undefined && !isDiff(x.diff)) return null;
  const out = { id: x.id, n: cleanName(x.n, (b ? 'BOT ' : 'PLAYER ') + x.id), team: x.team, bot: b ? 1 : 0 };
  if (b) out.diff = isDiff(x.diff) ? x.diff : TEAM.defaultDiff;
  return out;
}
export const cleanRoster = (v) => cleanList(v, TEAM.maxPlayers, rosterEntry);

function cleanScMsg(sc) {
  if (!isObj(sc) || !validSc(sc)) return null;
  return { k: [sc.k[0], sc.k[1]], tab: sc.tab.map((r) => [r[0], r[1], r[2], r[3]]), seq: sc.seq };
}

function lobby(d) {
  const map = resolveMap(d.map);
  if (!intIn(d.seq, 0, 1e9) || !MODES.has(d.mode) || !map || !WEATHER.choices.includes(d.wx)) return null;
  if (d.mode === 'ctf' && !CTF_CAPABLE_MAPS.has(map)) return null; // not offered there (config_ctf.js)
  if (!intIn(d.size, 1, TEAM.maxTeam) || flag(d.fill) === null || flag(d.live) === null) return null;
  if (!Array.isArray(d.diff) || d.diff.length !== 2 || !d.diff.every(isDiff)) return null;
  const rules = cleanRules(d.rules), members = cleanList(d.members, TEAM.maxPlayers, member), bots = cleanList(d.bots, TEAM.maxPlayers, bot);
  if (!rules || rules.practice || !members || !bots || members.length + bots.length > TEAM.maxPlayers) return null;
  const nb = own(d, 'nb') ? d.nb : TEAM.botId0;
  if (!intIn(nb, TEAM.botId0, 1e6)) return null;
  // Humans vs bots (lobby_state.js hvb); a host on an older build sends none: the mixed arrangement
  const hvb = own(d, 'hvb') ? flag(d.hvb) : false;
  if (hvb === null) return null;
  // weather changes (lobby_state.js wxc / wxsc): a host on an older build sends neither (map default, no clear start)
  if (own(d, 'wxc') && !WX_CHANGE.choices.includes(d.wxc)) return null;
  const wxsc = own(d, 'wxsc') ? flag(d.wxsc) : false;
  if (wxsc === null) return null;
  const out = { t: 'lobby', seq: d.seq, mode: d.mode, map, wx: d.wx, wxc: own(d, 'wxc') ? d.wxc : 'auto', wxsc, size: d.size, fill: flag(d.fill), hvb, diff: [d.diff[0], d.diff[1]], rules, members, bots, live: flag(d.live), nb };
  return d.over === true && out.live ? { ...out, over: true } : out; // the live match is on its end screen
}

function want(d) {
  const out = { t: 'want' };
  if (own(d, 'team')) { if (!isTeam(d.team)) return null; out.team = d.team; }
  if (own(d, 'name')) { if (!strMax(d.name, L.name)) return null; const n = cleanName(d.name, ''); if (n) out.name = n; }
  if (own(d, 'ready')) { const r = flag(d.ready); if (r === null) return null; out.ready = r; }
  if (own(d, 'ver')) { if (!strMax(d.ver, L.str)) return null; out.ver = d.ver; }
  return Object.keys(out).length > 1 ? out : null;
}

function start(d) {
  const map = resolveMap(d.map);
  if (!MODES.has(d.mode) || !intIn(d.id, 1, 1e9) || !map || !own(PRESETS, d.wx)) return null;
  if (!intIn(d.ws, 0, 4294967295) || !isTs(d.t0) || !intIn(d.dur, 1000, MAX_MINS * 60000)) return null;
  const rules = cleanRules(d.rules), roster = cleanRoster(d.roster);
  if (!rules || (rules.practice && d.mode !== 'tdm') || !roster || !roster.length) return null;
  if (!validChange(d)) return null;
  const out = { t: 'start', mode: d.mode, id: d.id, map, wx: d.wx, ws: d.ws, ...wireChange(d), t0: d.t0, dur: d.dur, rules, roster };
  if (d.mode === 'hold') {
    // A, B, C as the host placed them, the score limit and (a late join) the snapshot the match is at
    const pts = cleanPts(d.pts);
    if (!pts) return null;
    out.pts = pts;
    out.limit = intIn(d.limit, 1, DOM.limitMax) ? d.limit : DOM.limit;
    if (own(d, 'dom') && d.dom !== undefined) { const bytes = cleanDom(d.dom); if (!bytes) return null; out.dom = Array.from(bytes); }
  }
  if (d.mode === 'ctf') {
    if (!CTF_CAPABLE_MAPS.has(map)) return null; // not offered there (config_ctf.js)
    // the two bases as the host placed them, the capture limit and (a late join) the snapshot the match is at
    const bases = cleanBases(d.bases, L.pos);
    if (!bases) return null;
    out.bases = bases;
    out.caps = intIn(d.caps, 1, CTF.capsMax) ? d.caps : CTF.caps;
    if (own(d, 'ctf') && d.ctf !== undefined) { const v = cleanCtf(d.ctf); if (!v) return null; out.ctf = v; }
  }
  // Co-op Survival: the snapshot the run is at (a late join starts with it)
  if (d.mode === 'coop' && own(d, 'coop') && d.coop !== undefined) { const v = cleanCoop(d.coop); if (!v) return null; out.coop = v; }
  if (own(d, 'sc') && d.sc !== undefined) { const sc = cleanScMsg(d.sc); if (!sc) return null; out.sc = sc; }
  return out;
}

function ros(d) { const roster = cleanRoster(d.roster); return roster && roster.length ? { t: 'ros', roster } : null; }
// the optional per-player stats rows (st, match_stats.js) of an 'sc' / 'end': out.st, or false when bad
function withSt(d, out) {
  let next = out;
  if (own(d, 'st') && d.st !== undefined) {
    const st = cleanStatRows(d.st);
    if (!st) return null;
    next = { ...next, st };
  }
  if (own(d, 'mx') && d.mx !== undefined) {
    const mx = cleanExtraRows(d.mx);
    if (!mx) return null;
    next = { ...next, mx };
  }
  return next;
}
function sc(d) { const c = cleanScMsg(d); return c ? withSt(d, { t: 'sc', ...c }) : null; }
function end(d) {
  if (!MODES.has(d.mode) || !(d.win === 0 || d.win === 1 || d.win === 'draw')) return null;
  const s = cleanScMsg(d.sc);
  return s ? withSt(d, { t: 'end', mode: d.mode, win: d.win, sc: s }) : null;
}

function prep(d) {
  const map = resolveMap(d.map);
  if (!MODES.has(d.mode) || !intIn(d.id, 1, 1e9) || !map || !own(PRESETS, d.wx)) return null;
  if (!intIn(d.ws, 0, 4294967295) || !intIn(d.n, 0, TEAM.maxPlayers - 1)) return null;
  const out = { t: 'prep', id: d.id, mode: d.mode, map, wx: d.wx, ws: d.ws, n: d.n };
  if (own(d, 'rp') && d.rp !== undefined) {
    if (!strMax(d.rp, L.str)) return null;
    out.rp = cleanRuleId(d.rp);
  }
  if (own(d, 'rff') && d.rff !== undefined) {
    const rff = flag(d.rff);
    if (rff === null) return null;
    out.rff = rff;
  }
  if (own(d, 'sp') && d.sp !== undefined) { // specials on or off, as the 'start' will say in its rules
    const sp = flag(d.sp);
    if (sp === null) return null;
    out.sp = sp;
  }
  return out;
}

function prepProg(d) {
  if (!intIn(d.id, 1, 1e9) || !intIn(d.done, 0, TEAM.maxPlayers) || !intIn(d.total, 1, TEAM.maxPlayers)) return null;
  if (d.done > d.total) return null;
  return { t: 'prepProg', id: d.id, done: d.done, total: d.total };
}

const CLEAN = { lobby, want, start, ros, sc, end, prep, prepProg };

// d: the message as received (net_validate.js passes these through), f: sender id stamped by the relay
export function cleanLobbyMsg(d, f, hostId) {
  if (!isObj(d) || !own(CLEAN, d.t) || !intIn(f, 1, HUMAN_MAX)) return null;
  if (d.t !== 'want' && f !== hostId) return null;
  if (d.t === 'want' && f === hostId) return null; // the host changes its own entry directly
  const c = CLEAN[d.t](d);
  if (c && isTs(d.ts)) c.ts = d.ts;
  return c;
}
