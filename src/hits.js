// Combat events on the roster (src/combatants.js), mixed into Game (main.js):
//   game.hit(victimId, dmg, zone, point, weaponId, shooterId, opts)  the one way damage lands
//     victim owned here: the local player (Player.damage, or a flame burn) or a bot (Bot.damage, which for a
//     remote human's puppet sends 'hit' to its owner); the shooter's feedback (number, marker, kill) shows
//     when the shooter is the local player. opts: { lethal, flame, chill, from: {x, z}, silent, soft }
//   game.bot      the first enemy combatant's entity (the duel opponent; tools / steps / menu pose use it)
//   game.myId     the local player's combatant id (net.me online, 1 offline)
//   game.noise()  sound events for AI hearing, with the source's id
//   game.isHost   offline, or this client hosts the room (it owns the bots)
// Spawn protection: the victim's owner refuses every hit while ent.protectedUntil > game.time.
import { sameBlast, hitWeight } from './hit_feel.js';
import { WEAPONS, clamp } from './config.js';
import { LOCAL_ID, BOT_ID0 } from './combatants.js';
import { burnPlayer } from './flame.js';
import { stopFoeGun } from './bot_special.js';
import { botShot, v2 } from './net_bot.js';

import { expectReceipt, visibleContact, clearPendingHits } from './hit_receipt.js';
import { blastResponse } from './combat_response.js';
import { t } from './menu_text.js';

const TICK_FEEDBACK = 0.3; // s between summed damage numbers of a flame
const NO_OPTS = {};

export class CombatPart {
  get bot() {
    const R = this.roster, c = R && R.foeOf(R.localId);
    return c && c.ent ? c.ent : this._bot;
  }
  set bot(b) { this._bot = b; }
  get myId() { return this.roster.localId; }
  get isHost() { return !this.mp || this.net.host; }

