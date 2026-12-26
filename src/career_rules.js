// Career rules (pure: no DOM, no storage, no clock). Every function returns a new object.
//   emptyCareer()                 a first-time profile
//   cleanCareer(raw)              a stored profile (JSON text or object) checked field by field; never throws
//   cleanRun(raw)                 one finished match as the rules read it (bounded whole numbers)
//   starsFor(run)                 -> { parts: [{ id, n }], total }   the stars of one match, line by line
//   rankOf(stars)                 -> { index, id, at, next, frac, last }
//   applyMatch(career, run)       -> { career, gained, rank, rankUp, stickers: [new ids] }
//   applyDrill(career, id)        -> { career, fresh, stickers }   a practice drill done (no stars, not a match)
//   STICKERS                      the sticker book in order: { id, has(career, run) }; yard: earned in practice only
import { CAREER, CAREER_MODES, CAREER_CLASSES, CAREER_MAPS as MAP_ORDER } from './config_career.js';
import { DRILL_IDS } from './practice_yard.js';

const S = CAREER.stars, K = CAREER.sticker;
const own = (o, k) => !!o && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k);
const int = (v, hi = CAREER.countMax) => (Number.isInteger(v) && v >= 0 ? Math.min(hi, v) : 0);
const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
// a set kept as { id: 1 }, only for ids on the list
const flags = (raw, allowed) => Object.fromEntries(allowed.filter((id) => own(obj(raw), id) && obj(raw)[id]).map((id) => [id, 1]));

export const MEDAL_IDS = Object.freeze(['FIRST_BLOOD', 'COMEBACK', 'MULTI', 'TRIPLE', 'DOUBLE', 'STREAK_8', 'STREAK_5', 'STREAK_3', 'HEADSHOT', 'LONG', 'REVENGE', 'SAVIOUR', 'CLOSE']);
const TOTALS = Object.freeze(['kills', 'heads', 'assists', 'waves', 'revives', 'bosses', 'goals']);

const any = (run, ...ids) => ids.some((id) => run.medals[id] > 0);
const friends = (r) => r.mode === 'coop' && r.humans >= 2;
export const classSticker = (k) => 'gun' + k[0].toUpperCase() + k.slice(1);
const counts = (raw, hi) => Object.fromEntries(CAREER_CLASSES.map((k) => [k, int(obj(raw)[k], hi)]));

// The sticker book, in the order it is shown. has(career, run): career already holds this match's totals.
export const STICKERS = Object.freeze([
  { id: 'firstMatch', has: (c) => c.matches >= 1 },
  { id: 'firstWin', has: (c) => c.wins >= 1 },
  { id: 'together', has: (c, r) => r.humans >= 2 },
  { id: 'goal', has: (c) => c.totals.goals >= 1 },
  { id: 'sharp', has: (c, r) => r.heads >= K.heads },
  { id: 'helper', has: (c, r) => r.assists >= K.assists },
  { id: 'double', has: (c, r) => any(r, 'DOUBLE', 'TRIPLE', 'MULTI') },
  { id: 'triple', has: (c, r) => any(r, 'TRIPLE', 'MULTI') },
  { id: 'streak5', has: (c, r) => r.bestStreak >= 5 },
  { id: 'longShot', has: (c, r) => any(r, 'LONG') },
  { id: 'comeback', has: (c, r) => any(r, 'COMEBACK') },
  { id: 'saviour', has: (c, r) => any(r, 'SAVIOUR') },
  ...K.waves.map((n) => ({ id: 'wave' + n, has: (c) => c.bestWave >= n })),
  { id: 'mission', has: (c, r) => r.mode === 'coop' && r.won },
  { id: 'lifesaver', has: (c) => c.totals.revives >= 1 },
  { id: 'boss', has: (c) => c.totals.bosses >= 1 },
  { id: 'allModes', has: (c) => CAREER_MODES.every((m) => c.modes[m]) },
  { id: 'explorer', has: (c) => MAP_ORDER.every((m) => c.maps[m]) },
  { id: 'collector', has: (c) => Object.keys(c.medals).length >= K.medalKinds },
  { id: 'regular', has: (c) => c.matches >= K.matches },
  { id: 'bigStar', has: (c) => c.stars >= K.starsBig },
  ...CAREER_CLASSES.map((k) => ({ id: classSticker(k), has: (c) => c.classes[k] >= K.classKills })),
  { id: 'liftEach', has: (c, r) => friends(r) && r.lifts >= K.friendLifts },
  { id: 'waveTogether', has: (c, r) => friends(r) && r.wave >= K.friendWave },
  { id: 'drill1', yard: true, has: (c) => Object.keys(c.drills).length >= 1 },
  { id: 'drillAll', yard: true, has: (c) => DRILL_IDS.every((id) => c.drills[id]) },
].map(Object.freeze));
const STICKER_IDS = Object.freeze(STICKERS.map((s) => s.id));

