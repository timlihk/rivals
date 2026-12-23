// Pure per-player match-end stats tracking, normalization and formatting (no DOM, no THREE).
// Every update function returns a new object; inputs are never mutated.
import { MATCHEND } from './config_matchend.js';

const MAX = MATCHEND.mxMaxVal;
const isId = (x) => Number.isInteger(x) && x > 0;
const fin = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const clampInt = (v, hi = MAX) => Math.min(hi, Math.max(0, Math.round(fin(v))));

export function createTracker() {
  return {
    shots: {},
    hits: {},
    heads: {},
    dmg: {},
    kills: {},
    deaths: {},
    assists: {},
    longest: {},
    streak: {},
    bestStreak: {},
    aliveS: {},
    hurtBy: {}, // { [victimId]: { life, by: { [attackerId]: lastHitTime } } }
  };
}

// Record a shot fired by a combatant (used for AI bots in duel mode).
export function noteTrackShot(state, shooter) {
  if (!state || !isId(shooter)) return state;
  return { ...state, shots: { ...state.shots, [shooter]: Math.min(MAX, (state.shots[shooter] || 0) + 1) } };
}

// Record a hostile hit on victim by shooter. Tracks hurtBy for assists; optionally records hits/heads/dmg.
export function noteTrackHit(state, ev = {}) {
  if (!state || !ev.hostile) return state;
  const v = ev.victim, s = ev.shooter;
  if (!isId(v) || !isId(s) || v === s) return state;
  const t = fin(ev.time);
  const life = Number.isInteger(ev.life) ? ev.life : 0;
  const prev = state.hurtBy[v];
  const baseBy = prev && prev.life === life ? prev.by : {};
  let next = {
    ...state,
    hurtBy: { ...state.hurtBy, [v]: { life, by: { ...baseBy, [s]: t } } },
  };
  if (ev.recordHit) {
    next = {
      ...next,
      hits: { ...next.hits, [s]: Math.min(MAX, (next.hits[s] || 0) + 1) },
      heads: ev.head ? { ...next.heads, [s]: Math.min(MAX, (next.heads[s] || 0) + 1) } : next.heads,
    };
  }
  if (ev.recordDmg && fin(ev.dmg) > 0) {
    next = { ...next, dmg: { ...next.dmg, [s]: Math.min(MAX, (next.dmg[s] || 0) + fin(ev.dmg)) } };
  }
  return next;
}

// Record a death/kill. Credits assists to recent teammates of the killer who hurt the victim on this life.
export function noteTrackKill(state, ev = {}) {
  if (!state || !isId(ev.victim)) return state;
  const v = ev.victim;
  const s = isId(ev.shooter) && ev.shooter !== v ? ev.shooter : 0;
  const t = fin(ev.time);
  const life = Number.isInteger(ev.life) ? ev.life : 0;
  const win = Number.isFinite(ev.assistWindowS) ? ev.assistWindowS : MATCHEND.assistWindowS;

  const deaths = { ...state.deaths, [v]: Math.min(MAX, (state.deaths[v] || 0) + 1) };
  const streak = { ...state.streak, [v]: 0 };
  let kills = state.kills;
  let bestStreak = state.bestStreak;
  let longest = state.longest;
  let assists = state.assists;

  if (ev.hostile && s) {
    kills = { ...kills, [s]: Math.min(MAX, (kills[s] || 0) + 1) };
    if (ev.streak !== false) { // a reward's kill counts as a kill, not towards the kills in a row
      const ns = Math.min(MAX, (streak[s] || 0) + 1);
      streak[s] = ns;
      if (ns > (bestStreak[s] || 0)) bestStreak = { ...bestStreak, [s]: ns };
    }
    const dist = clampInt(ev.distM, MATCHEND.mxMaxDistM);
    if (dist > (longest[s] || 0)) longest = { ...longest, [s]: dist };

    const log = state.hurtBy[v];
    if (log && (log.life === life || life === 0)) {
      const sTeam = typeof ev.teamOf === 'function' ? ev.teamOf(s) : -1;
      let aCopy = null;
      for (const key of Object.keys(log.by)) {
        const aid = Number(key);
        if (!isId(aid) || aid === s || aid === v) continue;
        if (sTeam >= 0 && typeof ev.teamOf === 'function' && ev.teamOf(aid) !== sTeam) continue;
        const dt = t - log.by[key];
        if (dt >= 0 && dt <= win) {
          if (!aCopy) aCopy = { ...assists };
          aCopy[aid] = Math.min(MAX, (aCopy[aid] || 0) + 1);
        }
      }
      if (aCopy) assists = aCopy;
    }
  }

  const { [v]: _cleared, ...hurtBy } = state.hurtBy;
  return { ...state, kills, deaths, assists, longest, streak, bestStreak, hurtBy };
}

