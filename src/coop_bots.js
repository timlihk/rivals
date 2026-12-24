// Co-op Survival bots. They fight with the ordinary brain (bot_brain.js); this module only says
// where they go when they have nothing to fight, with wrappers installed once and active in this mode only:
//   enemies   walk to the nearest living player leg after leg; a rusher keeps running while it shoots; a marksman
//             stops at COOP.marksStop and holds an angle; nobody hides for long once no player is in sight
//   buddy     stays near its human; a team-mate down goes before everything: it runs there and stands by them;
//             while its human stands in a beacon it comes into the ring too (two charge twice as fast)
//   aimCoopBots(game, D, blues)   host side, twice a second: bot.coopAim (enemies) / bot.coopHelp, bot.coopLead (buddy)
import { Brain } from './bot_brain.js';
import { PLAYER } from './config.js';
import { COOP } from './config_coop.js';
import { ctfHop } from './ctf_bot_nav.js';
import { manOf } from './coop_rules.js';
import { nearest, living } from './coop_host.js';
import { inBeacon } from './coop_beacon.js';

const at = (m) => ({ id: m.id, x: m.x, y: m.y, z: m.z });

export function aimCoopBots(game, D, blues) {
  const up = living(blues), humans = up.filter((m) => m.human);
  const down = blues.filter((m) => !m.alive && m.here && manOf(D.st, m.id).down);
  for (const c of game.roster.list) {
    const e = c.ent;
    if (c.kind !== 'bot' || !e || e.remote || !e.alive) continue;
    if (c.team === COOP.redTeam) { const n = nearest(e.body, up); e.coopAim = n ? at(n.o) : null; continue; }
    const others = down.filter((m) => m.id !== c.id && !(manOf(D.st, m.id).by && manOf(D.st, m.id).by !== c.id));
    const h = nearest(e.body, others.some((m) => m.human) ? others.filter((m) => m.human) : others), l = nearest(e.body, humans);
    if (!!h !== !!e.coopHelp) e.coopGoT = 0;
    e.coopHelp = h ? at(h.o) : null;
    const b = D.st.beacon, ring = l && b && !b.done && inBeacon(b, l.o);
    e.coopLead = ring ? { id: l.o.id, x: b.x, y: b.y, z: b.z, r: COOP.beacon.radius * 0.6 } : l ? at(l.o) : null;
  }
}

const mode = (brain) => {
  const bot = brain.bot, g = bot && bot.game;
  if (!g || g.mode !== 'coop' || !g.coop || bot.remote) return '';
  if (bot.team === COOP.redTeam) return bot.coopAim ? 'enemy' : '';
  return bot.coopHelp ? 'help' : bot.coopLead ? 'buddy' : '';
};
const gap = (bot, p) => Math.hypot(bot.body.x - p.x, bot.body.z - p.z);
const run = (D) => Math.min(PLAYER.sprint, D.speed);

let go0 = null;
// a leg towards p; a failed route becomes one wander step, so a corner costs seconds
function leg(brain, p, arrive) {
  const bot = brain.bot, nav = bot.game.nav, now = bot.game.time, moved = bot.coopTo && Math.hypot(bot.coopTo.x - p.x, bot.coopTo.z - p.z) > COOP.moved;
  if (brain.dest && !brain.arrived() && now < (bot.coopGoT || 0) && !moved) return true;
  bot.coopGoT = now + COOP.goEvery; bot.coopTo = { x: p.x, z: p.z };
  const dest = ctfHop(nav, bot, p.x, p.y, p.z, arrive);
  if (dest && go0.call(brain, dest)) return true;
  const w = nav.randomNear(bot.body.x, bot.body.y, bot.body.z, 4, 14, 8);
  return !!(w && go0.call(brain, w));
}

const stand = (brain) => { brain.dest = null; brain.bot.path = null; brain.bot.pathWant = null; brain.speed = 0; };

