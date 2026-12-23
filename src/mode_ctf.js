// Capture the Flag as a team mode next to 'tdm' and 'hold'. Mixed into Game after HoldPart,
// whose overrides it chains to for every other mode; like Hold it reuses Team Deathmatch for the roster, teams,
// spawns, respawns, spectating, the feed, the scoreboard, the end flow and the lobby. This file is the rules seam:
//   host     a fixed-step ctf_rules.step over every combatant (players and bots): every pickup, drop, return and
//            capture is decided here from positions the host sees; `{ t: 'ctf', d }` snapshots at CTF.wireHz
//            and at once on an event; the match ended by the rules' verdict
//   client   the host's snapshots decoded and drawn; it never steps, scores or decides anything, and there is no
//            message by which it could claim a flag
//   teamStart({ mode: 'ctf' }) is the entry, so the lobby's Start, a late join and a rematch all come here
import { CTF, CTF_CAPABLE_MAPS } from './config_ctf.js';
import { HoldPart } from './mode_hold.js';
import { TdmSpawnPart } from './mode_tdm_spawn.js';
import { TdmLifePart } from './mode_tdm_life.js';
import { waveDelay, waveHold } from './ctf_wave.js';
import { TEAM } from './config_team.js';
import { createState, step, normRules, timeLeft, PHASE, DRAW } from './ctf_rules.js';
import { encode, decode, cleanBases } from './ctf_wire.js';
import { snapshotFits, basesFit, rateOk } from './ctf_net.js';
import { ctfPlacement } from './ctf_place.js';
import { ctfInputs, dropPlace, noteKnown, applyCarriers, clearCarriers } from './ctf_host.js';
import { assignCtfBots, installCtfGoal } from './ctf_bot_goal.js';
import { CtfView } from './ctf_view.js';
import { carrierFrame } from './ctf_carrier.js';
import { teamSpawnSet } from './maps.js';
import { applyKill } from './tdm_rules.js';
import { t } from './ctf_text.js';
import { newCtfTally, tallyCtfEvents, tallyCarrierKill } from './matchend_ctf.js';

const H = HoldPart.prototype;

export class CtfPart {
  // ---------------------------------------------------------------- start / stop
  // teamStart (mode_tdm.js) calls this once the roster and the match object exist. Only the host places the
  // bases; a guest takes them from the 'start'. False when no bases could be placed (the host stops the match).
  _ctfBegin(o = {}, remote = false) {
    const host = !!this.isHost, offered = CTF_CAPABLE_MAPS.has(this.mapKey); // the lobby never offers it elsewhere
    const given = host ? null : cleanBases(o.bases);
    const bases = !offered ? null : host ? this._ctfPlace() : (given && basesFit(given, this.map && this.map.bounds) ? given : null);
    if (!bases) {
      if (host) { this.hud.toast(t('ctfNoMap'), 4000); this.teamStop(); }
      return false;
    }
    const dur = Math.max(CTF.durationMin, Math.round((this.tdm.dur || CTF.duration * 1000) / 1000));
    const caps = Number.isInteger(o.caps) ? o.caps : this.tdm.rules && this.tdm.rules.caps;
    const rules = normRules({ caps, dur });
    const late = !host && o.ctf && snapshotFits(o.ctf, { m: 0, id: 0, has: (id) => !!this.roster.get(id), bounds: this.map && this.map.bounds });
    const st = late ? decode(o.ctf, { bases, rules }) || createState({ bases, rules }) : createState({ bases, rules });
    this.ctf = {
      host, rules, bases, st, inputs: [], acc: 0, sendT: 1, assignT: 0, bad: 0, known: null, pingAt: null, budget: new Map(), lastTs: NaN,
      place: host ? dropPlace(this.nav) : undefined, wire: [],
      realistic: !!(this.tdm.rules && this.tdm.rules.rp === 'realistic'),
      tally: newCtfTally(), // the match-end screen's per-player CTF numbers, host only (matchend_ctf.js)
    };
    if (!this._ctfView) this._ctfView = new CtfView(this);
    this._ctfView.begin(this.ctf);
    installCtfGoal();
    return true;
  }

  _ctfPlace() {
    const p = ctfPlacement(this.mapKey, this.map, this.physics, this.nav);
    return p && p.ok ? p.bases.map((b) => [b[0], b[1], b[2]]) : null;
  }