export function emptyCareer() {
  return { v: CAREER.version, stars: 0, matches: 0, wins: 0, bestWave: 0, totals: Object.fromEntries(TOTALS.map((k) => [k, 0])), stickers: {}, maps: {}, modes: {}, medals: {}, classes: counts(null), drills: {} };
}

export function cleanCareer(raw) {
  let o = raw;
  if (typeof raw === 'string') { try { o = JSON.parse(raw); } catch { o = null; } }
  if (!o || typeof o !== 'object' || Array.isArray(o) || o.v !== CAREER.version) return emptyCareer();
  const matches = int(o.matches);
  return {
    v: CAREER.version, stars: int(o.stars, CAREER.starsMax), matches, wins: Math.min(matches, int(o.wins)), bestWave: int(o.bestWave, CAREER.goal.waveMax * 40),
    totals: Object.fromEntries(TOTALS.map((k) => [k, int(obj(o.totals)[k])])),
    stickers: flags(o.stickers, STICKER_IDS), maps: flags(o.maps, MAP_ORDER), modes: flags(o.modes, CAREER_MODES), medals: flags(o.medals, MEDAL_IDS),
    classes: counts(o.classes), drills: flags(o.drills, DRILL_IDS), // absent in a profile stored before 2026-12-27: nothing yet
  };
}

export function cleanRun(raw) {
  const r = obj(raw), medals = Object.fromEntries(MEDAL_IDS.map((id) => [id, int(obj(r.medals)[id], 999)]).filter((p) => p[1] > 0));
  const shots = int(r.shots), goal = obj(r.goal);
  return {
    mode: CAREER_MODES.includes(r.mode) ? r.mode : 'duel', map: MAP_ORDER.includes(r.map) ? r.map : '', won: !!r.won,
    kills: int(r.kills, 999), heads: int(r.heads, 999), assists: int(r.assists, 999), shots, hits: Math.min(shots, int(r.hits)), bestStreak: int(r.bestStreak, 999),
    medals, wave: int(r.wave, 999), cleared: int(r.cleared, 999), revives: int(r.revives, 99), bosses: int(r.bosses, 99), humans: int(r.humans, 16),
    goal: { id: typeof goal.id === 'string' ? goal.id : '', done: !!goal.done },
    classes: counts(r.classes, 999), lifts: int(r.lifts, 99), // enemies beaten by weapon class; lifts by anyone on the team
  };
}

