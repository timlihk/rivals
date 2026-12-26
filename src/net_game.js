// In-match network messages: dispatch (_onNet), states of remote combatants, fire / hits / deaths, the duel
// host's round verdicts, and the outgoing state tick. Mixed into Game (main.js).
// Every message is cleaned at the boundary (net_validate.js cleanMsg) and dropped unless its sender (f, stamped
// by the relay) may speak for it (senderOk): a state is the sender's own, s must be owned by f, host-only
// types come from the host. Ids:
//   'st' (from f, its own player) l: life   'S' (host) a: [{ i, ...st }] its AI bots   'hit' v, s, l
//   'fire' / 'proj' / 'nade' / 'stk' s: shooter (copies keyed by s and id)   'kill' / 'dead' v, s, l
//   'ps' (a team client, to the host) its end-screen stats (mode_tdm_stats.js)
// Duel ('duel' mode): as before, plus the round check. Team play ('tdm'): see mode_tdm.js.
import { readChange } from './weather_change_plan.js';
import * as THREE from 'three';
import { receiveReceipt, reportLoss } from './hit_receipt.js';
import { receivePass } from './round_pass.js';
import { BUILD } from './lobby.js';
import { receiveOpts } from './menu_net.js';
import { earlyDx } from './destruct.js';
import { onNetSpecial } from './net_special.js';
import { cleanMsg, senderOk, LOBBY_TYPES } from './net_validate.js';
import { playable } from './net_validate_play.js';
import { fillState, fillBotStates } from './net_states.js';
import { NET, NOISE, WEAPONS } from './config.js';
import { tracerRound, ShotCounter } from './gun_rules.js';
import { cleanRuleId } from './rules.js';
import { cleanWins } from './match_length.js';
import { teamHeld } from './team_countdown.js';
import { gapOk, takeBudget } from './net_rate.js';
import { droneBarred } from './ctf_carrier.js';
import { cleanDroneId } from './drone_rules.js';
import { NET_LIMITS } from './config_net.js';
import { t } from './menu_text.js';
import { onRestartMsg } from './duel_restart.js';
import { duelGrant } from './killcam_plan.js';

const _dir = new THREE.Vector3(), _aim = new THREE.Vector3(), _from = new THREE.Vector3(), _to = new THREE.Vector3(), _muz = new THREE.Vector3();
const BEAM_A = new THREE.Color(1.3, 2.2, 6.0), BEAM_B = new THREE.Color(0.25, 0.45, 1.6);
const _fire = { origin: null, dir: _dir, def: null, owner: 0, muzzle: null, tracer: true };
const _shotOpts = { id: 0, weapon: '', muzzle: null, dir: _aim, vx: 0, vz: 0 };
const _plain = () => ({});
const _botFrame = () => ({ t: 'S', a: [] });
const shotN = new ShotCounter(); // remote shooters' running shot counts (tracer rounds)

