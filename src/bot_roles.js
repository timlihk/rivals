// Follow / hold in team play: with a human teammate alive, every second AI bot of
// that team (by id) follows the human when it has nothing to fight, the others patrol their own lane from
// their spawns towards mid (left / right of the spawn-to-spawn line). With no human, no roles.
//   assignRoles(game)   sets bot.role ('follow' | 'hold' | null), bot.lane (-1 | 1), bot.leader (entity)
//   pickPatrol(bot)     the next patrol destination (nav node), spaced away from teammates (bot_team.js)
import { pairCompanion } from './companion.js';
import { length2 } from './bot_math.js';
import { AI_TEAM as T, BOT_STYLES, STYLE_ROUTE, SEARCH } from './config_bot_team.js';
import { rand } from './config.js';
import { spacing, matesOf } from './bot_team.js';
import { searchGoal, searching, highSpotNear } from './bot_search.js';
import { BOT_HOOKS } from './bot_hooks.js';
import { noteLevel, patrolY } from './bot_levels.js';

const _lanes = new WeakMap();

// A roster's rank gives every four-person side four different styles. Match seed
// rotates the assignments. Respawns keep the original style and device cooldown.
export function matchStyle(bot) {
  const g = bot.game, match = g.tdm || g.score;
  if (!match || bot.styleMatch === match) return;
  bot.styleMatch = match;
  let index;
  if (g.tdm) {
    let rank = 0;
    for (const c of g.roster.list)
      if (c.team === bot.team && c.kind === 'bot' && c.id < bot.id) rank++;
    index = rank + ((g.tdm.ws >>> 8) ^ g.tdm.id ^ bot.team);
  } else index = Math.floor(Math.random() * BOT_STYLES.length);
  bot.style = BOT_STYLES[(index >>> 0) % BOT_STYLES.length];
  bot.specialUses = { drone: 0, grapple: 0, shrink: 0 };
  bot.scoutStart = -Infinity;
  bot.specialReady = bot.droneReady = 0;
}

export function assignRoles(game) {
  const R = game.roster;
  if (!R) return;
  for (let team=0; team<2; team++) {
    let first = null;
    const list = R.list;
    const humans = game.tdm?.rules?.companions
      ? list.filter(c => c.team === team && c.kind !== 'bot').sort((a,b) => a.id - b.id) : null;
    // Stable rank by id, independent of roster insertion order. Eight combatants maximum.
    for (const c of list) if (c.team === team && c.kind !== 'bot' && c.ent?.alive) { first = c.ent; break; }
    for (const c of list) {
      const bot = c.ent;
      if (c.team !== team || c.kind !== 'bot' || !bot || bot.remote) continue;
      let rank = 0, previous = -Infinity, next = Infinity;
      for (const mate of list) {
        if (mate.team !== team || mate.kind !== 'bot' || !mate.ent || mate.ent.remote) continue;
        if (mate.id < c.id) { rank++; previous = Math.max(previous,mate.id); }
        if (mate.id > c.id) next = Math.min(next,mate.id);
      }
      const buddy = rank % 2 ? previous : next;
      bot.buddyId = Number.isFinite(buddy) ? buddy : 0;
      if (!humans) bot.companion = null;
      const human = humans ? pairCompanion(game, bot, rank, humans) : first;
      bot.role = humans ? (human ? 'follow' : first ? 'hold' : null)
        : human ? (rank % 2 ? 'hold' : 'follow') : null;
      bot.leader = bot.role === 'follow' ? human : null;
      bot.lane = bot.role === 'hold' ? ((rank >> 1) % 2 ? 1 : -1) : 0;
      bot.patrolLane = bot.lane || (rank % 3 === 0 ? -1 : rank % 3 === 1 ? 1 : 0);
      if (human && human.body) {
        const moved = length2(human.body.x - (bot._ldrX ?? human.body.x), human.body.z - (bot._ldrZ ?? human.body.z));
        if (moved > 1.5) { bot._ldrX = human.body.x; bot._ldrZ = human.body.z; bot._ldrMoveT = game.time || 0; bot._ldrMoved = true; }
        else if (bot._ldrMoveT === undefined) { bot._ldrX = human.body.x; bot._ldrZ = human.body.z; bot._ldrMoveT = game.time || 0; bot._ldrMoved = false; }
      }
    }
  }
}

