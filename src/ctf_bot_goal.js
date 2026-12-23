// Capture the Flag bots in the running game. The roles come from ctf_bot_roles.js; this
// module hands them to the existing goal system (bot_brain.js) with four small wrappers installed once:
//   _go      a patrol with a CTF role walks to the role's target instead of its lane
//   _patrol  an objective run (everything but defending) goes leg after leg without the lane holder's pauses,
//            at a jog, or flat out for the carrier, the returners, the pick-up and the chasers
//   _engage  a bot on an objective run that sees an enemy keeps walking its route while it shoots (a walking
//            bot aims; a sprinting one does not), unless the enemy is close and the target still far
//   think    the carrier never takes cover, peeks, retreats or searches: it walks home fighting; a bot on any
//            other objective run does not go after sounds or search, nor waits at corners once nobody is in sight
// Combat stays as it is for everyone else: a bot that sees or is hit picks engage / cover / retreat through
// bot_eval.js and comes back to its role afterwards.
//   assignCtfBots(game)  host side, CTF.assignHz times a second: bot.ctfRole on every AI bot it owns
import { Brain } from './bot_brain.js';
import { PLAYER } from './config.js';
import { SEARCH } from './config_bot_team.js';
import { CTF } from './config_ctf.js';
import { FLAG } from './ctf_rules.js';
import { assignRoles, ROLE } from './ctf_bot_roles.js';
import { ctfHop, defendSpot } from './ctf_bot_nav.js';

const RUSH = new Set([ROLE.home, ROLE.ret, ROLE.pick, ROLE.chase]);
const PUSH = new Set([ROLE.home, ROLE.ret, ROLE.pick, ROLE.chase, ROLE.attack]);
const FOLLOW = new Set([ROLE.chase, ROLE.escort]);
const REGO = 2.5;   // s between fresh legs while nothing else asks for one
const MOVED = 4;    // m a moving target (carrier) goes before a chaser or escort re-aims

const flagView = (f) => ({ s: f.s, x: f.x, y: f.y, z: f.z, by: f.by });

function bodyOf(game, id) {
  const c = id ? game.roster.get(id) : null, e = c && c.ent;
  return e && e.alive && e.body ? e.body : null;
}

// what team `team` knows: its own flag (a carried one where the last ping put it), the enemy flag, its carrier
function teamView(game, D, team) {
  const st = D.st, own = flagView(st.flags[team]), foe = flagView(st.flags[1 - team]);
  if (own.s === FLAG.carried) {
    const k = D.known[team];
    if (k) { own.x = k.x; own.y = k.y; own.z = k.z; }
  }
  let carrier = null;
  if (foe.s === FLAG.carried) {
    const b = bodyOf(game, foe.by);
    if (b) carrier = { id: foe.by, x: b.x, y: b.y, z: b.z };
  }
  return { own, foe, carrier };
}

export function assignCtfBots(game) {
  const D = game.ctf, R = game.roster;
  if (!D || !D.st || !R) return 0;
  let n = 0;
  for (let team = 0; team < 2; team++) {
    const v = teamView(game, D, team), bots = [];
    let size = 0;
    for (const c of R.list) {
      if (c.team !== team) continue;
      const e = c.ent;
      if (e && e.alive) size++;
      if (c.kind !== 'bot' || !e || e.remote) continue;
      if (!e.alive || e.companion?.alive) { e.ctfRole = null; continue; }
      bots.push({ id: c.id, x: e.body.x, z: e.body.z, alive: true, cur: e.ctfRole || null, ent: e });
    }
    const roles = assignRoles({ team, bots, flags: [v.own, v.foe], bases: D.st.bases, carrier: v.carrier, now: game.time, size });
    for (const b of bots) {
      const r = roles.get(b.id) || null;
      if (r && b.ent.ctfRole && b.ent.ctfRole.role !== r.role) b.ent.ctfGoT = 0; // a new role: a new leg at once
      b.ent.ctfRole = r;
      n++;
    }
  }
  return n;
}

// the nav node for a bot's role now
export function ctfDest(game, bot) {
  const D = game.ctf, r = bot.ctfRole, nav = game.nav;
  if (!D || !D.st || !r || !nav || !bot.body) return null;
  if (r.role === ROLE.defend) return defendSpot(nav, D.st.bases[bot.team]);
  let x = r.x, y = r.y, z = r.z;
  if (r.role === ROLE.escort) {
    const f = D.st.flags[1 - bot.team], b = f.s === FLAG.carried ? bodyOf(game, f.by) : null;
    if (b) { x = b.x; y = b.y; z = b.z; }
    const spot = nav.randomNear(x, y, z, CTF.escortGap, CTF.escortGap + 3, 8);
    if (spot && Math.hypot(bot.body.x - x, bot.body.z - z) < CTF.hop) return spot;
  }
  bot.ctfAimX = x; bot.ctfAimZ = z;
  return ctfHop(nav, bot, x, y, z);
}

function runSpeed(brain, role) {
  const D = brain.D;
  return RUSH.has(role) ? Math.min(PLAYER.sprint, D.speed * SEARCH.pace * CTF.runPace)
    : Math.min(PLAYER.sprint * SEARCH.paceCap, D.speed * SEARCH.pace);
}

