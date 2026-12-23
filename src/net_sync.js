// Online play glue, hooked into main.js / bot.js: each remote combatant's puppet drawn from its own snapshot
// buffer (bot.snaps, net_interp.js), the latency readout on the HUD, the checks on incoming hits and the
// fast-forward of other players' projectiles, grenades and charges.
// Timebase: every message is stamped with the relay's clock (net.js serverNow, from the relay's pong), so
// ages are serverNow - ts on every client and no player-to-player pings are needed.
//   'st' / 'S' ts  a puppet is drawn at a render time in server time, which also goes out with each hit
//             ('hit' vt) so the victim can refuse a hit on a pose of theirs older than NET.hitWindow.
//   'st' pg   once a second: the sender's own round trip to the relay (ms), kept on its combatant (c.ping).
import { NET } from './config.js';
import { NET_LIMITS } from './config_net.js';
import { maxDamage } from './net_validate.js';
import { FrameClock } from './net_interp.js';
import { rulesOf } from './rules.js';
import { droneCapMul } from './drone_rules.js';
import { shotCost, takeBudget } from './net_rate.js';

const PRIVATE_HOST = /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|\[?::1\]?$|\[?f[cd][0-9a-f]{2}:|.*\.local$)/i;
const now = () => performance.now();
// what the HUD shows while hits are being dropped as stale (or the round trip is too long for them to land)
const SLOW_HITS_TEXT = 'Connection too slow: hits are not registering';
// message kinds whose stale-timestamp drop means a hit did not land (a 'pass' is a near-miss report)
const HIT_KINDS = new Set(['hit', 'pass']);

export class NetSync {
  constructor(game) {
    this.game = game;
    this.pingT = NET.pingEvery;
    this._pgDue = false;
    this.rejected = 0;
    // stale-timestamp drops recorded by playable (net_validate_play.js) and the victim's stale-pose refusal
    // below, per drop reason and per message kind
    this.stale = { drops: 0, futureTs: 0, staleTs: 0, futureVt: 0, staleVt: 0, byKind: {}, recent: [] };
    this._slowHits = false;
    this.lan = typeof location !== 'undefined' && PRIVATE_HOST.test(location.hostname);
    this.frames = new FrameClock(); // the page's frames (ticked by main.js every frame), shared by every puppet buffer
  }

  get net() { return this.game.net; }
  // the duel opponent's round trip to the relay (their 'pg'), ms
  get peerPing() { const c = this._duelFoe(); return c && Number.isFinite(c.ping) ? c.ping : null; }
  // duel: player-to-player round trip as before (mine to the relay plus theirs); team play: mine
  get rtt() { return this.net.ping + (this.game.mode === 'duel' ? this.peerPing || 0 : 0); }
  // the duel opponent's snapshot buffer (tools/net-track.mjs reads its delay)
  get buf() { const c = this._duelFoe(); return c && c.ent && c.ent.snaps; }
  _duelFoe() { const R = this.game.roster; return R ? R.foeOf(R.localId) : null; }

  // round start: every puppet starts again from the first snapshot of the new round; the link estimates
  // (clock offset, lateness: net_interp.js) are kept, so a round starts at the delay the last one ended with
  reset() { for (const c of this.game.roster.list) if (c.ent && c.ent.snaps) this.resetPuppet(c.ent, true); }
  // keepLink: the same sender (a new round or life); else a new one (a pooled soldier given to someone else)
  resetPuppet(bot, keepLink = false) { bot.snaps.reset(!keepLink); bot.hasView = false; }

  // A hidden browser may still simulate. Remember the last pose the returning player actually saw.
  visibility(hidden) {
    for (const c of this.game.roster.list) if (c.ent?.remote) c.ent.snaps.visibility(hidden, this.game.drawn);
  }

  // a state of combatant c (its 'st', or its entry of the host's 'S'), into its puppet's buffer
  onState(c, d) {
    if (Number.isFinite(d.pg) && d.pg >= 0 && d.pg < NET_LIMITS.ping) c.ping = d.pg;
    if (c.ent && c.ent.snaps) c.ent.snaps.push(d, now());
  }

  // per frame, before the puppet moves: its interpolated state (null until its first snapshot)
  frame(bot) {
    const v = bot.snaps.sample(now(), bot.view, this.game.drawn);
    bot.hasView = !!v;
    return v;
  }

  // the moment of the puppet's owner's life it shows now, in server time (sent with each hit on it)
  renderTs(bot) { return bot && bot.hasView ? Math.round(bot.view.rt) : undefined; }

  // ms since a message stamped ts (server time) was sent; half my relay round trip before the clock is known
  age(ts) {
    const net = this.net;
    return net.clock.offset === null || !Number.isFinite(ts) ? net.ping / 2 : net.serverNow() - ts;
  }

