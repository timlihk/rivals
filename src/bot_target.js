// Which enemy a bot fights in team mode (pure: no THREE / DOM). The bot keeps one track per enemy:
//   track { id, visible (in sight now), dist (m), angle (deg off the view direction), hp (0..100),
//           hurtT (game time this enemy last hurt the bot), conf (memory confidence 0..1) }
// scoreTrack rates one track; pickFocus keeps a focus with hysteresis so the bot does not flick between
// targets: it switches only when another enemy is better by TEAM.focusSwitch and the current focus has
// been held for TEAM.focusDwell, or at once when the current focus is lost.
//   focus state { since: game time of the last switch }; pickFocus returns the next { id, since }
//   (id 0 = no focus). Weights default to TEAM.focus*; opts may override any of them by the same name.
import { TEAM } from './config_team.js';

const num = (x, d = 0) => (Number.isFinite(x) ? x : d);

export function scoreTrack(tr, now, opts = TEAM) {
  const W = opts === TEAM ? TEAM : { ...TEAM, ...opts };
  let s = tr.visible ? W.focusSeen : 0;
  if (now - num(tr.hurtT, -Infinity) <= W.focusHurtTime) s += W.focusHurt;
  s -= num(tr.dist) * W.focusDist + Math.abs(num(tr.angle)) * W.focusAngle;
  if (tr.visible) s += W.focusWeak * (1 - num(tr.hp, 100) / 100);
  return s + W.focusConf * num(tr.conf);
}

// a focus is lost when it has no track, or is out of sight with nothing left in memory
export const isLost = (tr) => !tr || (!tr.visible && !(num(tr.conf) > 0));

// An optional output record lets the live senses reuse the result between decisions.
export function pickFocus(tracks, currentId, now, state = {}, opts = TEAM, out = {}) {
  const weights = opts === TEAM ? TEAM : { ...TEAM, ...opts };
  let best = null, bestScore = -Infinity, current = -Infinity;
  for (let i = 0; i < tracks.length; i++) {
    const tr = tracks[i];
    if (isLost(tr)) continue;
    const score = scoreTrack(tr, now, weights) + (tr.visible ? tr.support || 0 : 0);
    if (score > bestScore || (score === bestScore && tr.id < best.id)) { best = tr; bestScore = score; }
    if (tr.id === currentId) current = score;
  }
  const since = num(state.since);
  const keep = current !== -Infinity && (now-since < weights.focusDwell || bestScore < current+weights.focusSwitch);
  out.id = keep ? currentId : best?.id || 0;
  out.since = out.id === currentId ? since : now;
  return out;
}