export class NetGamePart {
  _onNet(raw, f) {
    if (!raw || !this.net.peer) return;
    const d = cleanMsg(raw);
    if (!d) { if (raw && raw.t === 'dom') this._holdBad(); return; } // a malformed Hold snapshot, counted
    if (!senderOk(d, f, this.roster, this.net.hostId, this.mode, this.net.roster) || !playable(d, this)) return;
    if ((LOBBY_TYPES.has(d.t) || ((d.t === 'start' || d.t === 'end') && (d.mode === 'tdm' || d.mode === 'hold' || d.mode === 'ctf' || d.mode === 'coop'))) && this._onLobbyMsg(d, f)) return;
    if (d.t === 'ver' && this._teamVer(d, f)) return; // a team room: a build hello, or a duel host (lobby_net.js)
    switch (d.t) {
      case 'touchPreset': this.touchControls.room.receive(d, f); break;
      case 'start': this._onStart(d); break;
      case 'ready': this._onReady(d, f); break;
      case 'round':
        if (!this.mp || this.mp.role !== 'guest' || this.mode !== 'duel') break;
        if (this._duelPrepping) { this._pendingRound = d; break; }
        if (this.state === 'countdown') { this.nextRound(d); this._resolveDuelWait?.(); }
        else if (this.state === 'roundEnd' || this.state === 'live') this._pendingRound = d;
        break;
      case 'end': if (this.mode === 'duel') this._mpEnd(d); break;
      case 'st': this._mpState(d, f); break;
      case 'ps': if (this.mode !== 'duel') this._onStatReport(d, f); else this._meOnDuelPs?.(d, f); break;
      case 'me': this._meOnDuelEndMsg?.(d); break;
      case 'S': this._onBots(d, f); break;
      case 'fire': this._mpFire(d); break;
      case 'pass': receivePass(this, d); break;
      case 'hurtAck': receiveReceipt(this, d); break;
      case 'hit': this._mpHit(d); break;
      case 'ks': case 'ku': this.streaks?.onNet(d, f); break; // kill-streak state / requests (src/streaks_play.js)
      case 'kill': if (this.mode !== 'duel') this._tdmKill(d); else this._mpDead(d); break;
      case 'dom': if (this.mode === 'hold') this._domMsg(d); break; // the host's Hold snapshot
      case 'coop': if (this.mode === 'coop') this._coopMsg(d, f); break; // the host's Co-op Survival snapshot
      case 'ctf': if (this.mode === 'ctf') this._ctfMsg(d, f); break; // the host's Capture the Flag snapshot
      case 'dead': if (this.mode === 'duel') this._mpDead(d); break;
      case 'proj': case 'nade': case 'boom': case 'stk': case 'stkb': case 'pboom': onNetSpecial(this, d, this.net.stalePresentation(d.ts)); break;
      case 'ver': this._duelVer(d, f); break;
      case 'opts': receiveOpts(this, d); break;
      case 'mark': this.ping?.onNet(d); break; // a team-mate's ping (src/ping_play.js); an enemy's never passes playable()
      case 'vo': if (this.mode !== 'duel') this.callouts?.onNet(d, f); break; // a host bot's callout (src/voice_wire.js)
      case 'rest': {
        const bot = this.roster.get(d.v)?.ent;
        if (this.tdm?.id === d.m && bot?.remote && !bot.alive && bot.life === d.l)
          bot.model.state?.corpse?.receiveRest(d.pose);
        break;
      }
      case 'dx': if (this.destruct) this.destruct.onNet(d, f); else earlyDx(this, d, f); break; // broken glass / props / car parts (src/destruct.js)
      case 'again': onRestartMsg(this, d); break; // src/duel_restart.js
      case 'quit': if (this.mode === 'duel' && (this._inMatch() || this.state === 'matchEnd')) { this.toMenu(); this.hud.toast(t('lan.otherLeft')); } break;
      default: break;
    }
  }

  // 'lobby' / 'want' / 'ros' / 'sc' and the 'start' / 'end' of a team match arrive at _onLobbyMsg (lobby_net.js)
  // NOT validated by net_validate.js: it checks them (net_validate_lobby.js) and returns true.

  _onStart(d) {
    if (d.mode === 'tdm') { this._tdmStartMsg(d); return; }
    if (this._peerVer !== BUILD) { this._verCheck(true); return; }
    if (d.id <= this.mpId) return;
    this.mpId = d.id;
    this.mp = { role: this.net.role, map: d.map, wx: d.wx, ws: d.ws, ...readChange(d), rp: cleanRuleId(d.rp), wn: cleanWins(d.wn), noAssist: d.noAssist === true, drone: cleanDroneId(d.drone) };
    this._mpRemote = true;
    this.startMatch();
  }

  _onReady(d, f) {
    if (this.mp && this.mp.role === 'host' && this.mode === 'duel' && d.id === this.mpId) {
      this._duelGate?.markReady('peer');
    }
    if (this.isHost && this.teamCtx?.online && d.id === this._teamPrepId) {
      this._teamGate?.markReady(f);
    }
  }