// should this objective bot start a new leg now?
function wantLeg(brain, bot, r, now) {
  if (!brain.dest || brain.arrived() || now >= (bot.ctfGoT || 0)) return true;
  if (FOLLOW.has(r.role) && bot.ctfAimX !== undefined) return Math.hypot(r.x - bot.ctfAimX, r.z - bot.ctfAimZ) > MOVED;
  return false;
}

const active = (brain) => {
  const bot = brain.bot, g = bot && bot.game;
  return !!(g && g.mode === 'ctf' && g.ctf && bot.ctfRole && !bot.companion?.alive);
};

let installed = false;
let leg = false; // _patrol below already chose the node: the _go wrapper must not choose again

export function installCtfGoal() {
  if (installed) return false;
  installed = true;
  const go = Brain.prototype._go, patrol = Brain.prototype._patrol, think = Brain.prototype.think, engage = Brain.prototype._engage;
  Brain.prototype._go = function (node) {
    const ctf = node && this.goal === 'patrol' && active(this);
    if (ctf && !leg) { const dest = ctfDest(this.bot.game, this.bot); if (dest) node = dest; }
    if (go.call(this, node)) return true;
    if (!ctf) return false;
    // no route this time: one wander step at once
    const b = this.bot.body, nav = this.bot.game.nav;
    const w = nav && nav.randomNear ? nav.randomNear(b.x, b.y, b.z, CTF.hopMin, CTF.hop, 8) : null;
    return w ? go.call(this, w) : false;
  };
  Brain.prototype._patrol = function () {
    if (!active(this) || this.bot.ctfRole.role === ROLE.defend) return patrol.call(this);
    const bot = this.bot, r = bot.ctfRole, now = bot.game.time;
    this.look = 'path'; this.crouch = false; this.waiting = false; this.fresh = false;
    this.speed = runSpeed(this, r.role);
    if (!wantLeg(this, bot, r, now)) return;
    bot.ctfGoT = now + REGO;
    const dest = ctfDest(bot.game, bot);
    if (!dest) return;
    leg = true;
    try { this._go(dest); } finally { leg = false; }
  };
  // fighting on the way: an objective bot that sees an enemy farther than CTF.pushNear keeps walking its route
  // while it shoots (a walking bot aims; only a sprinting one does not), instead of stopping to trade shots
  Brain.prototype._engage = function () {
    engage.call(this);
    if (!active(this) || !PUSH.has(this.bot.ctfRole.role) || !this.bot.senses.visible) return;
    if (nearFoe(this.bot) <= CTF.pushNear && toTarget(this.bot) > CTF.flagRush) return; // near the flag: grab it
    const bot = this.bot, now = bot.game.time;
    if (this.ctfPushT > now && this.dest && !this.arrived()) return;
    const dest = ctfDest(bot.game, bot);
    if (!dest) return;
    leg = true;
    try { if (go.call(this, dest)) { this.hold = false; this.crouch = false; this.engageT = CTF.pushLeg; this.ctfPushT = now + CTF.pushLeg; } } finally { leg = false; }
  };
  Brain.prototype.think = function () {
    think.call(this);
    if (!active(this) || this.goal === 'patrol' || !offTask(this)) return;
    this._enter('patrol');
    this._patrol();
  };
  return true;
}

// a goal that leaves the bot's objective for too long: the carrier only fights (on the move) and never hides;
// everyone on an objective run skips chasing sounds and searching, and does not wait at a corner (peek) or
// stay in cover once no enemy is in sight (a measured stall: the design notes 6); a defender chases sounds only
// near its base
const SEARCHING = new Set(['investigate', 'hunt']);
const STALL = new Set(['peek', 'cover']);
function offTask(brain) {
  const bot = brain.bot, role = bot.ctfRole.role;
  if (role === ROLE.home) return brain.goal !== 'engage'; // the carrier fights on the move (_engage above), never hides
  if (role === ROLE.defend) return SEARCHING.has(brain.goal) && awayFromHome(bot) > CTF.defendRadius * CTF.defendLeash;
  if (SEARCHING.has(brain.goal)) return true;
  return PUSH.has(role) && STALL.has(brain.goal) && (brain.goal === 'peek' || !bot.senses.visible);
}

// distance to the bot's role target (its flag, base or carrier)
function toTarget(bot) {
  const r = bot.ctfRole;
  return Math.hypot(bot.body.x - r.x, bot.body.z - r.z);
}

function awayFromHome(bot) {
  const st = bot.game.ctf.st, b = st.bases[bot.team];
  return Math.hypot(bot.body.x - b[0], bot.body.z - b[2]);
}

// distance to the enemy the bot is focused on (Infinity: none)
function nearFoe(bot) {
  const f = bot.senses && bot.senses.focus, e = f && f.ent;
  if (!e || !e.body || !e.alive) return Infinity;
  return Math.hypot(e.body.x - bot.body.x, e.body.z - bot.body.z);
}

export { ROLE };
