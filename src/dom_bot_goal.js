// Bot objectives in Hold mode. The assignment chosen by dom_bot.chooseAssignment is
// the bot's standing objective; this module only turns it into a navigation destination for the existing goal
// system (bot_brain.js / bot_roles.js), so combat is untouched: a bot that sees, hears or is hit still picks
// engage / cover / retreat through bot_eval.js and comes back to its objective afterwards.
//   assignHoldBots(game)  host side, HOLD.assignHz times a second: bot.domAssign on every AI bot it owns
//   holdDest(game, bot)   the nav node for an objective: walk to the point, then hold inside its circle on the
//                         side the enemy comes from (that is the cover-ish stance for both roles)
//   installHoldGoal()     one small hook: Brain._go takes the hold destination while the goal is 'patrol'
import { chooseAssignment, ROLE } from './dom_bot.js';
import { pointInfo } from './dom_rules.js';
import { DOM } from './dom_config.js';
import { Brain } from './bot_brain.js';
import { HOLD } from './config_hold.js';

// the living teammates' current objectives (self excluded): the memory dom_bot.js coordinates through
function matesOf(game, c) {
  const out = [];
  for (const o of game.roster.list) {
    if (o === c || o.team !== c.team) continue;
    const e = o.ent;
    if (!e || !e.alive || !e.domAssign || !(e.domAssign.pt >= 0)) continue;
    out.push(e.domAssign);
  }
  return out;
}

function livingOn(game, team) {
  let n = 0;
  for (const o of game.roster.list) {
    if (o.team !== team) continue;
    const e = o.ent;
    if (e && e.alive) n++;
  }
  return n;
}

export function assignHoldBots(game) {
  const D = game.dom, R = game.roster;
  if (!D || !D.st || !R) return 0;
  const info = pointInfo(D.st, D.info || (D.info = []));
  const size = [livingOn(game, 0), livingOn(game, 1)];
  let n = 0;
  for (const c of R.list) {
    const bot = c.ent;
    if (c.kind !== 'bot' || !bot || bot.remote) continue;
    if (!bot.alive || bot.companion?.alive) { bot.domAssign = null; continue; }
    bot.domAssign = chooseAssignment({
      id: c.id, team: c.team, x: bot.body.x, z: bot.body.z, points: info,
      mates: matesOf(game, c), current: bot.domAssign || null, now: game.time,
      size: size[c.team],
    });
    n++;
  }
  return n;
}

// the direction the attackers come from: the nearest living enemy, else the enemy team's spawn end
function threatDir(game, team, p) {
  let best = null, bd = Infinity;
  for (const c of game.roster.list) {
    const e = c.ent;
    if (c.team === team || !e || !e.alive || !e.body) continue;
    const d = Math.hypot(e.body.x - p[0], e.body.z - p[2]);
    if (d < bd) { bd = d; best = e.body; }
  }
  if (!best && game.map) {
    const pts = team === 0 ? game.map.spawnsB : game.map.spawnsA;
    if (pts && pts.length) {
      let x = 0, z = 0;
      for (const q of pts) { x += q[0]; z += q[2]; }
      best = { x: x / pts.length, z: z / pts.length };
    }
  }
  if (!best) return null;
  const dx = best.x - p[0], dz = best.z - p[2], d = Math.hypot(dx, dz);
  return d > 0.01 ? { x: dx / d, z: dz / d } : null;
}

const STAND = 0.55; // share of the capture radius a holder stands out from the centre
// A bot walks to its point in hops rather than in one path. On a large map the pathfinder gives up after its
// expansion cap on a 100 m run over terraces (src/nav.js), and a hop that has to detour around a wall is
// re-drawn next time from a jittered spot instead of being repeated for ever.
const HOP_SPREAD = 6; // m of scatter around the hop point, so a blocked hop is not retried identically