export function starsFor(raw) {
  const r = cleanRun(raw), line = (id, n) => ({ id, n: Math.max(0, Math.round(n)) });
  const all = [
    line('play', S.play),
    line('win', r.won ? S.win : 0), // Survive together: the mission was won (src/matchend_part.js)
    line('kills', Math.min(S.killCap, r.kills * S.kill)),
    line('heads', Math.min(S.headCap, r.heads * S.head)),
    line('assists', Math.min(S.assistCap, r.assists * S.assist)),
    line('medals', Math.min(S.medalCap, Object.keys(r.medals).length * S.medal)),
    line('waves', r.mode === 'coop' ? Math.min(S.waveCap, r.cleared * S.wave) : 0),
    line('revives', r.mode === 'coop' ? Math.min(S.reviveCap, r.revives * S.revive) : 0),
    line('bosses', r.mode === 'coop' ? Math.min(S.bossCap, r.bosses * S.boss) : 0),
    line('goal', r.goal.done ? S.goal : 0),
  ].filter((p) => p.n > 0);
  // the cap takes from the last lines first, so "play" is always there
  let left = S.matchCap;
  const parts = all.map((p) => { const n = Math.min(left, p.n); left -= n; return { ...p, n }; }).filter((p) => p.n > 0);
  return { parts, total: parts.reduce((a, p) => a + p.n, 0) };
}

export function rankOf(stars) {
  const R = CAREER.ranks, s = int(stars, CAREER.starsMax);
  let index = 0;
  for (let i = 0; i < R.length; i++) if (s >= R[i].at) index = i;
  const cur = R[index], nx = R[index + 1] || null;
  return { index, id: cur.id, at: cur.at, next: nx ? nx.at : cur.at, nextId: nx ? nx.id : '', frac: nx ? Math.min(1, (s - cur.at) / (nx.at - cur.at)) : 1, last: !nx };
}

export function applyMatch(career0, raw) {
  const c0 = cleanCareer(career0), r = cleanRun(raw), gained = starsFor(r);
  const totals = {
    ...c0.totals, kills: int(c0.totals.kills + r.kills), heads: int(c0.totals.heads + r.heads), assists: int(c0.totals.assists + r.assists),
    waves: int(c0.totals.waves + (r.mode === 'coop' ? r.cleared : 0)), revives: int(c0.totals.revives + r.revives), bosses: int(c0.totals.bosses + r.bosses),
    goals: int(c0.totals.goals + (r.goal.done ? 1 : 0)),
  };
  const base = {
    ...c0, stars: int(c0.stars + gained.total, CAREER.starsMax), matches: int(c0.matches + 1), wins: int(c0.wins + (r.won ? 1 : 0)),
    bestWave: r.mode === 'coop' ? Math.max(c0.bestWave, r.wave) : c0.bestWave, totals,
    maps: r.map ? { ...c0.maps, [r.map]: 1 } : c0.maps, modes: { ...c0.modes, [r.mode]: 1 },
    medals: { ...c0.medals, ...Object.fromEntries(Object.keys(r.medals).map((id) => [id, 1])) },
    classes: Object.fromEntries(CAREER_CLASSES.map((k) => [k, int(c0.classes[k] + r.classes[k])])),
  };
  const fresh = STICKERS.filter((s) => !s.yard && !base.stickers[s.id] && s.has(base, r)).map((s) => s.id);
  const career = { ...base, stickers: { ...base.stickers, ...Object.fromEntries(fresh.map((id) => [id, 1])) } };
  const before = rankOf(c0.stars), rank = rankOf(career.stars);
  return { career, gained, before, rank, rankUp: rank.index > before.index, stickers: fresh };
}

// A practice drill done in the yard (src/practice_yard.js): kept once. No stars, no match counted.
export function applyDrill(career0, id) {
  const c0 = cleanCareer(career0);
  if (!DRILL_IDS.includes(id) || c0.drills[id]) return { career: c0, fresh: false, stickers: [] };
  const base = { ...c0, drills: { ...c0.drills, [id]: 1 } };
  const stickers = STICKERS.filter((s) => s.yard && !base.stickers[s.id] && s.has(base)).map((s) => s.id);
  return { career: { ...base, stickers: { ...base.stickers, ...Object.fromEntries(stickers.map((k) => [k, 1])) } }, fresh: true, stickers };
}
