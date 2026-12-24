// The soldiers behind the roster (src/combatants.js), mixed into Game (main.js):
//   game.pool                       { all, free } Bots made so far; a soldier model is expensive, so they are
//                                   made lazily and reused (the duel opponent game._bot is one of them)
//   game.ensurePool(n, onProgress)  async: make soldiers up to n, one per frame (a loading veil can show)
//   game.addCombatant({ id, team, kind: 'remote'|'bot', owner, name, diff }) -> combatant
//                                   a pooled Bot with that id, team look and difficulty; a puppet (remote =
//                                   true) unless this client owns it (an AI bot of the host / offline)
//   game.removeCombatant(id)        hides its model, silences its loops, drops its charges / bolt / chill
// The roster's size sets the network rates (config_net.js netRates).
import { Bot } from './bot.js';
import { DIFFICULTY } from './config.js';
import { TEAM } from './config_team.js';
import { netRates } from './config_net.js';
import { stopFoeGun } from './bot_special.js';

const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));
const KINDS = new Set(['remote', 'bot']);

export class RosterEntsPart {
  get pool() {
    if (!this._pool) this._pool = { all: this._bot ? [this._bot] : [], free: [] };
    return this._pool;
  }

  async ensurePool(n, onProgress) {
    const P = this.pool, want = Math.min(Math.max(0, n | 0), TEAM.maxPlayers), todo = Math.max(1, want - P.all.length);
    let made = 0;
    while (P.all.length < want) {
      P.free.push(this._newPoolBot());
      made++;
      if (onProgress) onProgress(made / todo);
      await nextFrame();
    }
    return P.all.length;
  }

  addCombatant(o) {
    const id = o && o.id, team = o && Number.isInteger(o.team) && o.team >= -1 && o.team <= 1 ? o.team : -1;
    if (!Number.isInteger(id) || id <= 0 || !KINDS.has(o.kind) || !Number.isInteger(o.owner)) return null;
    if (this.roster.get(id)) this.removeCombatant(id);
    const bot = this._take(), R = this.roster;
    bot.id = id;
    if (bot.model.setFace) bot.model.setFace(id);
    bot.setTeam(team);
    bot.name = typeof o.name === 'string' ? o.name : '';
    bot.remote = o.owner !== R.me;
    bot.diff = DIFFICULTY[o.diff] || DIFFICULTY[TEAM.defaultDiff] || DIFFICULTY.normal;
    bot.life = 0; bot.alive = true; bot.hp = 100; bot.protectedUntil = 0;
    this.netSync.resetPuppet(bot);
    bot.model.root.visible = true;
    const c = R.add({ id, team, kind: o.kind, owner: o.owner, name: bot.name, ent: bot, diff: o.diff });
    this._updateRates();
    return c;
  }

  removeCombatant(id) {
    const c = this.roster.get(id);
    if (!c) return;
    if (this.gadgets) this.gadgets.forget(id);
    if (this.specials) this.specials.forget(id);
    if (c.ent && c.ent !== this.player) this._release(c.ent);
    this.roster.remove(id);
    this._updateRates();
  }

  // every pooled soldier back to the pool (a match ends)
  _releaseAll() { for (const b of this.pool.all) if (!this.pool.free.includes(b)) this._release(b); }

  // take this soldier out of the pool and show it (the duel opponent)
  _claim(bot) {
    if (!bot) return;
    const P = this.pool;
    if (!P.all.includes(bot)) P.all.push(bot);
    P.free = P.free.filter((b) => b !== bot);
    bot.setTeam(-1);
    bot.model.root.visible = true;
  }

  _release(bot) {
    stopFoeGun(bot);
    if (bot.slideSnd) { bot.slideSnd.stop(); bot.slideSnd = null; }
    if (this.gadgets) this.gadgets.forget(bot.id);
    bot.model.root.visible = false;
    bot.remote = false;
    this.netSync.resetPuppet(bot);
    if (!this.pool.free.includes(bot)) this.pool.free.push(bot);
  }

  _take() { return this.pool.free.pop() || this._newPoolBot(); }

  _newPoolBot() {
    const b = new Bot(this);
    b.model.root.visible = false;
    this.pool.all.push(b);
    return b;
  }

  // rates for the roster's size: the duel keeps NET's; team rooms one frame per state tick
  _updateRates() {
    const team = this.mode !== 'duel', r = netRates(this.roster.list.length, team);
    this.netRate = r;
    this.net.rate = r;
    this.net.tickMode = team;
  }
}
