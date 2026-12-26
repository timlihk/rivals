// The goal of a match (pure): one small thing to try for, different from match to match.
//   pickGoal({ mode, seq, bestWave, humans }) -> { id, need }   seq: matches played so far (the goals take turns);
//                                       humans: people in the match (two or more in co-op: the goals with a friend)
//   nextGoal(career, menuMode, teamMode) -> { id, need }   the goal the next match will have (the start screen)
//   goalProgress(goal, live)            -> { have, need, done }
//     live: { kills, heads, bestStreak, medals, shots, hits, wave, bosses, lifts, won, over }
//     'win' and 'accuracy' are settled when the match is over; the others the moment the count is reached
import { CAREER } from './config_career.js';

const G = CAREER.goal;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const num = (v) => (Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);

// which goals a mode offers, in turn
const POOL = Object.freeze({
  duel: ['kills', 'heads', 'win', 'accuracy', 'hits'],
  tdm: ['kills', 'heads', 'streak', 'double', 'win', 'accuracy', 'hits'],
  hold: ['kills', 'streak', 'heads', 'win', 'hits'],
  ctf: ['kills', 'streak', 'heads', 'win', 'hits'],
  coop: ['wave', 'heads', 'kills', 'boss', 'streak', 'double', 'hits'],
});
// a co-op mission with a friend: the wave goal becomes "together", and lifting each other up takes its turn early
const COOP_FRIENDS = Object.freeze(['waveFriend', 'lift', 'heads', 'kills', 'boss', 'streak', 'double', 'hits']);

export function goalPool(mode, bestWave = 0, humans = 1) {
  const list = mode === 'coop' && humans >= 2 ? COOP_FRIENDS : POOL[mode] || POOL.duel;
  return mode === 'coop' && bestWave < G.bossFrom ? list.filter((id) => id !== 'boss') : list;
}

export function pickGoal({ mode = 'duel', seq = 0, bestWave = 0, humans = 1 } = {}) {
  const m = POOL[mode] ? mode : 'duel', list = goalPool(m, bestWave, humans), id = list[num(seq) % list.length];
  const need = {
    kills: G.kills[m], hits: G.hits[m], heads: G.heads[m], streak: G.streak, double: 1, win: 1, boss: 1, accuracy: G.accuracy,
    wave: clamp(num(bestWave) + 1, G.waveMin, G.waveMax),
    waveFriend: clamp(num(bestWave) + 1, G.friendWaveMin, G.friendWave), lift: G.friendLifts,
  }[id];
  return { id, need };
}

// The start screen's "next goal": menuMode is the saved setting (solo, lan, team, coop), teamMode the open lobby's.
// A friend who joins later can change a co-op goal to one for two: the screen names the goal for one.
export function nextGoal(career, menuMode, teamMode) {
  const c = career || {};
  const mode = menuMode === 'coop' ? 'coop' : menuMode === 'team' ? (POOL[teamMode] && teamMode !== 'duel' && teamMode !== 'coop' ? teamMode : 'tdm') : 'duel';
  return pickGoal({ mode, seq: c.matches, bestWave: c.bestWave });
}

export function goalProgress(goal, live = {}) {
  if (!goal || !goal.id) return { have: 0, need: 0, done: false };
  const need = goal.need, m = live.medals || {}, shots = num(live.shots);
  const have = {
    kills: num(live.kills), hits: num(live.hits), heads: num(live.heads), streak: num(live.bestStreak), wave: num(live.wave), boss: num(live.bosses),
    waveFriend: num(live.wave), lift: num(live.lifts),
    double: num(m.DOUBLE) + num(m.TRIPLE) + num(m.MULTI) > 0 ? 1 : 0,
    win: live.over && live.won ? 1 : 0,
    accuracy: shots >= G.accuracyShots ? Math.round((100 * Math.min(shots, num(live.hits))) / shots) : 0,
  }[goal.id] ?? 0;
  const atEnd = goal.id === 'win' || goal.id === 'accuracy';
  return { have: Math.min(have, need), need, done: have >= need && (!atEnd || !!live.over) };
}
