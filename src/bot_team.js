// The AI's teammate rules on the live game; the maths is in bot_team_math.js.
//   matesOf(bot)              living members of the bot's team (itself included) as mate records, n used
//   fallbackFoe(bot)          the combatant to face when no track holds anything: nearest living enemy
//   laneClear(bot, eye, dir, dist, def)   no teammate in the line of fire, none inside an explosive's blast
//   fragSafe(bot, x, y, z)    no teammate within a frag's radius of (x, y, z)
//   spacing(bot, x, z)        destination score: -AI_TEAM.spacePenalty near a teammate or its destination
//   steerApart(bot, out)      separation push (m/s) from teammates closer than 1 m
//   yieldWay(bot)             an idle bot in a moving teammate's way steps aside to a neighbouring node
//   callout(bot, tr)          a newly spotted enemy: teammates within range get a heard-quality memory of it
//   hintBots(game)            large-map pacing cue: resume a stalled patrol
import { length2 } from './bot_math.js';
import { AI_TEAM as T } from './config_bot_team.js';
import { GRENADE } from './config.js';
import { BOT_TUNING, BOT_HOOKS } from './bot_hooks.js';
import { laneBlocked, blastNear, spacingPenalty, separation, inTheWay, calloutQuality, reloadingMateNear, mateEngaging } from './bot_team_math.js';

const NONE = Object.freeze(Object.assign([], { n: 0 }));
const _quality = {};
const _sep = { x: 0, z: 0 };
// The realism profile's separation config (a wider personal space than the legacy Standard bubble).
const _sepReal = { ...T, separateDist: T.separateDistReal, separateGain: T.separateGainReal };

// fill out[] with the living members of team (reused records); returns out with out.n set
export function fillMates(R, team, out) {
  let n = 0;
  for (let i = 0; i < R.list.length; i++) {
    const c = R.list[i], e = c.ent;
    if (c.team !== team || !e || !e.alive || !e.body) continue;
    const m = out[n] || (out[n] = { id: 0, x: 0, y: 0, z: 0, cy: 0, vx: 0, vz: 0, human: false, hasDest: false, dx: 0, dz: 0, reloading: false, focusId: 0, hp: 100, ent: null });
    const b = e.body, br = c.kind === 'bot' && !e.remote ? e.brain : null;
    const st = e.weapons && e.current ? e.weapons[e.current] : null;
    m.id = c.id; m.ent = e; m.human = c.kind !== 'bot';
    m.x = b.x; m.y = b.y; m.z = b.z; m.cy = b.y + (e.crouching ? 0.8 : 1.2); m.vx = b.vx || 0; m.vz = b.vz || 0;
    m.hasDest = !!(br && br.dest); m.dx = m.hasDest ? br.dest.x : 0; m.dz = m.hasDest ? br.dest.z : 0;
    m.reloading = !!(st && st.reloading);
    m.focusId = e.senses && e.senses.visible ? e.senses.focusId : 0;
    m.hp = e.hp ?? 100;
    n++;
  }
  out.n = n;
  return out;
}

export function matesOf(bot) {
  const g = bot.game, R = g.roster;
  if (!R || !(bot.team >= 0)) return NONE;
  return g.squad && g.squad.mates ? g.squad.mates(bot.team) : fillMates(R, bot.team, []);
}

export function fallbackFoe(bot) {
  const R = bot.game.roster;
  if (!R) return bot.game.player ? { id: 0, ent: bot.game.player } : null;
  let best = null, bd = Infinity, first = null;
  const b = bot.body;
  for (const c of R.list) {
    if (!c.ent || c.id === bot.id || !R.hostile(bot.id, c.id, false)) continue;
    if (!first) first = c;
    if (!c.ent.alive) continue;
    const d = length2(c.ent.body.x - b.x, c.ent.body.z - b.z);
    if (d < bd) { bd = d; best = c; }
  }
  return best || first;
}

export function laneClear(bot, eye, dir, dist, def) {
  const M = matesOf(bot);
  if (M.n < 2) return true;
  if (laneBlocked(eye.x, eye.y, eye.z, dir.x, dir.y, dir.z, dist, M, M.n, bot.id, T.laneRadius)) return false;
  if (!(def.radius > 0) || !def.projectile) return true;
  return !blastNear(eye.x + dir.x * dist, eye.y + dir.y * dist, eye.z + dir.z * dist, M, M.n, bot.id, def.radius + T.blastMargin);
}

