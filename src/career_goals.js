// The goal of a match (pure): one small thing to try for, different from match to match.
//   pickGoal({ mode, seq, bestWave })   -> { id, need }   seq: matches played so far (the goals take turns)
//   goalProgress(goal, live)            -> { have, need, done }
//     live: { kills, heads, bestStreak, medals, shots, hits, wave, bosses, won, over }
//     'win' and 'accuracy' are settled when the match is over; the others the moment the count is reached
import { CAREER } from './config_career.js';

const G = CAREER.goal;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const num = (v) => (Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);

// which goals a mode offers, in turn
const POOL = Object.freeze({
  duel: ['kills', 'heads', 'win', 'accuracy'],
  tdm: ['kills', 'heads', 'streak', 'double', 'win', 'accuracy'],
  hold: ['kills', 'streak', 'heads', 'win'],
  ctf: ['kills', 'streak', 'heads', 'win'],
  coop: ['wave', 'heads', 'kills', 'boss', 'streak', 'double'],
});

export function goalPool(mode, bestWave = 0) {
  const list = POOL[mode] || POOL.duel;
  return mode === 'coop' && bestWave < G.bossFrom ? list.filter((id) => id !== 'boss') : list;
}

export function pickGoal({ mode = 'duel', seq = 0, bestWave = 0 } = {}) {
  const m = POOL[mode] ? mode : 'duel', list = goalPool(m, bestWave), id = list[num(seq) % list.length];
  const need = {
    kills: G.kills[m], heads: G.heads[m], streak: G.streak, double: 1, win: 1, boss: 1, accuracy: G.accuracy,
    wave: clamp(num(bestWave) + 1, G.waveMin, G.waveMax),
  }[id];
  return { id, need };
}

export function goalProgress(goal, live = {}) {
  if (!goal || !goal.id) return { have: 0, need: 0, done: false };
  const need = goal.need, m = live.medals || {}, shots = num(live.shots);
  const have = {
    kills: num(live.kills), heads: num(live.heads), streak: num(live.bestStreak), wave: num(live.wave), boss: num(live.bosses),
    double: num(m.DOUBLE) + num(m.TRIPLE) + num(m.MULTI) > 0 ? 1 : 0,
    win: live.over && live.won ? 1 : 0,
    accuracy: shots >= G.accuracyShots ? Math.round((100 * Math.min(shots, num(live.hits))) / shots) : 0,
  }[goal.id] ?? 0;
  const atEnd = goal.id === 'win' || goal.id === 'accuracy';
  return { have: Math.min(have, need), need, done: have >= need && (!atEnd || !!live.over) };
}