export function holdDest(game, bot) {
  const D = game.dom, nav = game.nav, a = bot && bot.domAssign;
  if (!D || !D.st || !nav || !a || !(a.pt >= 0) || a.pt >= DOM.points || !bot.body) return null;
  const p = D.st.points[a.pt], b = bot.body;
  const d = Math.hypot(b.x - p[0], b.z - p[2]);
  // progress since the last objective call: a bot that has not moved is retried with a shorter hop
  if (d > DOM.radius * 0.85) bot.domStuck = bot.domLX !== undefined && Math.hypot(b.x - bot.domLX, b.z - bot.domLZ) < 0.6 ? (bot.domStuck || 0) + 1 : 0;
  bot.domLX = b.x; bot.domLZ = b.z;
  if (d > DOM.radius * 0.85) {
    // still outside: a hop towards the point (the last one lands on it)
    if (d > HOLD.hop) {
      // the hop stays on the bot's own ground height: a straight line to a point two terraces up asks the
      // pathfinder for a detour it gives up on, while a same-level hop is a short search that succeeds.
      // A hop that leaves the bot standing (the last one found no route) gets shorter each time, and a very
      // short one becomes a wander step, so an awkward corner costs seconds and not the whole match.
      const stuck = bot.domStuck || 0, len = Math.max(HOLD.hopMin, HOLD.hop / (1 + stuck * HOLD.hopCut));
      const t = len / d, hx = b.x + (p[0] - b.x) * t, hz = b.z + (p[2] - b.z) * t;
      // the first tries keep the bot's own ground level; once it is not making progress the hop asks for the
      // point's height instead, which is what finds the stairs up a terrace
      const hy = stuck > 0 ? p[1] : b.y;
      const hop = nav.randomNear(hx, hy, hz, 0.5, HOP_SPREAD, 8);
      // two failed hops in a row: any walkable ground near here will do, exactly as the AI's own unstick does
      if (stuck >= 2) return nav.randomNear(b.x, b.y, b.z, HOLD.hopMin, HOLD.hop, 10);
      if (hop && Math.hypot(hop.x - hx, hop.z - hz) <= HOP_SPREAD) return hop;
      return nav.randomNear(b.x, b.y, b.z, HOLD.hopMin, HOLD.hop, 10);
    }
    bot.domStuck = 0;
    return nav.randomNear(p[0], p[1], p[2], 0.2, 2.5, 6) || nav.nodeAt(p[0], p[1], p[2], 3);
  }
  const dir = threatDir(game, bot.team, p);
  const sj = 0.18; // a little scatter so a squad does not stand on one spot
  const sx = p[0] + (dir ? dir.x * DOM.radius * STAND : 0) + (Math.random() - 0.5) * sj;
  const sz = p[2] + (dir ? dir.z * DOM.radius * STAND : 0) + (Math.random() - 0.5) * sj;
  return nav.randomNear(sx, p[1], sz, 0.4, DOM.radius * 0.35, 6) || nav.nodeAt(p[0], p[1], p[2], 3);
}

let installed = false;

// Brain._go is where every goal hands its destination to the pathfinder; a patrol with a hold objective
// walks to the point instead of its lane. Nothing else changes.
export function installHoldGoal() {
  if (installed) return false;
  installed = true;
  const go = Brain.prototype._go;
  Brain.prototype._go = function (node) {
    const g = this.bot && this.bot.game, hold = !!(node && this.goal === 'patrol' && g && g.mode === 'hold');
    if (hold) {
      const dest = !this.bot.companion?.alive && holdDest(g, this.bot);
      if (dest) node = dest;
    }
    if (go.call(this, node)) return true;
    // no route to the objective this time: one wander step at once, so a corner costs a second and not a run
    const b = this.bot.body, nav = g && g.nav;
    const w = hold && nav && nav.randomNear ? nav.randomNear(b.x, b.y, b.z, HOLD.hopMin, HOLD.hop, 8) : null;
    return w ? go.call(this, w) : false;
  };
  return true;
}

export { ROLE };
