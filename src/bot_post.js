// The marksman style's fighting post (BOTS3): a long-gun angle held 25-40 m from the enemy with cover at
// hand, given up after two shots from it or when pushed off it, and never traded inside MARKSMAN.rushed
// metres - there the bot gives ground with its sidearm (bot_arms.js) instead of duelling. The decisions are
// pure (postDecision); the searches read the nav grid. Called from bot_brain.js (_post, _patrol).
import { length2 } from './bot_math.js';
import { AI as A, rand } from './config.js';
import { MARKSMAN, SEARCH } from './config_bot_team.js';
import { laneGeo } from './bot_roles.js';
import { highSpotNear } from './bot_search.js';
import { spacing } from './bot_team.js';

const _cv = { node: null, low: false };

// The marksman's post is a team-play style: it needs the lane to watch, cover to hold it from and a team
// whose flank it is not abandoning. In a duel the style fights like any other bot.
// (with rounds left for the long gun: once it is empty the bot is a rifleman like the others; it used to hold
// its angle 100 m away with a revolver or a knife)
const longGunLeft = (bot) => { const w = bot.weapons && bot.kit && bot.weapons[bot.kit.long]; return !w || w.ammo > 0 || w.reserve > 0; };
export const isMarksman = (bot) => bot.style?.name === 'marksman' && !!bot.game.tdm && longGunLeft(bot);

// 'yield' (too close to duel: back off), 'hold' (stay on this angle) or 'repost' (move to a new one).
// dist = m to the threat, atPost = standing on the current post, shotsAtPost = rounds fired from it,
// pushed = hit (or suppressed) since arriving there.
export function postDecision(dist, atPost, shotsAtPost, pushed, M = MARKSMAN) {
  if (dist < M.rushed) return 'yield';
  if (atPost && !pushed && shotsAtPost < M.shots) return 'hold';
  return 'repost';
}

// The point on the enemy's approach worth covering: a share of the way from our spawns to theirs.
export function lanePoint(bot) {
  const L = laneGeo(bot.game.map);
  if (!L) return null;
  const own = bot.team === 1;
  const sx = own ? L.bx : L.ax, sz = own ? L.bz : L.az;
  const ex = own ? L.ax : L.bx, ez = own ? L.az : L.bz;
  const t = MARKSMAN.laneShare;
  return { x: sx + (ex - sx) * t, y: bot.body.y, z: sz + (ez - sz) * t };
}

// A walkable node among `samples` candidates in a ring of rMin..rMax m around (cx, cz) that can shoot at the
// threat from cover at hand and is at least MARKSMAN.rushed m away from it. Writes {node, low} to out.
function scanPost(bot, threat, avoid, out, M, cx, cz, rMin, rMax, samples) {
  out.node = null; out.low = false;
  const g = bot.game, nav = g && g.nav, b = bot.body;
  if (!nav || !threat) return null;
  let best = null, bs = -Infinity, bestLow = false;
  for (let i = 0; i < samples; i++) {
    const a = (i / samples) * Math.PI * 2 + rand(0, 0.7), r = rand(rMin, rMax);
    const n = nav.nodeAt(cx + Math.cos(a) * r, b.y, cz + Math.sin(a) * r, 1);
    if (!n || !nav.main[n.id] || Math.abs(n.h - b.y) > M.climb) continue;
    if (avoid && length2(n.x - avoid.x, n.z - avoid.z) < M.avoid) continue;
    if (bot.badDest === n && g.time < bot.badDestUntil) continue;
    if (length2(n.x - threat.x, n.z - threat.z) < M.rushed) continue;
    // it must be able to shoot from there, and something must be close enough to get behind
    if (!g.physics.los(n.x, n.h + A.eyeStand, n.z, threat.x, threat.y + 1.2, threat.z)) continue;
    if (!nav.findCover(n.x, n.h, n.z, threat.x, threat.y + 1.5, threat.z, M.coverNear, A.eyeStand, A.eyeCrouch, _cv, M.coverSamples)) continue;
    const s = rand(0, 1) + spacing(bot, n.x, n.z) - length2(n.x - b.x, n.z - b.z) * M.travel +
      Math.min(M.climb, Math.max(0, n.h - b.y)) * M.climbGain; // a higher angle sees more of the approach
    if (s > bs) { bs = s; best = n; bestLow = _cv.low; }
  }
  out.node = best; out.low = bestLow;
  return best;
}

// A step to the next window: 1.5-4 m along the same cover, which is what a marksman does after two shots.
export const findShift = (bot, threat, out = _cv, M = MARKSMAN) =>
  scanPost(bot, threat, null, out, M, bot.body.x, bot.body.z, M.shift[0], M.shift[1], M.shiftSamples);

// A short move to another covered spot nearby when the cover it stands on has no second window.
export const findNearPost = (bot, threat, out = _cv, M = MARKSMAN) =>
  scanPost(bot, threat, null, out, M, bot.body.x, bot.body.z, M.shift[1], M.nearMove, M.shiftSamples);

// A walkable spot near the threat at post range with cover at hand, clear of a post being given up (avoid).
export const findPost = (bot, threat, avoid = null, out = _cv, M = MARKSMAN) =>
  scanPost(bot, threat, avoid, out, M, threat.x, threat.z, M.near, M.far, M.samples);

// The angle to hold while nothing is in sight: a post on the enemy's approach (null: the caller patrols).
// A marksman takes the high ground when the approach is watched from above - the roof deck of the service
// kiosk, a footbridge, a terrace edge - and falls back to a covered angle at post range.
export function anglePost(bot, out = _cv, M = MARKSMAN) {
  const lane = lanePoint(bot);
  if (!lane) return null;
  const nav = bot.game.nav, g = bot.game, b = bot.body, y = b.y;
  if (nav && nav.nodeAt) {
    const high = highSpotNear(nav, lane.x, lane.z, y, SEARCH.highRange, SEARCH.highUp);
    if (high && length2(high.x - lane.x, high.z - lane.z) > M.rushed) {
      out.node = high; out.low = false;
      if (g.physics.los(high.x, high.h + A.eyeStand, high.z, lane.x, y + 1.2, lane.z) &&
          nav.findCover(high.x, high.h, high.z, lane.x, y + 1.5, lane.z, M.coverNear, A.eyeStand, A.eyeCrouch, out, M.coverSamples))
        return high;
      out.node = null;
    }
  }
  return findPost(bot, lane, null, out, M);
}
