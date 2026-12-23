// Team lobby state (pure: no THREE / DOM; tests in test/lobby_state.test.mjs). The host keeps one lobby
// object, changes it only through these reducers and broadcasts it as the 'lobby' message; everyone else
// mirrors the last one. Every reducer returns a new lobby (seq + 1) or the same object when nothing changed.
//   lobby { seq, mode: 'tdm' | 'hold' | 'ctf' | 'coop', map, wx, size (1..TEAM.maxTeam), fill, hvb, diff: [blue, red], rules: { kills,
//           mins, ff: false, limit? (Hold's score limit) }, members: [{ id, n, team, ready, ver }],
//           bots: [{ id, n, team, diff }], live, nb }
//   hvb: "Humans vs bots" (on by default): every human on one side (teams.humanSide), bots on the other and in
//        any empty friendly seat (those only with fill on); it applies while the humans fit on one team
//        (together(lobby)), otherwise the mixed arrangement (humans split evenly) stands
//   nb: the next unused bot id (bot ids are never reused in a room, even across hosts)
// While a match is live, bots are only added here: the match code retires surplus bots at their next death
// (planBots(lobby).remove) and then calls withoutBot.
import { TEAM } from './config_team.js';
import { DIFFICULTY, WEATHER } from './config.js';
import { MAPS, MAP_ORDER } from './maps.js';
import { cleanName } from './names.js';
import { autoTeam, canSwitch, balance, fillPlan, teamCounts, gather, humanSide } from './teams.js';
import { normRules } from './tdm_rules.js';
import { withKillcam } from './killcam_plan.js';
import { streaksOn, withStreaks } from './streaks_rules.js';
import { DOM } from './dom_config.js';
import { CTF, CTF_CAPABLE_MAPS } from './config_ctf.js';
import { COOP } from './config_coop.js';
import { wireRules } from './rules.js';
import { withDrone } from './drone_rules.js';
import { olderBuild } from './build_age.js';
import { LENGTHS, teamLimits } from './match_length.js';
import { WX_CHANGE } from './config_weather_change.js';
import { t } from './menu_text.js';

// the team modes (the design notes: 'hold' is a team mode next to 'tdm')
const TEAM_MODES = new Set(['tdm', 'hold', 'ctf', 'coop']); // 'ctf': Capture the Flag, on the maps in CTF_CAPABLE_MAPS
// Co-op Survival: every human blue (at most COOP.humansMax), the waves red, on every map
const isCoop = (l) => l.mode === 'coop';
// does a map offer Hold? Injected by the game (placePoints on the map's real geometry); a caller that does
// not say cannot turn Hold on, so a host never starts it on a map that has no room for three points.
const offersHold = (o, key) => typeof o.holdMap === 'function' && o.holdMap(key) === true;
// does a map offer Capture the Flag? A fixed list (config_ctf.js): fair bases alone are not enough
export const offersCtf = (key) => CTF_CAPABLE_MAPS.has(key);
// the mode a lobby keeps on a map: one the map does not offer falls back to Team Deathmatch
const modeOn = (mode, o, key) => (mode === 'hold' && !offersHold(o, key)) || (mode === 'ctf' && !offersCtf(key)) ? 'tdm' : mode;

const isTeam = (t) => t === 0 || t === 1;
const diffKey = (k) => (typeof k === 'string' && Object.prototype.hasOwnProperty.call(DIFFICULTY, k) ? k : TEAM.defaultDiff);
const maxKills = () => Math.max(...TEAM.killOptions);
const maxMins = () => Math.max(...TEAM.minOptions);
const intIn = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
export const memberName = (n, id) => cleanName(n, 'PLAYER ' + id);

// may this map be picked at this team size? (narrow maps only up to TEAM.narrowMaxTeam a side)
export function mapAllowed(key, size) {
  if (!Object.prototype.hasOwnProperty.call(MAPS, key)) return false;
  return !(TEAM.narrowMaps.includes(key) && size > TEAM.narrowMaxTeam);
}
const firstMap = (size) => MAP_ORDER.find((k) => mapAllowed(k, size)) || MAP_ORDER[0];

// the most humans on one team
const humansMax = (members) => Math.max(0, ...teamCounts(members.filter((m) => !m.bot)));

function bump(lobby, changes) { return { ...lobby, ...changes, seq: lobby.seq + 1 }; }

