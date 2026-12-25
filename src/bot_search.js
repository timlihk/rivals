// Looking for a fight when nothing has been seen or heard (BOTDUEL). A bot with teammates patrols its lane
// (bot_roles.js roleSpot) and one of them usually walks into the enemy; a lone bot has nobody to follow, so
// its patrol has to do the looking or the duel never happens. The plan uses only what a player knows: the
// two spawn areas of this map (both ends of the round, noted by bot.js reset through noteSpawn) and the
// ground between them. It never reads the opponent's true position - a sighting or a sound replaces the
// plan at once through the normal senses (investigate / hunt in bot_brain.js).
//
// The walk a player makes: cross to the enemy end, clear around their spawn area (nobody sits still on the
// open ground in front of a spawn), then sweep back and forth across the routes between the two ends,
// stopping to listen at the end of each leg. A leg that cannot be walked (a blocked path, a closed door) is
// given up after a couple of seconds instead of being retried forever. On a map with stacked floors (The
// Peak's terraces, School, Central) the bot, after the ring round their area, walks to their spawn points that
// the ring did not cover, each on its own floor, and every sweep leg goes to the floor over its spot that it
// has walked longest ago (src/bot_levels.js): a spawn area spread over three terraces is searched on all three.
//   noteSpawn(bot, x, z)   record both ends of the round at spawn time (the duel zone lists are swapped in
//                          for that call only, so this is the one moment the compact ends are readable)
//   searchGoal(bot)        nav node for the next search leg (null: no spawn knowledge, use a random spot)
//   searching(bot)         true when this bot has no teammates and no role, i.e. it has to find the fight
//   highSpotNear(nav, ..)  an elevated walkable spot near a point (patrol height, marksman posts)
import { length2 } from './bot_math.js';
import { SEARCH } from './config_bot_team.js';
import { matesOf } from './bot_team.js';
import { noteLevel, levelFor, levelKey } from './bot_levels.js';

const notes = new WeakMap(); // bot -> { own: {x, z}, enemy: {x, z}, pts: enemy spawn points [x, y, z], life }
const plans = new WeakMap(); // bot -> the search plan of this life

const centre = (pts) => {
  if (!pts || !pts.length) return null;
  let x = 0, z = 0;
  for (const p of pts) { x += p[0]; z += p[2]; }
  return { x: x / pts.length, z: z / pts.length };
};

// Both spawn areas of the round, recorded at spawn: the end the bot started in tells it which end is the
// enemy's. map.spawnsA / spawnsB are the compact duel lists while a duel round starts (src/namwai_spawns.js),
// so calling this from Bot.reset is what makes a compact 1v1 search the compact ends.
export function noteSpawn(bot, x, z) {
  const map = bot.game && bot.game.map;
  const a = centre(map && map.spawnsA), b = centre(map && map.spawnsB);
  if (!a || !b || length2(a.x - b.x, a.z - b.z) < 4) { notes.delete(bot); return; }
  const side = length2(x - a.x, z - a.z) <= length2(x - b.x, z - b.z) ? 0 : 1;
  const pts = ((side ? map.spawnsA : map.spawnsB) || []).map((p) => [p[0], p[1], p[2]]);
  notes.set(bot, { own: side ? b : a, enemy: side ? a : b, pts, life: bot.life });
}

export function spawnEnds(bot) { return notes.get(bot) || null; }

// A bot that has to find the fight by itself: alone, and without a lane or a leader from team play.
export function searching(bot) {
  return !!notes.get(bot) && !bot.role && matesOf(bot).n < 2;
}

function planOf(bot) {
  let st = plans.get(bot);
  if (!st || st.life !== bot.life) {
    st = { life: bot.life, stage: 'close', k: 0, share: SEARCH.sweepShare[1], dir: -1, side: 1,
      legNo: 0, lid: -1, x0: 0, z0: 0, t0: 0, tBest: 0, bestD: Infinity, legY: null, order: null, walked: new Set() };
    plans.set(bot, st);
  }
  return st;
}

