// The line of facts under ROUND WON / ROUND LOST in a duel (pure): how close it was, in the numbers the HUD already
// counts. Lost: the damage you did, hits of shots, what the opponent had left. Won: hits of shots, what you had left.
//   roundFacts({ win, dealt, hits, shots, myHp, foeHp }) -> { key, vars } for t(), or null (nothing worth saying)
// Shown only where the rules show health numbers at all (Standard): src/mode_duel.js endRound.
const whole = (v) => Math.max(0, Math.round(Number(v) || 0));

export function roundFacts({ win, dealt = 0, hits = 0, shots = 0, myHp = 0, foeHp = 0 } = {}) {
  const s = whole(shots), h = Math.min(s, whole(hits));
  if (win) return s ? { key: 'duel.factsWon', vars: { h, s, hp: Math.max(1, Math.ceil(Number(myHp) || 0)) } } : null;
  const hp = Math.max(1, Math.ceil(Number(foeHp) || 0));
  if (!s) return { key: 'duel.factsNoShots', vars: { hp } };
  return { key: 'duel.factsLost', vars: { d: whole(dealt), h, s, hp } };
}