// does "Humans vs bots" apply now? (on, and the humans fit on one team)
export const together = (lobby) => isCoop(lobby) || (lobby.hvb === true && lobby.members.length <= TEAM.maxTeam);
// bots per team: Humans vs bots always fills the bots' side; the humans' side follows the fill setting
function fillOf(lobby) {
  if (!together(lobby)) return lobby.fill;
  const side = humanSide(lobby.members);
  return side === 0 ? [lobby.fill, true] : [true, lobby.fill];
}

// settings: { map, wx, wxc, wxsc, size, fill, hvb, diff0, diff1, kills, mins, mode, holdMap, rp, rff }
export function newLobby(settings = {}) {
  const size = intIn(settings.size, 1, TEAM.maxTeam) && settings.mode !== 'coop' ? settings.size : TEAM.maxTeam;
  const map = mapAllowed(settings.map, size) ? settings.map : firstMap(size);
  return {
    seq: 0,
    mode: TEAM_MODES.has(settings.mode) ? modeOn(settings.mode, settings, map) : 'tdm',
    map,
    wx: WEATHER.choices.includes(settings.wx) ? settings.wx : 'clear',
    // weather changes during the match (src/weather_change_plan.js): the host's choice and "start with clear sky"
    wxc: WX_CHANGE.choices.includes(settings.wxc) ? settings.wxc : 'auto', wxsc: settings.wxsc === true,
    size, fill: settings.fill !== false, hvb: settings.hvb !== false,
    diff: [diffKey(settings.diff0), diffKey(settings.diff1)],
    rules: normRules({ kills: settings.kills, mins: settings.mins, specials: settings.specials, rp: settings.rp, rff: settings.rff, noAssist: settings.noAssist, drone: settings.drone }),
    members: [], bots: [], live: false, nb: TEAM.botId0,
  };
}

// what fillPlan would do now: { add, remove, nextId }
export function planBots(lobby) {
  if (isCoop(lobby)) { // a buddy for a lone player, and the soldiers every wave is played by
    return fillPlan({ humans: lobby.members, bots: lobby.bots, size: [COOP.blueMin, COOP.reds], fill: true, diffs: [COOP.buddy.diff, lobby.diff[1]], nextId: lobby.nb });
  }
  return fillPlan({ humans: lobby.members, bots: lobby.bots, size: lobby.size, fill: fillOf(lobby), diffs: lobby.diff, nextId: lobby.nb });
}

// bots up to the team size (fillPlan); while live only additions (removals wait for the match code)
export function withBots(lobby) {
  const plan = planBots(lobby);
  const gone = lobby.live ? new Set() : new Set(plan.remove);
  if (!plan.add.length && !gone.size) return lobby;
  const bots = [...lobby.bots.filter((b) => !gone.has(b.id)), ...plan.add.map((b) => ({ id: b.id, n: b.n, team: b.team, diff: b.diff }))];
  return bump(lobby, { bots, nb: Math.max(lobby.nb, plan.nextId) });
}

// every surplus bot gone now, also while live (the results screen of a finished match: no match code retires
// them, and a lobby of more than TEAM.maxPlayers entries is refused by every guest)
export function withoutSurplusBots(lobby) {
  const gone = new Set(planBots(lobby).remove);
  return gone.size ? bump(lobby, { bots: lobby.bots.filter((b) => !gone.has(b.id)) }) : lobby;
}

export function withoutBot(lobby, id) {
  if (!lobby.bots.some((b) => b.id === id)) return lobby;
  return bump(lobby, { bots: lobby.bots.filter((b) => b.id !== id) });
}

// a human arrives (or is updated): auto team; when both teams are full of humans the team size grows. With
// Humans vs bots the newcomer joins the humans' side, growing the team size when that side is full.
export function withMember(lobby, { id, n, ver } = {}) {
  if (!intIn(id, 1, TEAM.botId0 - 1)) return lobby;
  const old = lobby.members.find((m) => m.id === id);
  if (old) {
    const name = typeof n === 'string' ? memberName(n, id) : old.n, v = typeof ver === 'string' ? ver : old.ver;
    if (name === old.n && v === old.ver) return lobby;
    return bump(lobby, { members: lobby.members.map((m) => (m.id === id ? { ...m, n: name, ver: v } : m)) });
  }
  if (isCoop(lobby)) return withCoopMember(lobby, { id, n: memberName(n, id), team: 0, ready: false, ver: typeof ver === 'string' ? ver : '' });
  const hvb = lobby.hvb === true && lobby.members.length < TEAM.maxTeam;
  let size = lobby.size, team = autoTeam([...lobby.members, ...lobby.bots.map((b) => ({ ...b, bot: true }))], size, hvb);
  if (hvb && lobby.members.length && team !== humanSide(lobby.members)) {
    team = humanSide(lobby.members);
    size = Math.max(size, teamCounts(lobby.members)[team] + 1);
  }
  while (team < 0 && size < TEAM.maxTeam) { size++; team = autoTeam(lobby.members, size); }
  if (team < 0) team = teamCounts(lobby.members)[0] <= teamCounts(lobby.members)[1] ? 0 : 1;
  const m = { id, n: memberName(n, id), team, ready: false, ver: typeof ver === 'string' ? ver : '' };
  return withBots(bump(lobby, { size, members: [...lobby.members, m] }));
}