  panTo(x, z) {
    const p = this.player.body;
    const dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz) || 1;
    return clamp((Math.cos(this.player.yaw) * dx - Math.sin(this.player.yaw) * dz) / d, -1, 1) * 0.8;
  }
  distTo(x, z) { return Math.hypot(x - this.player.body.x, z - this.player.body.z); }

  // (re)build the duel roster: the local player, and the opponent (the AI offline, the other human's
  // puppet online, with their relay member id). Called when a match starts and on the menu; it also ends a
  // team match's roster (every pooled soldier goes back to the pool, src/roster_ents.js).
  _syncRoster() {
    const R = this.roster, bot = this._bot, online = !!this.mp && this.net.me > 0;
    const me = online ? this.net.me : LOCAL_ID;
    const foeId = online ? (this.net.other || me + 1) : BOT_ID0;
    this.mode = 'duel';
    this._releaseAll();
    this._claim(bot);
    R.reset(me);
    R.add({ id: me, team: -1, kind: 'local', owner: me, name: 'YOU', ent: this.player }); // shown in the page's language (src/name_text.js)
    if (!bot) return;
    if (bot.id !== foeId) { stopFoeGun(bot); bot.id = foeId; } // per-id sound loops: silence the old ones
    bot.remote = online;
    this._updateRates();
    R.add({ id: foeId, team: bot.team, kind: online ? 'remote' : 'bot', owner: online ? foeId : me, name: online ? t('hud.playerOnly') : t('hudSoldier'), ent: bot });
  }

  // a combatant id from an id or a legacy owner name ('player' / 'bot' / 'remote' / true), for old callers
  cid(x) {
    if (typeof x === 'number') return x;
    if (x === 'player') return this.myId;
    const b = this.bot;
    return b ? b.id : 0;
  }
  // the entity of a combatant (a remote shooter's puppet), or the duel opponent
  puppet(id) { const c = this.roster.get(id); return c && c.ent ? c.ent : this.bot; }

  hit(victimId, dmg, zone, point, weaponId, shooterId, o = NO_OPTS) {
    const c = this.roster.get(victimId);
    if (!c || !c.ent) return;
    if (this.specials && (zone === 'drone' || o.drone)) {
      // the pilot checks the hit against the weapon that fired it (specials_play.js hurtDrone)
      this.specials.hurtDrone(victimId, dmg * this.specials.dealtMul(shooterId), weaponId, shooterId);
      if (shooterId === this.myId) this.specials.droneHit?.(point, dmg); // the shooter's marker (sorties)
      return;
    }
    if (zone === 'turret') { this.streaks?.hurtTurret(victimId, dmg, weaponId, shooterId); return; } // a sentry (src/streaks_play.js)
    if (c.ent.protectedUntil > this.time && this.roster.isMine(victimId)) return; // spawn protection
    const amount = this.specials && !o.confirmed ? dmg * this.specials.dealtMul(shooterId) : dmg;
    const hp0 = c.ent.hp, alive0 = c.ent.alive;
    const leg = o.leg ?? (zone === 'limb' && !!point && point.y < c.ent.body.y + c.ent.body.h * 0.5);
    if (o.pressure && this.state === 'live' && alive0 && this.roster.isMine(victimId)) {
      blastResponse(c.ent, o.from, o.pressure, victimId === shooterId || c.ent._blastKnockedAt === this.time);
      if (c.kind === 'local') this.audio.concussion?.(o.pressure);
    }
    if (c.kind === 'local') this._hurtLocal(c, amount, zone, weaponId, shooterId, o, leg);
    else this._hurtBot(c, amount, zone, point, weaponId, shooterId, o, leg);
    if (this.tdm) this._statHit(c, shooterId, zone, hp0, alive0); // team end-screen stats (mode_tdm_stats.js)
    this._meOnHit?.(c, shooterId, zone, hp0, alive0);
  }

  // the local player; lastHurtInfo: what hurt it last (its death report: by = the shooter's id)
  _hurtLocal(c, dmg, zone, weaponId, shooterId, o, leg) {
    const p = c.ent, sc = this.roster.get(shooterId);
    const from = o.from || (sc && sc.ent ? sc.ent.body : p.body);
    if (this.state === 'live' && p.alive) this.lastHurtInfo = { weapon: weaponId, head: zone === 'head' || !!o.lethal, lethal: !!o.lethal, by: shooterId || 0 };
    if (o.chill && this.state === 'live') this.gadgets.chillHit(c.id);
    if (o.flame) burnPlayer(this, dmg, from.x, from.z);
    else p.damage(dmg, from.x, from.z, o.silent, o.soft, zone, leg);
  }

  // a bot: the AI here, or a remote human's puppet (Bot.damage then tells its owner)
  _hurtBot(c, amount, zone, point, weaponId, shooterId, o, leg) {
    const bot = c.ent, lethal = o.lethal;
    if (o.chill) this.gadgets.chillHit(c.id);
    if (this.state !== 'live' || !bot.alive) return;
    bot.hitFrom = o.from || null; // a blast's centre: the body is thrown away from it (soldier_hitinfo.js)
    const visible = shooterId === this.myId && !o.covered && visibleContact(this, point);
    const q = bot.remote && visible ? expectReceipt(this, c, point, amount, zone, weaponId) : undefined;
    const before = bot.hp;
    bot.damage(amount, zone, point, weaponId, lethal, shooterId, leg, o.pressure, o.from, q);
    if (shooterId !== this.myId || bot.remote) return;
    if (visible && bot.hp < before) this._hitFeedback(point, before - bot.hp, zone, weaponId, !bot.alive, c.id);
    if (!bot.alive) this.onFoeKilled(c, { weapon: weaponId, head: zone === 'head' || !!lethal, lethal });
  }

  // a new round / match: every faint pending marker goes with the queue behind it (src/hit_receipt.js)
  clearPendingHits() { clearPendingHits(this); }

  _hitFeedback(point, amount, zone, weaponId, kill, target) {
    if (this._sumTick(weaponId, amount) && !kill) return;
    const head = zone === 'head', pellets = WEAPONS[weaponId]?.pellets || 1;
    const blast = sameBlast(this._blast, this.time, weaponId, target, pellets);
    if (blast) { this._joinBlast(blast, amount, head, kill); return; }
    const sum = Math.min(this._tickSum, 100), weight = hitWeight(sum, pellets);
    const num = this.hud.num(point, sum, head);
    this._blast = pellets > 1 ? { time: this.time, weaponId, target, num, sum, head, kill, weight } : null;
    this._tickSum = 0;
    if (kill) {
      this.hud.hitmarker('kill');
      this.audio.kill(head);
    } else {
      this.hud.hitmarker(head ? 'head' : 'hit', weight);
      this.audio.hit(head, weight);
    }
  }

  // another pellet of a blast already shown: the number counts up; only a head or a kill changes the marker
  _joinBlast(blast, amount, head, kill) {
    this._tickSum = 0;
    const next = { ...blast, sum: Math.min(blast.sum + amount, 100), head: blast.head || head, kill: blast.kill || kill };
    this._blast = next;
    this.hud.numAdd?.(next.num, next.sum, next.head);
    if (next.kill && !blast.kill) { this.hud.hitmarker('kill'); this.audio.kill(next.head); }
    else if (next.head && !blast.head && !next.kill) this.hud.hitmarker('head', blast.weight);
  }

  // the local player's hit on the duel opponent (kept for older callers and tools)
  damageBot(amount, zone, point, weaponId, lethal) {
    this.hit(this.bot.id, amount, zone, point, weaponId, this.myId, { lethal });
  }

  // a flame does many small ticks: the number, marker and sound come summed a few times a second
  _sumTick(weaponId, amount) {
    this._tickSum = (this._tickSum || 0) + amount;
    const w = WEAPONS[weaponId];
    if (!w || !(w.flame || w.arc) || this.time - (this._tickT || -9) > TICK_FEEDBACK) { this._tickT = this.time; return false; }
    return true;
  }

  onPlayerHurt(amount, fromX, fromZ) {
    this.taken += amount;
    this.hud.flashHurt(amount);
    const p = this.player.body;
    const dx = fromX - p.x, dz = fromZ - p.z;
    const f = -Math.sin(this.player.yaw) * dx - Math.cos(this.player.yaw) * dz;
    const r = Math.cos(this.player.yaw) * dx - Math.sin(this.player.yaw) * dz;
    this.hud.damageDir(Math.atan2(r, f) * 180 / Math.PI);
  }

  // sound event for AI hearing; loudness ~ audible radius in metres (see NOISE in config.js); srcId: the
  // combatant that made it (a thrown grenade: its owner). Every AI bot hears it (Bot.hear skips puppets).
  noise(x, y, z, loudness, srcId) {
    const R = this.roster;
    if (!R) return;
    for (const c of R.list) if (c.ent && c.ent.hear) c.ent.hear(x, y, z, loudness, srcId);
  }

  // ------------------------------------------------------------------ grenades, projectiles, blasts
  // (src/grenades.js, src/projectiles.js, src/blast.js). owner: combatant id; def: launcher WEAPONS entry,
  // null for a frag; target: combatant id a homing rocket chases.
  // An AI bot owned here: its grenades and projectiles go out to the other clients (src/net_bot.js).
  spawnGrenade(pos, vel, owner, def = null, id = 0) {
    const o = this.cid(owner), n = this.nades.spawn(pos, vel, o, def, id);
    if (!id) botShot(this, o, { t: 'nade', p: v2(pos), v: v2(vel), k: def ? def.id : undefined, id: n.id, s: o });
    return n;
  }
  spawnProjectile(kind, pos, vel, def, owner = this.myId, target = null, id = 0) {
    const o = owner === true ? this.cid('remote') : this.cid(owner), tg = target === null ? null : this.cid(target);
    const p = this.proj.spawn(kind, pos, vel, def, o, tg, id);
    if (!id) botShot(this, o, { t: 'proj', k: kind, w: def.id, p: v2(pos), v: v2(vel), tg: tg === null ? undefined : tg, id: p.id, s: o });
    return p;
  }
  _clearGrenades() { this.nades.clear(); }
  _clearProjectiles() { this.proj.clear(); if (this.gadgets) this.gadgets.reset(); }
}