  // a remote human's state (sender f): its puppet's buffer; a death counts now
  _mpState(d, f) {
    const c = this.roster.get(f);
    if (!c || !c.ent || !c.ent.remote) return;
    if (this.mode === 'duel' && d.r !== this.round) return; // a late message from the previous round
    if (this.tdm?.practice) c.practiceDone = d.pr || 0;
    this._applyState(c, d);
  }
  // the host's bundle of its AI bots' states (one per tick)
  _onBots(d, f) {
    for (const e of d.a) {
      const c = this.roster.get(e.i);
      if (c && c.kind === 'bot' && c.owner === f && c.ent && c.ent.remote) this._applyState(c, e);
    }
  }
  // one state of puppet c: a new life in team play is a respawn (no interpolation across it); a: 0 a death
  _applyState(c, d) {
    const bot = c.ent;
    if (this.mode !== 'duel' && d.l !== bot.life && d.a) bot.revive(d);
    this.netSync.onState(c, d);
    if (this.specials) this.specials.readState(bot, d);
    bot.life = d.l;
    if (!bot.alive) return;
    bot.hp = d.hp;
    if (d.a) return;
    if (this.mode !== 'duel') this._puppetDied(c, null);
    else { bot.die(); this._mpKill(); }
  }

  // team play: the victim's owner reports a death ('kill' v, s, w, head, l); the shooter gets the feedback
  // (the feed and the host's score take it once per victim and life: mode_tdm_score.js _tdmKillEvent)
  _tdmKill(d) {
    const c = this.roster.get(d.v);
    if (!c || !c.ent || !c.ent.remote) return;
    if (Number.isFinite(d.l) && d.l < c.ent.life) return;
    // one death per respawn at most: a flood of new lives would grow the host's score state without bound
    if (!gapOk(this._deathAt || (this._deathAt = new Map()), d.v, this._netNow(), NET_LIMITS.deathGapMs)) return;
    if (Number.isFinite(d.l)) c.ent.life = d.l;
    this._puppetDied(c, d);
    const first = this._tdmKillEvent({ v: d.v, s: d.s, w: d.w, head: !!d.head, l: c.ent.life });
    if (!first || d.s !== this.myId || this.state !== 'live') return;
    this.onFoeKilled(c, { weapon: d.w, head: !!d.head, lethal: !!d.lethal });
  }
  _netNow() { return performance.now(); } // ms, for the rate gates (tests replace it)
  // a duel peer's build; a reply when asked (q), within a per-sender budget: each reply spends our relay budget
  _duelVer(d, f) {
    this._peerVer = d.v;
    if (d.q && takeBudget(this._verReplyBudget || (this._verReplyBudget = new Map()), f, this._netNow(), 1, NET_LIMITS.verRate, NET_LIMITS.verBurst))
      this.net.send({ t: 'ver', v: BUILD }, this.net.other);
    this._verCheck();
  }
  // a puppet's death, from its owner's 'kill' or a state with a: 0; true the first time for this life
  _puppetDied(c, d) {
    const bot = c.ent;
    if (bot.alive) bot.die(d && d.w, d && d.lethal, bot._pushFrom(d && d.s));
    if (c.deadLife === bot.life) return false;
    c.deadLife = bot.life;
    this.onRemoteDeath(c, d ? { by: d.s, weapon: d.w, head: !!d.head, lethal: !!d.lethal } : { by: 0 });
    return true;
  }