// a newcomer to a co-op room is blue. One too many (a room opened for 8, then switched to co-op): before a run the
// room goes back to Team Deathmatch, during one the newcomer waits in the lobby (never admitted: lobby_host.js).
function withCoopMember(lobby, m) {
  const members = [...lobby.members, m];
  if (members.length <= COOP.humansMax) return withBots(bump(lobby, { members }));
  if (lobby.live) return withBots(bump(lobby, { members: [...lobby.members, { ...m, team: 1 }] }));
  return withBots(bump(lobby, leaveCoop({ ...lobby, members }, 'tdm')));
}

// the changes that take a lobby into co-op (everyone blue) or out of it (teams as the hvb setting wants them).
// The bots are planned afresh: the two sides differ in number and strength.
const enterCoop = (l) => (l.members.length > COOP.humansMax || l.live ? null : { mode: 'coop', members: l.members.map((m) => ({ ...m, team: 0 })), bots: [] });
function leaveCoop(l, mode) {
  const members = (l.hvb && gather(l.members)) || balance(l.members);
  return { mode, members, bots: [], size: Math.min(TEAM.maxTeam, Math.max(l.size, humansMax(members))) };
}

export function withoutMember(lobby, id) {
  if (!lobby.members.some((m) => m.id === id)) return lobby;
  return withBots(bump(lobby, { members: lobby.members.filter((m) => m.id !== id) }));
}

// a member's own request: { team, name, ready, ver } (any subset). A team switch needs teams.canSwitch.
export function applyWant(lobby, id, want = {}) {
  const me = lobby.members.find((m) => m.id === id);
  if (!me || !want || typeof want !== 'object') return lobby;
  const next = { ...me };
  if (isTeam(want.team) && !isCoop(lobby) && canSwitch(lobby.members, id, want.team, lobby.size)) next.team = want.team;
  if (typeof want.name === 'string') { const n = cleanName(want.name, ''); if (n) next.n = n; }
  if (typeof want.ready === 'boolean') next.ready = want.ready;
  if (typeof want.ver === 'string' && want.ver.length <= 40) next.ver = want.ver;
  if (next.team === me.team && next.n === me.n && next.ready === me.ready && next.ver === me.ver) return lobby;
  const out = bump(lobby, { members: lobby.members.map((m) => (m.id === id ? next : m)) });
  return next.team === me.team ? out : withBots(out);
}

// the host moves anyone (no balance rule; the target team must have room for another human)
export function moveMember(lobby, id, team) {
  const me = lobby.members.find((m) => m.id === id);
  if (!me || !isTeam(team) || me.team === team || isCoop(lobby)) return lobby;
  if (teamCounts(lobby.members)[team] >= lobby.size) return lobby;
  return withBots(bump(lobby, { members: lobby.members.map((m) => (m.id === id ? { ...m, team } : m)) }));
}

export function balanced(lobby) {
  if (isCoop(lobby)) return lobby;
  const members = balance(lobby.members);
  if (members.every((m, i) => m.team === lobby.members[i].team)) return lobby;
  return withBots(bump(lobby, { members }));
}