// the next leg of the walk: cross to their end, clear around it, walk to the spawn points the ring did not
// cover, then sweep the band between the two ends
function advance(st, n, b) {
  st.legNo++;
  if (st.stage === 'close') { st.stage = 'points'; st.k = 0; st.order = pointOrder(n, b); }
  else if (st.stage === 'points') st.k++;
  else if (st.stage === 'clear') {
    if (++st.k >= SEARCH.clearLegs) { st.stage = 'sweep'; st.k = 0; st.share = SEARCH.sweepShare[1]; st.dir = -1; }
  } else {
    // each sweep leg is off to the other side of the line, so a pass checks both sets of routes
    const [lo, hi] = SEARCH.sweepShare;
    st.side = -st.side;
    st.share += SEARCH.sweepStep * st.dir;
    if (st.share > hi) { st.share = hi; st.dir = -1; }
    else if (st.share < lo) { st.share = lo; st.dir = 1; }
  }
  if (st.stage === 'points' && st.k >= st.order.length) { st.stage = 'clear'; st.k = 0; }
}

// Their spawn points as a walk: each next one the nearest to the last, climbs counted at twice their height.
// The points come before the ring round the area: a round starts with the opponent standing on one of them,
// and a player who knows the map looks there first. (The ring came first once, on whatever floor the bot was
// on; on The Peak's terraces a Rookie then circled for a minute and a half one floor away from a player who
// had not moved.)
function pointOrder(n, b) {
  const left = n.pts.slice();
  const order = [];
  let x = b.x, y = b.y, z = b.z;
  while (left.length && order.length < SEARCH.pointLegs) {
    let bi = 0, bd = Infinity;
    for (let i = 0; i < left.length; i++) {
      const p = left[i], d = length2(p[0] - x, p[2] - z) + Math.abs(p[1] - y) * 2;
      if (d < bd) { bd = d; bi = i; }
    }
    const p = left.splice(bi, 1)[0];
    order.push(p); x = p[0]; y = p[1]; z = p[2];
  }
  return order;
}

// Has the bot looked at spawn point p from where it stands? With a clear line to it and the point in front of
// its eyes, yes (had the opponent stood there, the senses would have it). With a clear line but the eyes
// elsewhere it glances at the point, and the answer comes on a later call.
function lookedAt(bot, p) {
  const b = bot.body, ph = bot.game.physics;
  if (!ph || !ph.los || !ph.los(b.x, b.y + 1.6, b.z, p.x, p.y + 1.2, p.z)) return false;
  const want = Math.atan2(-(p.x - b.x), -(p.z - b.z));
  let d = want - (bot.yaw || 0); d = Math.abs(Math.atan2(Math.sin(d), Math.cos(d)));
  if (d < SEARCH.pointCone) return true;
  if (bot.senses && bot.senses.glance) bot.senses.glance(p.x, p.z, 0.05, SEARCH.scanHold);
  return false;
}

const share = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t });

// where this leg wants the bot to stand
function legGoal(st, n, bot, px, pz) {
  if (st.stage === 'close') {
    const off = (bot.style ? bot.style.width : 0.8) * SEARCH.closeSide;
    return { x: n.enemy.x + px * off, z: n.enemy.z + pz * off, r: SEARCH.closeNear };
  }
  if (st.stage === 'clear') {
    // walk round their spawn area: successive angles round it, a shorter and then a wider ring
    const a = (st.k / SEARCH.clearLegs) * Math.PI * 2 + SEARCH.clearStart;
    const r = SEARCH.clearRing[0] + (SEARCH.clearRing[1] - SEARCH.clearRing[0]) * ((st.k % 2) ? 0.75 : 0.25);
    return { x: n.enemy.x + Math.cos(a) * r, z: n.enemy.z + Math.sin(a) * r, r: SEARCH.sweepNear };
  }
  if (st.stage === 'points') {
    const p = st.order[st.k];
    return { x: p[0], y: p[1], z: p[2], r: SEARCH.sweepNear };
  }
  const g = share(n.own, n.enemy, st.share);
  g.x += px * SEARCH.sweepSide * st.side; g.z += pz * SEARCH.sweepSide * st.side;
  g.r = SEARCH.sweepNear;
  return g;
}