  // a 'hit': only the victim's owner applies it, after the checks of net_sync.js acceptHit
  _mpHit(d) {
    if (teamHeld(this)) return; // practice or the team start countdown: no damage
    const R = this.roster, c = R.get(d.v);
    // A teammate this client does not own: the message names the shooter, so SAVIOUR can be attributed
    //. Same live / life / protection / team checks as acceptHit; never a health drop.
    if (c && c.ent && this.state === 'live' && !R.isMine(d.v) && R.local && R.local.team >= 0 &&
        c.team === R.local.team && d.dmg > 0 && R.hostile(d.s, d.v) && d.l === c.ent.life &&
        c.ent.alive && !(c.ent.protectedUntil > this.time)) this.hud?.medals?.noteAllyHurt({ t: this.time, by: d.s });
    if (this.isHost && c && c.ent && !d.dk && !droneBarred(R, d) && this.state === 'live' && !R.isMine(d.v) && d.dmg > 0 && R.hostile(d.s, d.v) &&
        d.l === c.ent.life && c.ent.alive && !(c.ent.protectedUntil > this.time)) this._meOnRemoteHit?.(c, d.s);
    if (!c || !R.isMine(d.v) || droneBarred(R, d) || !this.netSync.acceptHit(d, c) || (this.streaks && !this.streaks.hitOk(d))) return;
    const sp = this.specials;
    if (d.w === 'dronebomb' && !sp?.bombHit(d)) return; // src/dronebomb_play.js: near an accepted drop's burst
    if (sp && d.dk) { sp.hurtDrone(d.v, d.dmg, d.w, d.s); return; }
    if (sp && (d.w === 'grapple' || d.w === 'shrink' || (d.w === 'drone' && !(d.dmg > 0)))) { sp.onNetHit(d); return; }
    if (sp && d.w === 'drone' && d.dmg > 0 && !sp.splashOkFromLastPose(d)) return;
    const wd = WEAPONS[d.w];
    const before = c.ent.hp;
    this.hit(d.v, d.dmg, d.head ? 'head' : d.limb ? 'limb' : 'body', null, d.w, d.s, {
      confirmed: true, leg: !!d.leg, pressure: d.pressure,
      flame: !!(wd && (wd.flame || wd.arc)), chill: d.w === 'freeze', from: { x: d.x, z: d.z }, lethal: d.lethal });
    if (d.q) reportLoss(this, d, c, before);
  }