const SETTERS = {
  mode: (l, v, o) => {
    if (!TEAM_MODES.has(v) || v === l.mode || modeOn(v, o, l.map) !== v) return null;
    if (v === 'coop') return enterCoop(l);
    if (isCoop(l)) return l.live ? null : leaveCoop(l, v);
    return { mode: v };
  },
  map: (l, v, o) => {
    if (!mapAllowed(v, l.size) || v === l.map) return null;
    // a map that does not offer the mode (Hold: no room for three points; CTF: not in its list) takes the lobby
    // back to Team Deathmatch
    const mode = modeOn(l.mode, o, v);
    return mode !== l.mode ? { map: v, mode } : { map: v };
  },
  wx: (l, v) => (WEATHER.choices.includes(v) && v !== l.wx ? { wx: v } : null),
  wxc: (l, v) => (WX_CHANGE.choices.includes(v) && v !== l.wxc ? { wxc: v } : null),
  wxsc: (l, v) => (typeof v === 'boolean' && v !== (l.wxsc === true) ? { wxsc: v } : null),
  fill: (l, v) => (typeof v === 'boolean' && v !== l.fill ? { fill: v } : null),
  hvb: (l, v) => setTogether(l, v),
  diff0: (l, v) => setDiff(l, 0, v),
  diff1: (l, v) => setDiff(l, 1, v),
  size: (l, v, o) => {
    const cap = intIn(o.cap, 2, TEAM.maxPlayers) ? Math.max(1, Math.floor(o.cap / 2)) : TEAM.maxTeam;
    if (!intIn(v, 1, Math.min(TEAM.maxTeam, cap)) || v < humansMax(l.members) || v === l.size) return null;
    const map = mapAllowed(l.map, v) ? l.map : firstMap(v);
    const mode = modeOn(l.mode, o, map);
    return mode !== l.mode ? { size: v, map, mode } : { size: v, map };
  },
  kills: (l, v, o) => (v !== l.rules.kills && (TEAM.killOptions.includes(v) || (o.test && intIn(v, 1, maxKills()))) ? { rules: { ...l.rules, kills: v } } : null),
  // Hold's score limit (dom_config DOM.limitOptions); Team Deathmatch ignores it (tdm_rules.normRules)
  limit: (l, v, o) => (v !== l.rules.limit && (DOM.limitOptions.includes(v) || (o.test && intIn(v, 1, DOM.limitMax))) ? { rules: { ...l.rules, limit: v } } : null),
  // Capture the Flag's capture limit (config_ctf CTF.capsOptions); the other modes ignore it
  caps: (l, v, o) => (v !== l.rules.caps && (CTF.capsOptions.includes(v) || (o.test && intIn(v, 1, CTF.capsMax))) ? { rules: { ...l.rules, caps: v } } : null),
  mins: (l, v, o) => (v !== l.rules.mins && (TEAM.minOptions.includes(v) || (o.test && intIn(v, 1, maxMins()))) ? { rules: { ...l.rules, mins: v } } : null),
  // Standard / Quick (src/match_length.js): the kill and time limits (and Hold's score limit) together
  len: (l, v) => {
    if (!LENGTHS.includes(v)) return null;
    const lim = teamLimits(v), r = l.rules;
    return r.kills === lim.kills && r.mins === lim.mins && r.limit === lim.limit ? null : { rules: { ...r, ...lim } };
  },
  companions: (l, v) => {
    if (l.live || typeof v !== 'boolean' || !!l.rules.companions === v) return null;
    const { companions, ...rules } = l.rules;
    return { rules: v ? { ...rules, companions:true } : rules };
  },
  specials: (l, v) => ((v !== false) !== l.rules.specials ? { rules: { ...l.rules, specials: v !== false } } : null),
  ks: (l, v) => (typeof v === 'boolean' && v !== streaksOn(l.rules) ? { rules: withStreaks(l.rules, v) } : null), // kill-streak rewards
  noAssist: (l, v) => {
    if (typeof v !== 'boolean' || !!l.rules.noAssist === v) return null;
    const { noAssist, ...rules } = l.rules;
    return { rules: v ? { ...rules, noAssist: true } : rules };
  },
  drone: (l, v) => { const rules = withDrone(l.rules, v); return rules ? { rules } : null; }, // 'sortie' / 'classic'
  kc: (l, v) => { const rules = withKillcam(l.rules, v); return rules ? { rules } : null; }, // the kill replay
  // the rule preset (src/config_rules.js) and its reflected friendly fire; standard carries no field at all
  rp: (l, v) => setRules(l, { rp: v, rff: l.rules.rff }),
  rff: (l, v) => (typeof v === 'boolean' ? setRules(l, { rp: l.rules.rp, rff: v }) : null),
};