function toHelp(brain) {
  const bot = brain.bot, p = bot.coopHelp;
  brain.crouch = false; brain.waiting = false; brain.fresh = false;
  if (gap(bot, p) < COOP.reviveDist * 0.55 && Math.abs(bot.body.y - p.y) < COOP.reviveDy) { stand(brain); brain.crouch = true; brain.look = brain.goal === 'patrol' ? 'scan' : brain.look; return; }
  brain.speed = PLAYER.sprint * 0.92;
  leg(brain, p, 0.6);
}

function follow(brain) {
  const bot = brain.bot, p = bot.coopLead, B = COOP.buddy, d = gap(bot, p);
  const near = p.r ? 0.5 : B.near, far = p.r || B.far; // p.r: a ring to stand in, not a person to stay near
  brain.look = 'path'; brain.crouch = false; brain.fresh = false;
  if (d > far) {
    brain.waiting = false;
    brain.speed = d > B.leash ? PLAYER.sprint * 0.85 : run(brain.D);
    if (d > far * 2) { leg(brain, p, near); return; }
    if (brain.dest && !brain.arrived() && gap2(brain.dest, p) < far) return;
    const n = bot.game.nav.randomNear(p.x, p.y, p.z, near, Math.max(near + 0.5, far - 1), 6);
    if (!n || !go0.call(brain, n)) leg(brain, p, near);
    return;
  }
  if (!brain.arrived()) return;
  if (!brain.waiting || brain.pauseT <= 0) brain._wait(2);
}
const gap2 = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

let installed = false;
export function installCoopBots() {
  if (installed) return false;
  installed = true;
  go0 = Brain.prototype._go;
  const patrol = Brain.prototype._patrol, engage = Brain.prototype._engage, think = Brain.prototype.think;
  Brain.prototype._patrol = function () {
    const m = mode(this);
    if (!m) return patrol.call(this);
    if (m === 'help') { this.look = 'path'; return toHelp(this); }
    if (m === 'buddy') return follow(this);
    const bot = this.bot, p = bot.coopAim;
    if (bot.coopKind === 'marksman' && gap(bot, p) < COOP.marksStop && this.ctx.sinceSeen < 8) return patrol.call(this);
    this.look = 'path'; this.crouch = false; this.waiting = false; this.fresh = false;
    this.speed = run(this.D);
    leg(this, p, 2);
  };
  Brain.prototype._engage = function () {
    engage.call(this);
    const m = mode(this), bot = this.bot;
    if (m === 'help') { this.hold = false; toHelp(this); return; }
    // its human stands in the beacon: it goes there even with an enemy in sight, shooting on the way
    if (m === 'buddy' && bot.coopLead.r && gap(bot, bot.coopLead) > bot.coopLead.r) { this.hold = false; this.crouch = false; this.speed = run(this.D); if (leg(this, bot.coopLead, 0.5)) this.engageT = 1; return; }
    if (m !== 'enemy' || bot.coopKind !== 'rusher' || !bot.senses.visible || gap(bot, bot.coopAim) <= COOP.pushNear) return;
    this.hold = false; this.crouch = false; this.speed = run(this.D);
    if (leg(this, bot.coopAim, 2)) this.engageT = 1;
  };
  Brain.prototype.think = function () {
    think.call(this);
    const m = mode(this);
    if (!m || this.goal === 'patrol' || !offTask(this, m)) return;
    this._enter('patrol');
    this._patrol();
  };
  return true;
}

const SEARCHING = new Set(['investigate', 'hunt']);
function offTask(brain, m) {
  const bot = brain.bot, S = bot.senses;
  if (m === 'help') return brain.goal !== 'engage';
  if (m === 'buddy' && bot.coopLead.r) return brain.goal !== 'engage' && gap(bot, bot.coopLead) > bot.coopLead.r; // into the ring first
  if (m === 'buddy') return SEARCHING.has(brain.goal) && gap(bot, bot.coopLead) > COOP.buddy.leash;
  if (S.visible) return false;
  if (bot.coopKind === 'rusher') return brain.goal !== 'engage' || brain.goalT > 3;
  return (brain.goal === 'cover' || brain.goal === 'peek' || brain.goal === 'retreat' || brain.goal === 'hunt') && brain.goalT > 4;
}