  // the extra fields of a CTF 'start': the bases, the capture limit and (a late join) the snapshot
  _ctfStartFields() {
    const D = this.ctf;
    if (!D) return {};
    return { bases: D.bases.map((b) => [b[0], b[1], b[2]]), caps: D.rules.caps, ctf: encode(D.st) };
  }

  _ctfUi() {
    const D = this.ctf, me = this.roster.local;
    if (!D) return;
    const mins = Math.round(D.rules.dur / 60);
    this.hud.banner(t('ctfTitle'), t('ctfBrief', { caps: D.rules.caps, mins, team: t(me && me.team === 1 ? 'ctfRed' : 'ctfBlue') }), '', 3);
  }

  // ---------------------------------------------------------------- host authority
  // a kill: the per-player K/D rows as in Team Deathmatch; a kill never scores in CTF
  _tdmScore(k) {
    if (this.mode !== 'ctf') return H._tdmScore.call(this, k);
    const T = this.tdm;
    if (!T || !this.isHost) return;
    const vTeam = this._tdmTeamOf(k.v), sTeam = this._tdmTeamOf(k.s);
    const next = applyKill(T.score, { v: k.v, s: k.s, l: k.l, vTeam, sTeam });
    if (next === T.score) return;
    const D = this.ctf;
    if (D && D.st) D.tally = tallyCarrierKill(D.tally, D.st, k, vTeam >= 0 && sTeam >= 0 && vTeam !== sTeam);
    T.score = next; this._meOnKill?.(k); this._tdmSendSc();
  }

  _tdmScoreFrame(dt) {
    if (this.mode !== 'ctf') return H._tdmScoreFrame.call(this, dt);
    const D = this.ctf;
    if (!D || !this.tdm || this.tdm.over || this.state !== 'live') return;
    if (D.host) this._ctfHostTick(dt);
  }

  _ctfHostTick(dt) {
    const D = this.ctf, st = D.st, away = this.net?.recovery?.away;
    D.acc = Math.min(D.acc + dt, CTF.step * CTF.maxSteps);
    let dirty = false;
    while (D.acc >= CTF.step) {
      D.acc -= CTF.step;
      ctfInputs(this, D.inputs, away);
      step(st, D.inputs, CTF.step, D.place);
      if (st.evN) { dirty = true; D.tally = tallyCtfEvents(D.tally, st); }
      if (st.phase === PHASE.over) { this._ctfEnd(st.win); break; }
    }
    D.assignT -= dt;
    if (D.assignT <= 0) { D.assignT = 1 / CTF.assignHz; assignCtfBots(this); }
    this._ctfSend(dt, dirty);
  }

  _ctfSend(dt, dirty) {
    const D = this.ctf;
    if (!D || !D.host) return;
    D.sendT += dt;
    if (!dirty && D.sendT < 1 / CTF.wireHz) return;
    D.sendT = 0;
    if (this.mp) this.net.send({ t: 'ctf', d: encode(D.st, D.wire).slice(), m: this.tdm.id, ts: Math.round(this.net.serverNow()) });
  }

  _ctfEnd(win) {
    const T = this.tdm;
    if (!T || T.over || !this.isHost) return;
    const w = win === DRAW ? 'draw' : win;
    if (w !== 0 && w !== 1 && w !== 'draw') return;
    if (this.mp) {
      this._ctfSend(0, true);
      T.st = this._statRows();
      const mx = this._meExtraRows?.();
      T.mx = mx;
      this.net.send({ t: 'end', mode: 'ctf', win: w, sc: this._tdmSnapshot(), st: T.st, ...(mx ? { mx } : {}) });
      this.net.flush();
    }
    this._tdmEnd(w);
  }

  // ---------------------------------------------------------------- client side
  // a host snapshot (checked by net_validate.js: host-only, 24 integers in range)
  // a guest takes the host's snapshot: within its budget, for this match, not older than the last, every carrier
  // known and every flag on the map (ctf_net.js); anything else is counted and dropped
  _ctfMsg(d, f) {
    const D = this.ctf;
    if (!D || D.host || !this.tdm) return;
    if (!rateOk(D.budget, f, this._netNow())) { D.bad++; return; }
    const fits = snapshotFits(d.d, { m: d.m, id: this.tdm.id, ts: d.ts, lastTs: D.lastTs, has: (id) => !!this.roster.get(id), bounds: this.map && this.map.bounds });
    const st = fits ? decode(d.d, { bases: D.bases, rules: D.rules }) : null;
    if (!st) { D.bad++; return; }
    D.lastTs = d.ts;
    D.st = st;
    if (st.phase === PHASE.over && this.tdm && !this.tdm.over) this._tdmEnd(st.win === DRAW ? 'draw' : st.win);
  }