// Accumulate dt seconds alive for every currently alive combatant id.
export function noteTrackAlive(state, aliveIds, dt) {
  if (!state || !(dt > 0) || !Number.isFinite(dt) || !Array.isArray(aliveIds) || !aliveIds.length) return state;
  let aliveS = null;
  for (let i = 0; i < aliveIds.length; i++) {
    const id = aliveIds[i];
    if (!isId(id)) continue;
    if (!aliveS) aliveS = { ...state.aliveS };
    aliveS[id] = Math.min(MATCHEND.mxMaxTimeS, (aliveS[id] || 0) + dt);
  }
  return aliveS ? { ...state, aliveS } : state;
}

// Formatting helpers
export function formatAcc(hits, shots, fallbackRatio) {
  const s = Number(shots), h = Number(hits);
  if (Number.isFinite(s) && s > 0) {
    const clamped = Math.min(1, Math.max(0, (Number.isFinite(h) ? h : 0) / s));
    return Math.round(clamped * 100) + '%';
  }
  if (Number.isFinite(fallbackRatio) && fallbackRatio > 0) {
    const r = fallbackRatio > 1 ? fallbackRatio / 100 : fallbackRatio;
    return Math.round(Math.min(1, Math.max(0, r)) * 100) + '%';
  }
  return '\u2014';
}

export function formatDist(m, lang = 'en') {
  const n = Number(m);
  if (!(n > 0) || !Number.isFinite(n)) return '\u2014';
  return lang === 'zh' ? Math.round(n) + '\u7c73' : Math.round(n) + ' m';
}

export function formatDuration(sec) {
  if (sec == null || sec === '' || typeof sec === 'boolean') return '\u2014';
  const n = Number(sec);
  if (!Number.isFinite(n) || n < 0) return '\u2014';
  const whole = Math.floor(n);
  const mins = Math.floor(whole / 60);
  const rem = whole % 60;
  return mins + ':' + (rem < 10 ? '0' : '') + rem;
}

export function formatInt(v) {
  if (v == null || v === '' || typeof v === 'boolean') return '\u2014';
  const n = Number(v);
  if (!Number.isFinite(n)) return '\u2014';
  return String(Math.round(n));
}

// Normalize a raw row into a consistent shape for awards, PB and scoreboard rendering.
export function normalizeRow(r) {
  if (!r || typeof r !== 'object') return null;
  const id = Number(r.id);
  if (!Number.isFinite(id) || id <= 0) return null;
  const shots = clampInt(r.shots);
  const hits = Math.min(shots || MAX, clampInt(r.hits));
  let acc = null;
  if (shots > 0) acc = Math.min(1, hits / shots);
  else if (typeof r.acc === 'number' && Number.isFinite(r.acc) && r.acc > 0) acc = Math.min(1, r.acc > 1 ? r.acc / 100 : r.acc);
  return {
    id,
    name: r.name == null || r.name === '' ? '?' : String(r.name),
    team: r.team === 0 || r.team === 1 ? r.team : -1,
    bot: !!r.bot,
    me: !!r.me,
    k: clampInt(r.k),
    d: clampInt(r.d),
    a: clampInt(r.a),
    shots,
    hits,
    acc,
    heads: clampInt(r.heads),
    dmg: clampInt(r.dmg),
    longest: clampInt(r.longest, MATCHEND.mxMaxDistM),
    bestStreak: clampInt(r.bestStreak),
    aliveS: clampInt(r.aliveS, MATCHEND.mxMaxTimeS),
    cap: clampInt(r.cap),
    def: clampInt(r.def),
    holdS: clampInt(r.holdS ?? r.time, MATCHEND.mxMaxTimeS),
    score: Number.isFinite(r.score) ? r.score : null,
  };
}

// code-point order: localeCompare follows the browser's language, so two players could see different orders
const byCode = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

// Deterministic scoreboard sort: most kills, fewest deaths, highest damage, name, id.
export function sortBoardRows(rows) {
  const list = (Array.isArray(rows) ? rows : []).filter(Boolean);
  return list.slice().sort((a, b) =>
    (b.k - a.k) || (a.d - b.d) || (b.dmg - a.dmg) || (b.a - a.a)
    || byCode(String(a.name), String(b.name)) || (a.id - b.id));
}
