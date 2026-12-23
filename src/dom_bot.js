// Bot objective choice for Hold mode (pure: no DOM, no three.js, no network).
//
//   chooseAssignment({ id, team, x, z, points, mates, current, now })
//     points:  [{ x, z, owner, contested, by, progress?, blue?, red? }]
//     mates:   [{ id, pt, role }]  the living teammates' current assignments (self excluded)
//     current: this bot's assignment from last time ({ pt, role, at }) or null
//     -> { pt, role: 'capture' | 'defend' | 'roam', at, dist }
//
// Rules, in priority order:
//   1. One defender on an owned point an enemy is pushing, within BOT.defendRange. While the team holds
//      fewer than BOT.attackBelow points, a secured point (nobody from the other team standing in it) is
//      not defended: that bot goes to attack.
//   2. Otherwise a point the team does not own. Bots fill the nearest point, then the home wing, up to half
//      the team before anyone crosses to the enemy wing, unless this bot is already closer to that wing than
//      to home. While the team holds fewer than BOT.attackBelow points, a contest the team is not winning
//      comes first, even when that point is already at half the team, so the fight happens on the circle.
//   3. Never more than half the living team on one point unless it is the last point still needed or the
//      contest above.
//   4. Nothing to take and nothing to defend: roam the owned point with the fewest teammates.
// A bot keeps its objective for BOT.rethink seconds and only switches when the new point is BOT.switchMargin
// closer, so objectives do not flip-flop between frames.
import { BOT } from './dom_config.js';

export const ROLE = { capture: 'capture', defend: 'defend', roam: 'roam' };
const isTeam = (t) => t === 0 || t === 1;
const idle = (now) => ({ pt: -1, role: ROLE.roam, at: now, dist: 0 });
const wingOf = (team, n) => (team === 0 ? 0 : n - 1);

export function chooseAssignment(o = {}) {
  const now = Number.isFinite(o.now) ? o.now : 0;
  const cur = o.current && o.current.pt >= 0 && ROLE[o.current.role] ? o.current : null;
  const pts = o.points || [], mates = o.mates || [], team = o.team;
  if (!isTeam(team) || !pts.length) return idle(now);
  const ctx = tally(o, pts, mates, team, now);
  const rush = urgentFinish(ctx);
  if (rush >= 0 && (!cur || cur.pt !== rush) && (!cur || ourProgress(ctx, cur.pt) < BOT.finishAt)) {
    return { pt: rush, role: ROLE.capture, at: now, dist: round(ctx.dist(rush)) };
  }
  if (cur && now - cur.at < BOT.rethink) return cur;
  const defence = defendPoint(ctx);
  if (defence >= 0) return keepTarget(cur, pts, ROLE.defend, defence, ctx.dist, now);
  if (ctx.open.length) {
    const pick = capturePoint(ctx);
    return keepTarget(cur, pts, ROLE.capture, pick, ctx.dist, now, (i) => ctx.pts[i].owner !== team && (ctx.sole || ctx.load[i] < ctx.most));
  }
  const roam = roamPoint(ctx);
  if (roam < 0) return idle(now);
  return keepTarget(cur, pts, ROLE.roam, roam, ctx.dist, now);
}

function tally(o, pts, mates, team, now) {
  const foe = 1 - team;
  // The caller passes the living team. Falling back to the mates list under-counts on the first pass,
  // and that first pass is what hysteresis then refuses to undo.
  const size = Number.isFinite(o.size) && o.size >= 1 ? Math.floor(o.size) : mates.length + 1;
  const load = new Array(pts.length).fill(0), defended = new Array(pts.length).fill(0);
  for (const m of mates) {
    if (!m || !(m.pt >= 0) || m.pt >= pts.length) continue;
    load[m.pt]++;
    if (m.role === ROLE.defend) defended[m.pt]++;
  }
  const open = [];
  let held = 0;
  for (let i = 0; i < pts.length; i++) {
    if (pts[i].owner === team) held++;
    else open.push(i);
  }
  return {
    o, pts, team, foe, now, load, defended, open, held,
    most: Math.max(1, Math.floor(size * BOT.halfTeam)),
    sole: open.length === 1,
    wing: wingOf(team, pts.length),
    dist: (i) => Math.hypot(o.x - pts[i].x, o.z - pts[i].z),
  };
}