  _mpKill() {
    if (this.state !== 'live') return;
    const info = this.bot.lastHit || { weapon: 'gun' };
    if (this.mp.role === 'host') { this.endRound('player', info); this.net.send({ t: 'end', w: 'host', info, n: this.round }); }
    else this.net.send({ t: 'kill', info, r: this.round, v: this.bot.id, s: this.myId, l: this.bot.life });
  }
  _mpDead(d) {
    if (!this.mp || this.mp.role !== 'host' || this.state !== 'live' || (d.r !== undefined && d.r !== this.round)) return;
    const info = d.info || { weapon: 'gun' };
    // 'kill' = the guest reports killing the host; 'dead' = the guest reports its own death
    const hostWon = d.t === 'dead';
    // the host's own health decides its death (mode_duel.js onPlayerDeath): a guest's claim never kills it
    if (!hostWon && this.player?.alive !== false) return;
    const x = hostWon ? duelGrant(d.kc) : 0; // the guest shows its kill replay: the round end grows for both (src/killcam_plan.js)
    this.endRound(hostWon ? 'player' : 'bot', info, x);
    this.net.send({ t: 'end', w: hostWon ? 'host' : 'guest', info, n: this.round, ...(x > 0 ? { x } : {}) });
  }
  // the host's verdict on the round is final on both sides (n: its round number)
  _mpEnd(d) {
    if (!this.mp || this.state !== 'live' || (d.n !== undefined && d.n !== this.round)) return;
    const host = this.mp.role === 'host';
    const w = d.w === 'draw' ? 'draw' : (d.w === 'host') === host ? 'player' : 'bot';
    this.endRound(w, d.timeout ? { timeout: true } : d.info || {}, d.x);
  }
  // the shooter of a remote message: its s field, else the opponent (the duel)
  _sid(d) { return Number.isFinite(d.s) ? d.s : this.bot.id; }
  // another combatant's shots: tracers, flash and sound at their position; the host's bots hear them
  _mpFire(d) {
    const s = this._sid(d), m = _from.set(d.m[0], d.m[1], d.m[2]), wd = WEAPONS[d.w];
    if (d.w === 'knife') { this.puppet(s).recoil = 1; this.audio.swish(false); this.noise(m.x, m.y, m.z, NOISE.knife, s); return; }
    const fx = this.fx, mounted = !!(wd && wd.mounted); // mounted: the drone's gun, not the soldier's hands
    if (!mounted) this.puppet(s).recoil = 1;
    this.noise(m.x, m.y, m.z, (wd && wd.noise) || NOISE.gunshot, s);
    const beam = d.w === 'railgun', n = shotN.next(s);
    const model = wd?.muzzleVel && !mounted ? this.puppet(s)?.model : null;
    const muzzle = model && model.muzzleWorld ? model.muzzleWorld(_muz) : m;
    for (let i = 0; i < d.e.length; i++) {
      const e = d.e[i];
      _to.set(e[0], e[1], e[2]);
      if (beam) { fx.tracer(m, _to, 0.032, 0.5, BEAM_A); fx.tracer(m, _to, 0.085, 0.28, BEAM_B); }
      else if (wd && wd.muzzleVel) {
        _fire.origin = m; _fire.dir = _dir.subVectors(_to, m).normalize(); _fire.def = wd; _fire.owner = s; _fire.muzzle = muzzle; _fire.tracer = tracerRound(wd, n, i);
        this.ballistics.fire(_fire);
      } else fx.tracer(m, _to, d.w === 'shotgun' ? 0.007 : 0.014, 0.08);
    }
    // third-person flash, light, smoke and spent case (src/fx_shot.js), aimed at the first end point
    const pp = this.puppet(s), pb = pp && pp.body;
    if (d.e.length) _aim.set(d.e[0][0] - m.x, d.e[0][1] - m.y, d.e[0][2] - m.z).normalize();
    else _aim.set(-Math.sin(pp ? pp.yaw : 0), 0, -Math.cos(pp ? pp.yaw : 0));
    _shotOpts.id = s; _shotOpts.weapon = d.w; _shotOpts.muzzle = muzzle; _shotOpts.dir = _aim; _shotOpts.vx = pb && !mounted ? pb.vx : 0; _shotOpts.vz = pb && !mounted ? pb.vz : 0;
    fx.shot(_shotOpts);
    this.audio.gunshot(d.w, this.distTo(m.x, m.z), this.panTo(m.x, m.z), m);
  }
  _netTick(dt) {
    // stateHz on average (the leftover carries over, so 60 fps frames do not round it down to 20 Hz)
    const gap = 1 / (this.netRate || NET).stateHz;
    this._netT += dt;
    if (this._netT >= gap - 0.004) {
      this._netT = Math.min(gap, Math.max(0, this._netT - gap));
      if (!(this.tdm && this.tdm.unspawned)) {
        const msg = this._netSlot(0, _plain); // a late joiner is not in the world yet
        fillState(this, msg);
        msg.ts = Math.round(this.net.serverNow());
        this.net.send(msg);
      }
      if (this.mode !== 'duel') {
        if (this.isHost) {
          const frame = this._netSlot(1, _botFrame);
          fillBotStates(this, frame.a, this._botSpare(frame));
          if (frame.a.length) {
            frame.ts = Math.round(this.net.serverNow());
            this.net.send(frame);
          }
        }
        this._statReport(false); // a client's stats for the host's end screen, when changed (mode_tdm_stats.js)
        this.net.flush(); // team rooms: one frame per tick, with every event queued since the last one
      }
    }
    this.netSync.tick(dt); // relay round trip on the HUD
  }

  // A queued pose is still the outbox's until flush stringifies it. Reuse the first buffer that is free.
  _netSlot(i, make) {
    const pools = this._netSlots || (this._netSlots = [[], []]);
    const pool = pools[i], box = this.net && this.net.outbox;
    for (let n = 0; n < pool.length; n++) if (!box || box.indexOf(pool[n]) < 0) return pool[n];
    const fresh = make();
    pool.push(fresh);
    return fresh;
  }

  _botSpare(frame) {
    const map = this._frameSpare || (this._frameSpare = new WeakMap());
    let spare = map.get(frame);
    if (!spare) map.set(frame, spare = []);
    return spare;
  }
}