// One leg of the search: the nav node to walk to, or null when this map has no usable spawn ends.
export function searchGoal(bot) {
  const nav = bot.game.nav, b = bot.body, n = notes.get(bot);
  if (!nav || !n) return null;
  const st = planOf(bot), now = bot.game.time;
  noteLevel(bot);
  st.walked.add(levelKey(b.y));
  const dx = n.enemy.x - n.own.x, dz = n.enemy.z - n.own.z, len = length2(dx, dz) || 1;
  const px = -dz / len, pz = dx / len; // across the spawn-to-spawn line
  let goal = legGoal(st, n, bot, px, pz);
  // this leg is done when the bot stands on it (on its floor), and given up when it has not moved towards
  // it for a while
  for (let guard = 0; guard < 4 + SEARCH.pointLegs; guard++) {
    const cur = st.lid === st.legNo, y = goal.y !== undefined ? goal.y : cur ? st.legY : null;
    const flat = length2(b.x - goal.x, b.z - goal.z);
    // a spawn point is also done once the bot has looked at it from close by and found it empty
    const seen = st.stage === 'points' && flat < SEARCH.pointSee && lookedAt(bot, goal);
    const there = seen || (flat < goal.r && (y === null || Math.abs(b.y - y) < SEARCH.levelGap));
    // how close the bot has come (height counted too): no metre gained for legGiveUp s and the leg is dropped
    const d = length2(b.x - goal.x, b.z - goal.z) + (y === null ? 0 : Math.abs(b.y - y));
    if (cur && d < st.bestD - SEARCH.legMove) { st.bestD = d; st.tBest = now; }
    // (a walk round a terrace wall first leads away from the goal: that is not being stuck, so the count
    // also restarts when the bot stands legDetour m from where it last did; shuffling at a stair never does)
    if (cur && length2(b.x - st.cx, b.z - st.cz) > SEARCH.legDetour) { st.cx = b.x; st.cz = b.z; st.tBest = now; }
    const stalled = cur && ((now - st.t0 > SEARCH.legStall && length2(b.x - st.x0, b.z - st.z0) < SEARCH.legMove) ||
      now - st.tBest > SEARCH.legGiveUp || now - st.t0 > SEARCH.legMax);
    if (!there && !stalled) break;
    advance(st, n, b);
    goal = legGoal(st, n, bot, px, pz);
  }
  if (st.lid !== st.legNo) {
    st.lid = st.legNo; st.x0 = b.x; st.z0 = b.z; st.cx = b.x; st.cz = b.z; st.t0 = now; st.tBest = now; st.bestD = Infinity;
    // crossing and the ring stay on the floor the bot is on (quick); the spawn points carry their own floor
    // and the sweep takes the floor walked longest ago
    st.legY = goal.y !== undefined ? goal.y : st.stage === 'sweep' ? levelFor(bot, nav, goal.x, goal.z) : b.y;
  }
  bot.searchLeg = st.stage + st.k; // for tools
  const node = nav.nodeAt(goal.x, st.legY, goal.z, 6);
  return node && nav.main[node.id] ? node : null;
}

// Highest walkable spot within r of (x, z) that stands at least `up` m above refY (null if none).
// Used so a marksman or a flanker has a reason to take a roof deck, a footbridge or a terrace step.
export function highSpotNear(nav, x, z, refY, r, up, samples = SEARCH.highSamples, stacked = false) {
  let best = null, bs = -Infinity;
  const targetY = stacked ? refY + up : refY;
  for (let i = 0; i < samples; i++) {
    const a = (i / samples) * Math.PI * 2 + (i % 5) * 0.11, rr = r * (0.4 + (i % 5) / 4.2);
    const n = nav.nodeAt(x + Math.cos(a) * rr, targetY, z + Math.sin(a) * rr, 1);
    if (!n || !nav.main[n.id] || n.h < refY + up) continue;
    const s = (n.h - refY) * 2 - length2(n.x - x, n.z - z) * 0.15;
    if (s > bs) { bs = s; best = n; }
  }
  return best;
}