// Humans vs bots on: everyone to the humans' side (the team size grows to fit); off: the mixed arrangement
// (humans split evenly, as Balance does). Not while a match is live: Rematch from the lobby changes it.
function setTogether(l, v) {
  if (typeof v !== 'boolean' || v === (l.hvb === true) || l.live || isCoop(l)) return null;
  if (!v) return { hvb: false, members: balance(l.members) };
  const members = gather(l.members);
  if (!members) return { hvb: true };
  const size = Math.min(TEAM.maxTeam, Math.max(l.size, humansMax(members)));
  return { hvb: true, members, size, map: mapAllowed(l.map, size) ? l.map : firstMap(size) };
}

function setRules(l, o) {
  const { rp, rff, ...rest } = l.rules, next = { ...rest, ...wireRules(o) };
  return next.rp === rp && next.rff === rff ? null : { rules: next };
}

function setDiff(l, team, v) {
  if (!Object.prototype.hasOwnProperty.call(DIFFICULTY, v) || l.diff[team] === v) return null;
  const diff = team === 0 ? [v, l.diff[1]] : [l.diff[0], v];
  return { diff, bots: l.bots.map((b) => (b.team === team ? { ...b, diff: v } : b)) };
}

// a host setting; opts: { cap: the room's player cap, test: allow small kill / time limits (test pages only) }
export function applySet(lobby, key, value, opts = {}) {
  const f = Object.prototype.hasOwnProperty.call(SETTERS, key) ? SETTERS[key] : null;
  const ch = f ? f(lobby, value, opts) : null;
  if (!ch) return lobby;
  const out = bump(lobby, ch);
  return key === 'size' || key === 'fill' || key === 'hvb' || key === 'mode' ? withBots(out) : out;
}

// the host keeps the members in step with the relay's roster [{ id, n }] (joins and leaves)
export function syncMembers(lobby, roster) {
  const ids = new Set((roster || []).map((r) => r.id));
  let out = lobby;
  for (const m of lobby.members) if (!ids.has(m.id)) out = withoutMember(out, m.id);
  for (const r of roster || []) if (!out.members.some((m) => m.id === r.id)) out = withMember(out, { id: r.id, n: r.n });
  return out;
}

// a new host takes over the mirrored lobby: no match, members from the relay roster, bots planned again
export function promote(lobby, roster) {
  return withBots(syncMembers(bump(lobby, { live: false }), roster));
}

export const setLive = (lobby, live) => (lobby.live === !!live ? lobby : withBots(bump(lobby, { live: !!live, ...(live ? {} : crowded(lobby)) })));
// a co-op run is over and more people wait than co-op takes: Team Deathmatch has room for them
const crowded = (l) => (isCoop(l) && l.members.length > COOP.humansMax ? leaveCoop(l, 'tdm') : {});

// the match roster for a 'start': [{ id, n, team, bot: 0 | 1, diff? }]
export function startRoster(lobby) {
  return [
    ...lobby.members.filter((m) => isTeam(m.team)).map((m) => ({ id: m.id, n: m.n, team: m.team, bot: 0 })),
    ...lobby.bots.map((b) => ({ id: b.id, n: b.n, team: b.team, bot: 1, diff: b.diff })),
  ];
}

export function lobbyMessage(lobby) {
  const { seq, mode, map, wx, size, fill, diff, rules, members, bots, live, nb } = lobby;
  return { t: 'lobby', seq, mode, map, wx, wxc: lobby.wxc || 'auto', wxsc: lobby.wxsc === true, size, fill, hvb: lobby.hvb === true, diff, rules, members, bots, live, nb };
}

// may the host start? { ok, hint }: every member on this build, someone on each side
export function canStart(lobby, build) {
  const waiting = lobby.members.filter((m) => !m.ver).map((m) => m.n);
  const others = lobby.members.filter((m) => m.ver && m.ver !== build);
  // a newer page in the room means this one is the old one: a refresh here fixes it, not one over there
  if (others.some((m) => olderBuild(build, m.ver) === 'mine')) return { ok: false, version: true, hint: t('lb.hintOld') };
  const stale = others.map((m) => m.n);
  if (stale.length) return { ok: false, version: true, hint: t('lb.hintStale', { names: stale.join(', ') }) };
  if (waiting.length) return { ok: false, hint: t('lb.hintWaiting', { names: waiting.join(', ') }) };
  const c = teamCounts(startRoster(lobby));
  if (!c[0] || !c[1]) return { ok: false, hint: t('lb.hintTeams') };
  return { ok: true, hint: '' };
}