// One threatened owned point, the nearest. A secured point is skipped while the team holds fewer than two.
function defendPoint(ctx) {
  let threat = -1, threatD = Infinity;
  for (let i = 0; i < ctx.pts.length; i++) {
    const p = ctx.pts[i];
    if (p.owner !== ctx.team || ctx.defended[i] > 0) continue;
    if (!p.contested && p.by !== ctx.foe) continue;
    if (!p.contested && ctx.held < BOT.attackBelow) continue;
    const d = ctx.dist(i);
    if (d < threatD) { threatD = d; threat = i; }
  }
  return threat >= 0 && threatD <= BOT.defendRange ? threat : -1;
}

function ourProgress(ctx, i) {
  const raw = Number.isFinite(ctx.pts[i].progress) ? ctx.pts[i].progress : 0;
  return Math.max(-1, Math.min(1, raw)) * (ctx.team === 0 ? 1 : -1);
}

function pointScore(ctx, i) {
  const wing = i === ctx.wing ? BOT.homeBias : 0;
  return ctx.dist(i) - BOT.pushBonus * Math.max(0, ourProgress(ctx, i)) - wing;
}

const byScore = (ctx) => (a, b) => pointScore(ctx, a) - pointScore(ctx, b) || a - b;

function losingContest(ctx, i) {
  const p = ctx.pts[i];
  if (!p.contested) return false;
  const friends = ctx.team === 0 ? p.blue : p.red;
  const enemies = ctx.team === 0 ? p.red : p.blue;
  if (!Number.isFinite(friends) || !Number.isFinite(enemies)) return true;
  return friends <= enemies;
}

const enemyWing = (ctx) => (ctx.wing === 0 ? ctx.pts.length - 1 : 0);

// A point we already have more than half way is finished immediately, even inside the re-think window,
// unless this bot is already finishing one. Otherwise the 2 s lock spends the capture decaying.
function urgentFinish(ctx) {
  let best = -1, bestS = Infinity;
  const far = enemyWing(ctx), cross = canCross(ctx);
  for (const i of ctx.open) {
    if (ourProgress(ctx, i) < BOT.finishAt) continue;
    if (!ctx.sole && ctx.load[i] >= ctx.most) continue;
    if (!cross && i === far) continue;
    const s = pointScore(ctx, i);
    if (s < bestS) { bestS = s; best = i; }
  }
  return best;
}

// The far wing stays closed while our wing is still short of half the team, unless this bot is already
// nearer to it than to home (it is standing there, so it takes it).
function canCross(ctx) {
  const far = enemyWing(ctx);
  if (ctx.sole || !ctx.open.includes(ctx.wing) || ctx.load[ctx.wing] >= ctx.most) return true;
  if (!ctx.open.includes(far)) return true;
  return ctx.dist(far) < ctx.dist(ctx.wing);
}

// Nearest under-filled point, home wing included via pointScore. A contest the team is not winning is
// taken even when it is already at half the team, so extras join the circle instead of crossing the map.
function capturePoint(ctx) {
  const better = byScore(ctx);
  const pool = canCross(ctx) ? ctx.open : ctx.open.filter((i) => i !== enemyWing(ctx));
  if (ctx.held < BOT.attackBelow) {
    const hot = pool.filter((i) => losingContest(ctx, i));
    if (hot.length) return hot.sort(better)[0];
  }
  const room = pool.filter((i) => ctx.sole || ctx.load[i] < ctx.most).sort(better);
  if (room.length) return room[0];
  const any = pool.slice().sort(better);
  return any.length ? any[0] : ctx.open.slice().sort(better)[0];
}

function roamPoint(ctx) {
  let roam = -1, best = Infinity;
  for (let i = 0; i < ctx.pts.length; i++) {
    if (ctx.pts[i].owner !== ctx.team) continue;
    const s = ctx.load[i] * BOT.roamLoad + ctx.dist(i);
    if (s < best) { best = s; roam = i; }
  }
  return roam;
}

const round = (v) => Math.round(v * 10) / 10;

// Stay on the current target unless the new best one is at least BOT.switchMargin closer.
function keepTarget(cur, pts, role, pt, dist, now, valid = () => true) {
  if (cur && cur.pt >= 0 && cur.pt < pts.length && cur.role === role && valid(cur.pt)) {
    const curD = dist(cur.pt), newD = dist(pt);
    if (newD >= curD * (1 - BOT.switchMargin)) return { pt: cur.pt, role, at: now, dist: round(curD) };
  }
  return { pt, role, at: now, dist: round(dist(pt)) };
}