// A lane share t of a spawn line len m long, as walked: unchanged up to SEARCH.laneRef, beyond it measured
// from the middle of the line at the laneRef scale (a long map keeps the spacing of a shorter one).
export function laneShare(t, len) {
  if (!(len > SEARCH.laneRef)) return t;
  return 0.5 - (0.5 - t) * (SEARCH.laneRef / len);
}

// spawn centres of both teams on this map: { ax, az, bx, bz } (null without spawns)
export function laneGeo(map) {
  if (!map || !map.spawnsA || !map.spawnsB || !map.spawnsA.length || !map.spawnsB.length) return null;
  let g = _lanes.get(map);
  if (g) return g;
  const mid = (pts, k) => pts.reduce((s, p) => s + p[k], 0) / pts.length;
  g = { ax: mid(map.spawnsA, 0), az: mid(map.spawnsA, 2), bx: mid(map.spawnsB, 0), bz: mid(map.spawnsB, 2) };
  _lanes.set(map, g);
  return g;
}

// one candidate destination for this bot's role / lane / buddy pair (null: no role candidate)
function roleSpot(bot, opening = false) {
  const g = bot.game, nav = g.nav, b = bot.body;
  // Follow an active human teammate; if the human has been idle for >6 s (or has not moved yet on opening leg), push a lane instead of pacing spawn
  const leaderActive = bot.role === 'follow' && bot.leader && bot.leader.alive && ((g.time || 0) - (bot._ldrMoveT || 0) < 6) && (!BOT_HOOKS.alertRealism || !opening || bot._ldrMoved);
  if (bot.companion?.alive || (leaderActive && (!bot.style || bot.style.name === 'anchor'))) {
    const l = bot.leader.body;
    return nav.randomNear(l.x, l.y, l.z, T.followMin, T.followDist, 4);
  }
  const P = g.map && g.map.patrol;
  if (BOT_HOOKS.alertRealism && opening && P && P.openSpots && P.openSpots.length && (bot.role === 'hold' || (bot.team >= 0 && g.mode !== 'duel'))) {
    const s = P.openSpots[Math.floor(Math.random() * P.openSpots.length)];
    return nav.randomNear(s[0], s[1], s[2], 0, 4, 4);
  }
  // Buddy pair cohesion: if living buddy is ahead on the same lane, move near them (6-12 m) without clumping
  if (bot.buddyId && g.roster && bot.style?.name !== 'flanker') {
    const bc = g.roster.get(bot.buddyId);
    if (bc && bc.ent && bc.ent.alive && bc.team === bot.team) {
      const bb = bc.ent.body, dBuddy = length2(bb.x - b.x, bb.z - b.z);
      if (dBuddy > 14 && dBuddy < 45 && Math.random() < 0.55) {
        return nav.randomNear(bb.x, bb.y, bb.z, T.spaceDist + 1.5, 11, 4);
      }
    }
  }
  const L = laneGeo(g.map);
  if (!L) return null;
  if (bot.role === 'hold' || (bot.team >= 0 && g.mode !== 'duel')) {
    const own = bot.team === 1, sx = own ? L.bx : L.ax, sz = own ? L.bz : L.az, ex = own ? L.ax : L.bx, ez = own ? L.az : L.bz;
    const dx = ex - sx, dz = ez - sz, len = length2(dx, dz) || 1;
    // Spread across left / centre / right lanes advancing toward mid (prevents large-map backfield wandering).
    // A bot that has not met anyone for a while pushes past its usual depth, the way a player gets tired of
    // holding and goes to look for the fight; a contact pulls it straight back to its own lane.
    const push = SEARCH.pushShare * Math.min(1, quietFor(bot) / SEARCH.pushTime);
    const depth = Math.min(SEARCH.sweepShare[1], (bot.style ? bot.style.depth : bot.role === 'hold' ? 0.35 : 0.5) + push);
    const t = bot.style ? depth + rand(-STYLE_ROUTE.jitter, STYLE_ROUTE.jitter) : bot.role === 'hold' ? rand(T.holdMid[0] + 0.15, T.holdMid[1] + 0.15) : rand(0.32, 0.72) + push;
    const laneW = g.map && g.map.large ? T.holdSide * 2.2 : T.holdSide;
    const lane = bot.patrolLane || (bot.style?.name === 'flanker' ? bot.brain.peekSide : 0);
    const side = lane * (bot.style?.width || 1) * laneW * rand(0.55, 1.15);
    const at = laneShare(t, len);
    let gx = sx + dx * at - (dz / len) * side, gz = sz + dz * at + (dx / len) * side;
    if (P && P.bounds) {
      gx = Math.max(P.bounds.minX, Math.min(P.bounds.maxX, gx));
      gz = Math.max(P.bounds.minZ, Math.min(P.bounds.maxZ, gz));
    }
    // quiet for a while: the lane point on the floor this bot has walked longest ago (src/bot_levels.js)
    return climbTo(bot, nav.randomNear(gx, patrolY(bot, nav, gx, gz, quietFor(bot)), gz, 0, 8, 5), gx, gz, opening);
  }
  return null;
}

