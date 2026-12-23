// Row building for the match-end view (pure: no DOM): team rows merged with the host's st / mx data, duel
// rows from the host's 'me' table (or local counts until it arrives), the headline, and kill distance.
import { normalizeRow } from './matchend_stats.js';
import { mt } from './matchend_text.js';

export function distBetween(a, b) {
  if (!a || !b) return 0;
  const d = Math.hypot((a.x || 0) - (b.x || 0), (a.y || 0) - (b.y || 0), (a.z || 0) - (b.z || 0));
  return Number.isFinite(d) ? d : 0;
}

export function teamHeadline(win, myTeam, lang) {
  if (win === 'draw') return { title: mt('draw', null, lang), cls: 'draw' };
  if (myTeam !== 0 && myTeam !== 1) return { title: mt(win === 0 ? 'blueWins' : 'redWins', null, lang), cls: 'win' };
  return win === myTeam ? { title: mt('victory', null, lang), cls: 'win' } : { title: mt('defeat', null, lang), cls: 'lose' };
}

export function mergeTeamRow(r, stFull, ex) {
  const f = stFull[r.id] || {}, x = ex[r.id] || {};
  return normalizeRow({
    ...r,
    dmg: f.dmg ?? r.dmg ?? 0, shots: f.shots ?? r.shots ?? 0, hits: f.hits ?? r.hits ?? 0,
    heads: f.heads ?? r.heads ?? 0, acc: f.acc ?? r.acc ?? null,
    a: x.a ?? r.a ?? 0, longest: x.longest ?? r.longest ?? 0, bestStreak: x.bestStreak ?? r.bestStreak ?? 0,
    aliveS: x.aliveS ?? r.aliveS ?? 0, cap: x.cap ?? r.cap ?? 0, def: x.def ?? r.def ?? 0, holdS: x.holdS ?? r.time ?? 0,
  });
}

export function buildDuelRow({ id, name, team, bot, me, data, snap, score, taken, hostSynced }) {
  const fbK = me ? (snap?.kills || score[0] || 0) : (snap?.deaths || score[1] || 0);
  const fbD = me ? (snap?.deaths || score[1] || 0) : (snap?.kills || score[0] || 0);
  return normalizeRow({
    id, name, team, bot, me,
    k: hostSynced ? data.k : (data.k ?? fbK),
    d: hostSynced ? data.d : (data.d ?? fbD),
    shots: data.shots ?? (me ? snap?.shots : 0) ?? 0,
    hits: data.hits ?? (me ? snap?.hits : 0) ?? 0,
    heads: data.heads ?? (me ? snap?.heads : 0) ?? 0,
    dmg: hostSynced ? (data.dmg ?? 0) : (data.dmg ?? (me ? snap?.dealt : taken) ?? 0),
    longest: hostSynced ? (data.longest || 0) : Math.max(data.longest || 0, me ? Math.round(snap?.longest || 0) : 0),
    bestStreak: hostSynced ? (data.bestStreak || 0) : Math.max(data.bestStreak || 0, me ? (snap?.bestStreak || 0) : 0),
    aliveS: data.aliveS || 0,
    score: score[me ? 0 : 1] ?? 0,
  });
}