  // seconds to fly a remote spawn forward so it is where the shooter's real one is now
  ffSeconds(d) { return Math.min(NET.ffMax, Math.max(0, this.age(d.ts))) / 1000; }

  // May this 'hit' on combatant c (owned here: the local player or one of the host's bots) land?
  // live and the victim alive; the victim's life (and the duel's round); not on a
  // pose too long ago; a hostile shooter (friendly fire off); no more than the weapon can do and never a
  // negative amount (cleanMsg drops those on the wire; this is the victim's own check); not protected.
  acceptHit(d, c) {
    const g = this.game, e = c && c.ent;
    if (g.state !== 'live' || !e || !e.alive) return false;
    if (g.mode === 'duel' && d.r !== undefined && d.r !== g.round) return false;
    if (g.mode !== 'duel' && d.l !== e.life) return this._refuse();
    // a pose this old means the hit spent a full round trip in flight: it is a slow-link drop, so it also
    // feeds the "hits are not registering" warning (not just the refusal counter)
    if (Number.isFinite(d.vt) && this.age(d.vt) > NET.hitWindow) { this.noteStale('hit', 'staleVt'); return this._refuse(); }
    if (!g.roster.hostile(d.s, d.v)) return this._refuse();
    if (!(Number.isFinite(d.dmg) && d.dmg >= 0 && d.dmg <= maxDamage(d.w, d.lethal, rulesOf(g)) * droneCapMul(g, d.w))) return this._refuse();
    if (e.protectedUntil > g.time) return this._refuse();
    // no faster than the shooter could fire: a budget of shooting time per shooter and victim
    const budgets = this._hitBudgets || (this._hitBudgets = new Map());
    const cost = shotCost(d.w, d.dmg / droneCapMul(g, d.w), d.lethal, rulesOf(g));
    if (cost > 0 && !takeBudget(budgets, d.s * 1000 + d.v, this._now(), cost, NET_LIMITS.hitRate, NET_LIMITS.hitBurst)) return this._refuse();
    return true;
  }
  _now() { return now(); } // ms (tests replace it)
  _refuse() { this.rejected++; return false; }

  // a message dropped by playable because its ts / vt was outside the acceptance window of the relay clock
  // (src/net_validate_play.js), or a hit refused on a stale victim pose (acceptHit).
  // reason: 'futureTs' | 'staleTs' | 'futureVt' | 'staleVt'.
  noteStale(kind, reason) {
    const s = this.stale;
    s.drops++;
    s[reason]++;
    s.byKind[kind] = (s.byKind[kind] || 0) + 1;
    const cut = now() - NET.dropWarnWindow;
    s.recent = s.recent.filter((e) => e.t >= cut);
    s.recent.push({ t: now(), kind });
  }

  // how many hit/pass messages were dropped as stale within the warning window (the HUD trigger)
  _staleHits() {
    const cut = now() - NET.dropWarnWindow;
    this.stale.recent = this.stale.recent.filter((e) => e.t >= cut);
    return this.stale.recent.filter((e) => HIT_KINDS.has(e.kind)).length;
  }

  // show / clear the HUD warning based on the dropped-hit count and the smoothed round trip
  _warnSlowHits(ms) {
    const warn = this._staleHits() >= NET.dropWarnCount || ms > NET.hitWindow;
    if (warn === this._slowHits) return;
    this._slowHits = warn;
    this.game.hud.setNetWarn?.(warn ? SLOW_HITS_TEXT : '');
  }

  // no peer / no clock: there is no match to drop hits in, so the warning (if any) is always cleared
  _clearSlowHits() {
    if (!this._slowHits) return;
    this._slowHits = false;
    this.game.hud.setNetWarn?.('');
  }

  // the 'pg' field for the next outgoing state: my relay round trip once a second, otherwise undefined
  pingField() {
    if (!this._pgDue || !this.net.clock.n) return undefined;
    this._pgDue = false;
    return Math.round(this.net.ping);
  }

  // per frame in a match: ping the relay every NET.pingEvery ms and refresh the readout
  tick(dt) {
    this.pingT += dt * 1000;
    if (this.pingT < NET.pingEvery) return;
    this.pingT = 0;
    const net = this.net;
    net.measure();
    this._pgDue = true;
    const label = this.lan ? 'LAN' : 'NET';
    if (!net.peer || !net.clock.n) { this.game.hud.setNet(label, ''); this._clearSlowHits(); return; }
    const ms = Math.round(this.rtt);
    this.game.hud.setNet(label + '  ' + ms + ' MS', ms > NET.pingBad ? 'bad' : ms > NET.pingWarn ? 'warn' : '');
    this._warnSlowHits(ms);
  }
}