  // every page, every frame: the score bar and clock from the rules, the flags, the HUD, the carrier's limits
  _tdmHudFrame(dt) {
    if (this.mode !== 'ctf') return H._tdmHudFrame.call(this, dt);
    H._tdmHudFrame.call(this, dt);
    const D = this.ctf, hud = this.hudTeam, me = this.roster.local;
    if (!D || !D.st || !hud) return;
    noteKnown(D, this.time);
    applyCarriers(this, D.st);
    carrierFrame(this, D.st);
    hud.setScore(D.st.score[0], D.st.score[1], me ? me.team : -1);
    hud.setClock(timeLeft(D.st));
    if (this._ctfView) this._ctfView.frame(D, dt);
  }

  // the rules state as plain data
  _ctfDebug() {
    const D = this.ctf;
    if (!D || !D.st) return null;
    const st = D.st;
    return {
      host: D.host, bad: D.bad, caps: D.rules.caps, dur: D.rules.dur, bases: D.bases.map((b) => [...b]),
      score: [...st.score], phase: st.phase, win: st.win, us: st.us, left: timeLeft(st),
      flags: st.flags.map((f) => ({ s: f.s, by: f.by, x: f.x, y: f.y, z: f.z, seq: f.seq, ev: f.ev, evId: f.evId })),
      wire: encode(st), view: this._ctfView ? this._ctfView.debug() : null,
    };
  }

  // the end screen: the captures as the score
  _tdmEndScreen() {
    if (this.mode !== 'ctf' || !this.ctf) return H._tdmEndScreen.call(this);
    const T = this.tdm, D = this.ctf, me = this.roster.local;
    this.hudTeam.end({
      show: true, win: T.over.win, myTeam: me ? me.team : -1, score: [...D.st.score], rows: this._tdmRows(),
      mvp: null, isHost: this.isHost,
      onRematch: () => this._tdmRematch(), onLobby: () => this._tdmBackToLobby(), onMenu: () => this.teamLeave(),
    });
  }

  // ---------------------------------------------------------------- respawns
  // everyone comes back in waves on the rules' clock (ctf_wave.js): players and bots alike, so a team that wins
  // a fight at its flag gets the same moment to push whoever is on the other side
  _ctfElapsed() { return this.ctf && this.ctf.st ? this.ctf.st.us / 1e6 : 0; }

  onOwnedDeath(c, info = {}) {
    if (this.mode !== 'ctf' || !c || c.kind === 'local') return H.onOwnedDeath.call(this, c, info);
    const T = this.tdm;
    if (!T || !c.ent || this.state !== 'live') return;
    const k = { v: c.id, s: info.by || 0, w: info.weapon || 'gun', head: !!info.head, l: c.ent.life };
    if (this.mp) this.net.send({ t: 'kill', ...k });
    this._tdmKillEvent(k);
    const life = c.ent.life, id = T.id;
    this.later(waveDelay(this._ctfElapsed(), CTF.wave, CTF.waveMin), () => this._tdmBotRespawn(c.id, life, id));
  }

  // the local player (a death or a late joiner's first wait): the team's death screen, its countdown on a wave
  _tdmDied(k, late) {
    TdmLifePart.prototype._tdmDied.call(this, k, late);
    const T = this.tdm;
    if (this.mode !== 'ctf' || !T || !T.dead) return;
    const hold = waveHold(this.time, this._ctfElapsed(), CTF.wave, CTF.waveMin, TEAM.respawnPickMax);
    T.dead = { ...T.dead, until: hold.minAt, hold, title: t('ctfWaveIn') };
  }

  // every life starts at the team's own end: no forward respawn next to the enemy flag
  _tdmPickSpawn(c) {
    if (this.mode !== 'ctf') return TdmSpawnPart.prototype._tdmPickSpawn.call(this, c);
    const { enemies, mates } = this._tdmSides(c);
    return this._tdmBaseSpawn(teamSpawnSet(this.map, c.team), enemies, mates);
  }

  _tdmClear() {
    if (this.ctf) clearCarriers(this);
    this.ctf = null;
    if (this._ctfView) this._ctfView.hide();
    H._tdmClear.call(this);
  }
}