// A flanker or a marksman looks for a step up on the way to its lane point (a terrace, a roof deck, a
// footbridge), which is what gives those two styles a reason to take height. The others stay on the ground.
// Falls back to the ground spot whenever nothing above is reachable from here.
function climbTo(bot, spot, x, z, opening = false) {
  const nav = bot.game.nav, P = bot.game.map && bot.game.map.patrol;
  const baseChance = SEARCH.highChance[bot.style?.name] || 0;
  const openGate = BOT_HOOKS.alertRealism && opening && P && P.openHighBias !== undefined;
  const bias = openGate ? P.openHighBias : (P?.highBias || 0);
  const chance = P ? (openGate ? bias : Math.max(baseChance || 0.22, bias)) : baseChance;
  if (!chance || Math.random() >= chance) return spot;
  if (P && P.highSpots && P.highSpots.length && Math.random() < 0.55) {
    const reach = (P.highRange || SEARCH.highRange) * 1.6, cand = [];
    for (const h of P.highSpots) if (length2(h[0] - x, h[2] - z) < reach) cand.push(h);
    if (cand.length) {
      const h = cand[Math.floor(Math.random() * cand.length)];
      const fn = nav.nodeAt(h[0], h[1], h[2], 2);
      if (fn && nav.main[fn.id] && !(bot.badDest === fn && bot.game.time < bot.badDestUntil)) return fn;
    }
  }
  const ground = nav.nodeAt(x, bot.body.y, z, 2);
  const range = P && P.highRange ? P.highRange : SEARCH.highRange;
  const n = highSpotNear(nav, x, z, ground ? ground.h : bot.body.y, range, SEARCH.highUp, undefined, !!P);
  if (!n || (bot.badDest === n && bot.game.time < bot.badDestUntil)) return spot;
  return n;
}

// Seconds since this bot last had anything (saw, heard or hit by the enemy); counted from its spawn, so a
// fresh bot starts the clock at nought rather than at the beginning of the match.
function quietFor(bot) {
  const g = bot.game, S = bot.senses;
  const since = S && S.focus ? S.focus.fightT : -Infinity;
  return Math.max(0, g.time - Math.max(bot.spawnT || 0, since));
}

// the solo patrol spot: a random walkable node 8-36 m away (the first of up to 8 draws that is)
function soloSpot(nav, b) {
  let n = null;
  for (let i = 0; i < 8; i++) {
    n = nav.randomSpot();
    const d = n ? length2(n.x - b.x, n.z - b.z) : 0;
    if (d > 8 && d < 36) break;
  }
  return n;
}

export function pickPatrol(bot, opening = false) {
  const nav = bot.game.nav, b = bot.body;
  noteLevel(bot);
  // a lone bot has no lane to walk: it searches the ground between the two spawn ends (bot_search.js)
  if (searching(bot)) return searchGoal(bot) || soloSpot(nav, b);
  if (matesOf(bot).n < 2 && !bot.role) return soloSpot(nav, b); // no spawn knowledge: a random walk
  let best = null, bs = -Infinity;
  for (let i = 0; i < 5; i++) {
    const n = roleSpot(bot, opening) || soloSpot(nav, b);
    if (!n) continue;
    const s = spacing(bot, n.x, n.z) + rand(0, 1);
    if (s > bs) { bs = s; best = n; }
  }
  return best;
}