export function fragSafe(bot, x, y, z) {
  const M = matesOf(bot);
  return M.n < 2 || !blastNear(x, y + 1, z, M, M.n, bot.id, GRENADE.radius + T.blastMargin);
}

export function spacing(bot, x, z) {
  const M = matesOf(bot);
  return M.n < 2 ? 0 : spacingPenalty(x, z, M, M.n, bot.id, T);
}

export function steerApart(bot, out) {
  const M = matesOf(bot);
  if (M.n < 2) { out.x = 0; out.z = 0; return out; }
  return separation(bot.body.x, bot.body.z, M, M.n, bot.id, BOT_HOOKS.alertRealism ? _sepReal : T, out);
}

// called a few times a second per bot (bot.js)
export function yieldWay(bot) {
  const br = bot.brain, b = bot.body;
  if (!br.arrived() || bot.senses.visible || length2(b.vx, b.vz) > 0.4) return false;
  const M = matesOf(bot);
  for (let i = 0; i < M.n; i++) {
    const m = M[i];
    if (m.id === bot.id || !inTheWay(b.x, b.z, m, T)) continue;
    // step to the side of its motion that is farther from it
    const sp = length2(m.vx, m.vz), px = -m.vz / sp, pz = m.vx / sp;
    const side = (b.x - m.x) * px + (b.z - m.z) * pz >= 0 ? 1 : -1;
    const n = bot.game.nav.nodeAt(b.x + px * side * 1.6, b.y, b.z + pz * side * 1.6, 2);
    if (n && bot.game.nav.main[n.id]) { br.waiting = false; br._go(n); return true; }
  }
  return false;
}

export function callout(bot, tr) {
  const M = matesOf(bot), e = tr.ent;
  if (M.n < 2 || !e) return 0;
  const b = bot.body, pb = e.body;
  let told = 0;
  for (let i = 0; i < M.n; i++) {
    const m = M[i], mate = m.ent;
    if (m.id === bot.id || m.human || !mate.senses || mate.remote) continue;
    if (length2(m.x - b.x, m.z - b.z) > T.calloutRange) continue;
    const q = calloutQuality(mate.diff && mate.diff.label, T, _quality);
    if (mate.senses.inform(tr.id, pb.x, pb.y, pb.z, q.conf, q.err)) told++;
  }
  bot.game.callouts?.perceive('spot', bot, pb); // the spoken / captioned callout (src/callouts.js)
  return told;
}

export function calloutCover(bot, mate) {
  if (mate && mate.human) bot.game.callouts?.perceive('covering', bot, null);
}

export function reloadingMate(bot) {
  const M = matesOf(bot);
  if (M.n < 2) return null;
  // the local player's reload lives in his arsenal (src/weapons.js states[current]), not on a mate record
  const g = bot.game, me = g.roster && g.roster.local, A = g.arsenal, st = A && A.states && A.states[A.current];
  if (me && me.team === bot.team && g.player && g.player.alive && st && st.reloading) {
    const pb = g.player.body;
    if (length2(pb.x - bot.body.x, pb.z - bot.body.z) < BOT_TUNING.coverMateDist) {
      for (let i=0; i<M.n; i++) if (M[i].id === me.id) return M[i];
    }
  }
  return reloadingMateNear(bot.body.x, bot.body.z, M, M.n, bot.id, BOT_TUNING.coverMateDist);
}

export function mateFighting(bot, targetId) {
  const M = matesOf(bot);
  return M.n >= 2 && mateEngaging(M, M.n, bot.id, targetId);
}

// The large-map pacing cue can restart a stale patrol. It reveals no enemy position.
export function hintBots(game) {
  if (!game.roster) return;
  for (const c of game.roster.list) {
    const bot = c.ent;
    if (c.kind !== 'bot' || !bot?.alive || bot.remote || bot.brain.goal !== 'patrol' || bot.senses.mem.valid) continue;
    bot.brain.fresh = true;
    bot.brain.pauseT = bot.brain.thinkT = 0;
  }
}
