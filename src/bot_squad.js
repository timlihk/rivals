// Updates every combatant entity other than the local player once per frame: AI bots, puppets of remote
// humans and of the host's bots, and the bodies of the dead (main.js calls game.squad.update(dt)). It is also
// the AI's CPU budget:
//   grantThink()        at most AI_TEAM.thinksPerFrame brain think() calls per frame over all bots (a bot
//                       refused one keeps its goal and asks again next frame; the update order rotates)
//   grantPath(large)    at most AI_TEAM.pathsPerFrame large-map A* searches per frame (the others queue)
//   mates(team)         that team's living members as mate records, built once per frame (bot_team.js)
//   lod                 camera view for the soldiers' animation level of detail (bot_lod.js)
//   stats               { aiMs, animMs, thinks, paths } rolling averages per frame (aiMs: everything the
//                       squad's update costs except the soldier model updates, animMs), plus
//                       { aiMax, animMax, thinksMax, frames } since resetStats()
//   sums                totals since resetStats()
import { AI_TEAM as T } from './config_bot_team.js';
import { ViewLod } from './bot_lod.js';
import { fillMates } from './bot_team.js';
import { assignRoles } from './bot_roles.js';
import { teamHeld } from './team_countdown.js';

const NO_MATES = Object.freeze(Object.assign([], { n: 0 }));
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

export class Squad {
  constructor(game) {
    this.game = game;
    this.lod = new ViewLod();
    this.frame = 0; this._off = 0; this._roleT = 0;
    this._thinks = 0; this._paths = 0; this._anim = 0;
    this._mates = [[], []]; this._matesF = [-1, -1];
    this.stats = { aiMs: 0, animMs: 0, thinks: 0, paths: 0, aiMax: 0, animMax: 0, thinksMax: 0, frames: 0 };
    this.sums = { ai: 0, anim: 0, thinks: 0, paths: 0, frames: 0 };
  }

  update(dt) {
    const t0 = now(), g = this.game;
    this.frame++; this._thinks = 0; this._paths = 0; this._anim = 0;
    this.lod.update(g.camera);
    if ((this._roleT -= dt) <= 0) { this._roleT = 1; assignRoles(g); }
    const list = g.roster.list, n = list.length; // remove() makes a new array, so a change mid-loop is safe
    this._off = n ? (this._off + 1) % n : 0;
    for (let i = 0; i < n; i++) {
      const c = list[(i + this._off) % n];
      // practice or the start countdown: bots wait at the spawn, standing idle as the duel's bot does in its countdown
      if (teamHeld(g) && c.kind === 'bot' && !c.ent?.remote) { if (c.ent?.alive) c.ent.model?.update?.(dt, 0, 0, c.ent.yaw, 0, true); continue; }
      if (c.kind !== 'local' && c.ent && c.ent.update) c.ent.update(dt);
    }
    this._record(now() - t0);
  }

  passingRound(round, x, y, z, dx, dy, dz, length, victim) {
    const R = this.game.roster;
    for (let i = 0; i < R.list.length; i++) {
      const c = R.list[i], bit = 1 << i;
      if (c.kind !== 'bot' || !c.ent?.alive || c.ent.protectedUntil > this.game.time || c.ent.remote || c.id === victim ||
          (round.botPassMask & bit) || !R.hostile(round.owner, c.id, false)) continue;
      if (c.ent.senses.nearMiss(x, y, z, dx, dy, dz, length, round.owner)) round.botPassMask |= bit;
    }
  }

  grantThink() {
    if (this._thinks >= (this.game.qualityLevel === 'low' ? 1 : T.thinksPerFrame)) return false;
    this._thinks++;
    return true;
  }

  grantPath(large) {
    if (large && this._paths >= T.pathsPerFrame) return false;
    this._paths++;
    return true;
  }

  // ms spent in a soldier's model update (bot.js)
  addAnim(ms) { this._anim += ms; }

  mates(team) {
    const out = this._mates[team];
    if (!out) return NO_MATES;
    if (this._matesF[team] !== this.frame) { fillMates(this.game.roster, team, out); this._matesF[team] = this.frame; }
    return out;
  }

  _record(total) {
    const S = this.stats, k = T.statsK, ai = Math.max(0, total - this._anim), anim = this._anim;
    S.aiMs += (ai - S.aiMs) * k; S.animMs += (anim - S.animMs) * k;
    S.thinks += (this._thinks - S.thinks) * k; S.paths += (this._paths - S.paths) * k;
    S.aiMax = Math.max(S.aiMax, ai); S.animMax = Math.max(S.animMax, anim); S.thinksMax = Math.max(S.thinksMax, this._thinks);
    S.frames++;
    const U = this.sums;
    U.ai += ai; U.anim += anim; U.thinks += this._thinks; U.paths += this._paths; U.frames++;
  }

  resetStats() {
    Object.assign(this.stats, { aiMax: 0, animMax: 0, thinksMax: 0, frames: 0 });
    Object.assign(this.sums, { ai: 0, anim: 0, thinks: 0, paths: 0, frames: 0 });
  }
}
