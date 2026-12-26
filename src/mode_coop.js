// Co-op Survival as a team mode next to 'tdm', 'hold' and 'ctf': 1-4 humans, all blue, against
// waves of red bots. Mixed into Game after CtfPart, whose overrides it chains to for every other mode. It reuses Team
// Deathmatch for the roster, spawns, spectating, the feed and the end flow. This file is the rules seam:
//   host     a fixed-step tick (coop_rules.js): the waves' arrivals, who is down, who is being revived, the shared
//            score, the end; `{ t: 'coop', d }` snapshots at COOP.wireHz and at once on an event
//   client   the host's snapshots; its own player stands up when its 'brought back' counter rises (each page owns
//            its own player's life, as everywhere in team play) and refills at every breather
// The red soldiers are four pooled bots with fixed ids: a fallen one comes back as the next enemy of the wave, one
// with nothing to do is parked (dead, unseen). So nothing joins or leaves the roster during a run.
import { COOP } from './config_coop.js';
import { PLAYER, RULES } from './config.js';
import { TEAM } from './config_team.js';
import { CtfPart } from './mode_ctf.js';
import { TdmSpawnPart } from './mode_tdm_spawn.js';
import { TdmLifePart } from './mode_tdm_life.js';
import { TdmHudPart } from './mode_tdm_hud.js';
import { TdmEndPart } from './mode_tdm_end.js';
import { applyKill } from './tdm_rules.js';
import { teamSpawnSet } from './maps.js';
import { createCoop, startWave, clearWave, addKill, stepMen, stepRest, stepWon, over, manOf, riseHp, mergeBest, PHASE } from './coop_rules.js';
import { stepBeacon } from './coop_beacon.js';
import { planWave, aliveMax, leaderBackup } from './coop_waves.js';
import { sizeSoldier } from './coop_looks.js';
import { encode, decode, fits, rateOk } from './coop_wire.js';
import { blueList, enemySpot, beaconSpot, dressEnemy, armEnemy, lostEnemy, flyPilot, restSpot, clearCoopBots } from './coop_host.js';
import { installCoopBots, aimCoopBots } from './coop_bots.js';
import { CoopView } from './coop_view.js';
import { readBest, writeBest } from './coop_best.js';
import { t } from './menu_text.js';

const C = CtfPart.prototype;
const isRed = (c) => c.team === COOP.redTeam;
const AIM_EVERY = 0.5; // s between looks at who hunts whom
const REUSE = 2.2;     // s a beaten soldier lies there before it can be the next enemy


export class CoopPart {
  // ---------------------------------------------------------------- start / stop
  _coopBegin(o = {}, remote = false) {
    const host = !!this.isHost, st = (!host && remote && o.coop && decode(o.coop)) || createCoop();
    this.coop = {
      host, st, queue: [], acc: 0, sendT: 1, aimT: 0, spawnAt: 0, dirty: false, base: this._coopBase(), budget: new Map(), lastTs: NaN, bad: 0,
      rest: new Map(), fellAt: new Map(), care: new Map(), corpses: new Map(), rv: null, at: null, best: readBest(), record: null, blues: [], log: [],
    };
    if (!this._coopView) this._coopView = new CoopView(this);
    this._coopView.begin(this.coop);
    installCoopBots();
    return true;
  }

  _coopBase() { const r = this.roster.list.find(isRed); return (r && typeof r.diff === 'string' && r.diff) || 'easy'; }
  _coopStartFields() { return this.coop ? { coop: encode(this.coop.st) } : {}; }
  _coopUi() { this.hud.banner(t('coop.title'), t('coop.brief'), '', 4); }

  // players start at blue's end as in every team mode (a late joiner at once, no wait); the reds stay parked
  _tdmStartSpawns(list, seed, late) {
    if (this.mode !== 'coop') return TdmSpawnPart.prototype._tdmStartSpawns.call(this, list, seed, late);
    TdmSpawnPart.prototype._tdmStartSpawns.call(this, list, seed, false);
    for (const c of this.roster.list) if (isRed(c) && this.roster.isMine(c.id)) this._coopPark(c);
  }

  _tdmPlacePuppet(c, p) {
    TdmSpawnPart.prototype._tdmPlacePuppet.call(this, c, p);
    if (this.mode === 'coop' && isRed(c)) { this._coopPark(c); c.ent.life = -1; } // its first living state stands it up
  }

  _coopPark(c) {
    const e = c.ent;
    e.alive = false; e.hp = 0; e.path = null; e.pathWant = null;
    e.model.root.visible = false;
  }

  // where a life starts: a rescued one where it fell, a buddy that joins next to its human, everyone else at base
  _tdmPickSpawn(c) {
    if (this.mode !== 'coop') return C._tdmPickSpawn.call(this, c);
    const D = this.coop, at = D && D.at;
    if (at && at.id === c.id) { D.at = null; return at.p; }
    if (isRed(c)) return enemySpot(this, blueList(this, D));
    const { enemies, mates } = this._tdmSides(c);
    if (c.kind === 'bot' && mates[0] && this.nav?.randomNear) {
      const n = this.nav.randomNear(mates[0].x, mates[0].y, mates[0].z, 2, 5, 8);
      if (n) return [n.x, n.h, n.z];
    }
    return this._tdmBaseSpawn(teamSpawnSet(this.map, 0), enemies, mates);
  }

  // ---------------------------------------------------------------- host authority
  _tdmScore(k) {
    if (this.mode !== 'coop') return C._tdmScore.call(this, k);
    const T = this.tdm, D = this.coop;
    if (!T || !this.isHost || !D) return;
    const vTeam = this._tdmTeamOf(k.v), sTeam = this._tdmTeamOf(k.s), next = applyKill(T.score, { v: k.v, s: k.s, l: k.l, vTeam, sTeam });
    if (next === T.score) return;
    if (vTeam === COOP.redTeam && sTeam === 0) { D.st = addKill(D.st, D.st.reds[k.v], !!k.head); D.dirty = true; }
    T.score = next; this._meOnKill?.(k); this._tdmSendSc();
  }

  _tdmScoreFrame(dt) {
    if (this.mode !== 'coop') return C._tdmScoreFrame.call(this, dt);
    const D = this.coop, T = this.tdm;
    if (!D || !T || T.over || this.state !== 'live') return;
    if (!D.host) { D.st = this._coopGuestClock(D.st, dt); return; }
    T.scT += dt;
    if (T.scT >= TEAM.scEvery) this._tdmSendSc();
    D.acc = Math.min(D.acc + dt, COOP.step * COOP.maxSteps);
    while (D.acc >= COOP.step && !T.over) { D.acc -= COOP.step; this._coopTick(COOP.step); }
    if (!T.over) this._coopSend(dt);
  }

  // between two snapshots a guest's clocks and revive bars run on by themselves
  _coopGuestClock(st, dt) {
    const men = Object.fromEntries(Object.entries(st.men).map(([id, m]) => [id, m.by ? { ...m, prog: Math.min(0.99, m.prog + dt / COOP.reviveTime) } : m]));
    const b = st.beacon, B = COOP.beacon, beacon = b && !b.done && b.in ? { ...b, charge: Math.min(0.999, b.charge + (Math.min(B.rate, b.in) * dt) / B.need) } : b;
    return { ...st, men, beacon, clock: Math.max(0, st.clock - dt), stand: st.stand > 0 ? Math.max(0.05, st.stand - dt) : 0, again: st.again > 0 ? Math.max(0.05, st.again - dt) : 0 };
  }

  _coopTick(dt) {
    const D = this.coop, blues = D.blues = blueList(this, D, this.net?.recovery?.away);
    const men = stepMen(D.st, blues, dt);
    if (men.fell.length || men.revived.length) D.dirty = true;
    D.st = men.state;
    for (const r of men.revived) D.log.push({ ev: 'revive', id: r.id, by: r.by, wave: D.st.wave, t: this.time });
    this._coopRaiseBots();
    if (men.over) { this._coopEnd(); return; }
    const won = stepWon(D.st, dt);
    D.st = won.state;
    if (won.end) { this._coopEnd(); return; }
    const rest = stepRest(D.st, dt);
    D.st = rest.state;
    if (rest.go) this._coopWave(blues);
    if (D.st.phase === PHASE.fight) { this._coopBeacon(blues, dt); this._coopFight(blues); }
    D.aimT -= dt;
    if (D.aimT <= 0) { D.aimT = AIM_EVERY; aimCoopBots(this, D, blues); }
  }

  _coopHumans(blues) { return Math.max(1, blues.filter((m) => m.human && m.here).length); }

  _coopWave(blues) {
    const D = this.coop, n = Math.min(COOP.waveMax, D.st.wave + 1);
    const plan = planWave(n, { humans: this._coopHumans(blues), base: this._coopBase(), drones: !!this.specials?.allowed() });
    D.st = startWave(D.st, plan, plan.beacon ? beaconSpot(this, blues) : null);
    D.queue = plan.queue; D.spawnAt = this.time; D.dirty = true; D.called = 0; D.final = !!plan.final;
    D.log.push({ ev: 'wave', n, kind: plan.kind, size: plan.queue.length, beacon: !!D.st.beacon, t: this.time });
  }

  // the beacon charges while people stand in it; full, its shock wave takes every enemy of the wave
  _coopBeacon(blues, dt) {
    const D = this.coop, was = D.st.beacon, r = stepBeacon(D.st, blues, dt);
    if (r.state === D.st) return;
    D.st = r.state;
    if (r.charged || (was && was.in !== D.st.beacon.in)) D.dirty = true;
    if (!r.charged) return;
    D.queue = [];
    D.log.push({ ev: 'beacon', n: D.st.wave, score: D.st.score, t: this.time });
    for (const c of this.roster.list) if (isRed(c) && this.roster.isMine(c.id) && c.ent?.alive) { c.ent.protectedUntil = 0; c.ent.damage(1e6, 'body', null, 'gun', true, 0); }
  }

  _coopFight(blues) {
    const D = this.coop, reds = this.roster.list.filter((c) => isRed(c) && this.roster.isMine(c.id) && c.ent), up = reds.filter((c) => c.ent.alive);
    if (D.queue.length && this.time >= D.spawnAt && up.length < aliveMax(D.st.wave, this._coopHumans(blues))) {
      const free = reds.filter((c) => !c.ent.alive && this.time - (D.fellAt.get(c.id) ?? -Infinity) >= REUSE).sort((a, b) => (D.fellAt.get(a.id) ?? -1) - (D.fellAt.get(b.id) ?? -1))[0];
      if (free) {
        const [item, ...queue] = D.queue;
        D.queue = queue;
        this._coopArrive(free, item);
        up.push(free);
        D.spawnAt = this.time + COOP.spawnGap[0] + Math.random() * (COOP.spawnGap[1] - COOP.spawnGap[0]);
      }
    }
    for (const c of up) {
      if (lostEnemy(this, c, blues)) this._coopMove(c, blues);
      else flyPilot(this, c, blues);
      if (c.ent.coopKind === 'leader') this._coopBackup(c);
    }
    const left = D.queue.length + up.length;
    if (left !== D.st.left) { D.st = { ...D.st, left }; D.dirty = true; }
    if (!left) this._coopClear();
  }

  // a leader at half health calls friends in, once a wave (COOP.boss)
  _coopBackup(c) {
    const D = this.coop;
    const more = leaderBackup({ hp: c.ent.hp / PLAYER.hp, called: D.called, base: this._coopBase(), wave: D.st.wave, room: COOP.size.max - D.st.left, final: D.final });
    if (!more.length) return;
    D.called = (D.called || 0) + 1; D.queue = [...more, ...D.queue]; D.spawnAt = Math.min(D.spawnAt, this.time + 1); D.dirty = true;
    D.log.push({ ev: 'backup', n: D.st.wave, size: more.length, t: this.time });
  }

  _coopArrive(c, item) {
    const D = this.coop;
    dressEnemy(this, c, item, D.st.wave);
    this._tdmSpawnAt(c, enemySpot(this, D.blues));
    armEnemy(this, c);
    c.ent.model.root.visible = true;
    D.st = { ...D.st, reds: { ...D.st.reds, [c.id]: item.kind } };
    D.dirty = true;
  }

  // a lost enemy walks in again from somewhere closer, as hurt as it was
  _coopMove(c, blues) {
    const hp = c.ent.hp;
    this._tdmSpawnAt(c, enemySpot(this, blues));
    armEnemy(this, c);
    c.ent.hp = hp; c.ent.coopMove = null;
  }

  _coopClear() {
    const D = this.coop;
    D.st = clearWave(D.st); D.dirty = true;
    D.log.push({ ev: D.st.won ? 'won' : 'clear', n: D.st.wave, score: D.st.score, t: this.time });
    this._coopRaiseBots();
    // a buddy whose place a returning friend has taken goes now, between waves (till here only its fall retired it,
    // and a buddy that heals seldom falls: a pair that had been apart kept a third soldier for the rest of the run)
    for (const c of [...this.roster.list]) if (!isRed(c) && c.kind === 'bot' && this._tdmRetiring(c.id)) this._tdmRetire(c.id);
    for (const c of this.roster.list) if (!isRed(c) && c.kind === 'bot' && c.ent?.alive) c.ent.hp = PLAYER.hp;
  }

  // the buddy bots this host runs: up again when the rules say so
  _coopRaiseBots() {
    const D = this.coop;
    for (const c of this.roster.list) {
      if (isRed(c) || c.kind !== 'bot' || !c.ent) continue;
      if (c.ent.alive) continue;
      if (!(manOf(D.st, c.id).wait > 0) || !this.roster.isMine(c.id)) continue;
      D.at = { id: c.id, p: this._coopRise(c) };
      this._tdmSpawnAt(c, this._tdmPickSpawn(c));
      if (D.st.phase === PHASE.fight) c.ent.hp = riseHp(manOf(D.st, c.id)); // 70 helped up, 50 by the second chance
    }
  }

  _coopRise(c) { const p = restSpot(this.nav, c.ent.body); return [p.x, p.y, p.z, c.ent.yaw]; }

  _coopSend(dt) {
    const D = this.coop;
    D.sendT += dt;
    if (!D.dirty && D.sendT < 1 / COOP.wireHz) return;
    D.sendT = 0; D.dirty = false;
    if (this.mp) this.net.send({ t: 'coop', d: encode(D.st), m: this.tdm.id, ts: Math.round(this.net.serverNow()) });
  }

  // the run is over. 'win' is the players' side: a run has no loser, the screen says how far they came
  _coopEnd() {
    const T = this.tdm, D = this.coop;
    if (!T || T.over || !this.isHost) return;
    D.st = over(D.st); D.dirty = true;
    D.log.push({ ev: 'over', n: D.st.wave, score: D.st.score, t: this.time });
    if (this.mp) {
      this._coopSend(0);
      T.st = this._statRows();
      const mx = this._meExtraRows?.();
      T.mx = mx;
      this.net.send({ t: 'end', mode: 'coop', win: 0, sc: this._tdmSnapshot(), st: T.st, ...(mx ? { mx } : {}) });
      this.net.flush();
    }
    this._tdmEnd(0);
  }

  _tdmEnd(win) {
    const D = this.coop;
    if (this.mode === 'coop' && D && !this.tdm?.over) {
      const run = { wave: D.st.wave, score: D.st.score };
      D.record = mergeBest(D.best, run);
      D.best = D.record.best;
      writeBest(D.best);
    }
    TdmEndPart.prototype._tdmEnd.call(this, win);
  }

  // ---------------------------------------------------------------- client side
  _coopMsg(d, f) {
    const D = this.coop;
    if (!D || D.host || !this.tdm) return;
    if (!rateOk(D.budget, f, this._netNow())) { D.bad++; return; }
    if (!fits(d.d, { m: d.m, id: this.tdm.id, ts: d.ts, lastTs: D.lastTs, has: (id) => !!this.roster.get(id) })) { D.bad++; return; }
    D.lastTs = d.ts;
    D.st = decode(d.d) || D.st;
  }

  // a reconnected page takes the run where it is; a revive it slept through still counts
  _coopResume(d) { const D = this.coop; if (D && !D.host) { D.st = decode(d) || D.st; D.lastTs = NaN; } }

  // ---------------------------------------------------------------- lives
  onOwnedDeath(c, info = {}) {
    if (this.mode !== 'coop' || !c || c.kind === 'local') return C.onOwnedDeath.call(this, c, info);
    const T = this.tdm, D = this.coop;
    if (!T || !D || !c.ent || this.state !== 'live') return;
    const k = { v: c.id, s: info.by || 0, w: info.weapon || 'gun', head: !!info.head, l: c.ent.life };
    if (this.mp) this.net.send({ t: 'kill', ...k });
    this._tdmKillEvent(k);
    if (isRed(c)) { D.fellAt.set(c.id, this.time); return; } // the next enemy of the wave (_coopFight)
    if (this._tdmRetiring(c.id)) this.later(REUSE, () => { if (this.coop === D && !c.ent?.alive && this._tdmRetiring(c.id)) this._tdmRetire(c.id); });
  }

  _tdmDied(k, late) {
    if (this.mode !== 'coop') return C._tdmDied.call(this, k, late);
    TdmLifePart.prototype._tdmDied.call(this, k, late);
    const T = this.tdm;
    if (T && T.dead) T.dead = { ...T.dead, until: Infinity }; // up again by a team-mate or the end of the wave
  }

  // down: watch the team until the host's counter says "up"
  _tdmLifeFrame(sdt) {
    if (this.mode !== 'coop') return TdmLifePart.prototype._tdmLifeFrame.call(this, sdt);
    const T = this.tdm, D = this.coop, c = this.roster.local;
    if (!T || !D || !c || this.state !== 'live') return;
    this._coopCare(sdt);
    const m = D.st.men[c.id];
    if (D.rv === null && m) D.rv = m.rv - (T.dead && m.wait > 0 ? 1 : 0);
    const up = m && D.rv !== null && m.rv > D.rv;
    if (up) D.rv = m.rv;
    if (!T.dead) return;
    this.spectate.update(sdt);
    if (!up) { this._coopDownCard(); return; }
    D.at = { id: c.id, p: this._coopRise(c) };
    this._tdmRespawn();
    if (D.st.phase === PHASE.fight) c.ent.hp = riseHp(manOf(D.st, c.id)); // 70 helped up, 50 by the second chance
  }

  // down, with nothing to do but watch: the weapon for the next time up can be changed (the team modes' card
  // without a countdown; _tdmRespawn puts it away and takes the pointer back)
  _coopDownCard() {
    this._tdmFreeMouse();
    const watch = this.spectate.target ? this.tdm.names.get(this.spectate.target) : null;
    this.hudTeam.respawn({
      show: true, plain: true, title: t('rs.whileDown'), spectating: watch ? watch.n : null,
      primary: this._tdmNextWeapon(), thumbs: this.weaponThumbs, onPick: (id) => this._tdmPick(id),
    });
  }

  // the lives this page runs on blue's side: softer hits by difficulty, and health that comes back after a pause
  _coopCare(dt) {
    const D = this.coop, H = COOP.heal;
    for (const c of this.roster.list) {
      const e = c.ent;
      if (isRed(c) || !e || !this.roster.isMine(c.id)) continue;
      e.coopTaken = c.kind === 'bot' ? COOP.buddy.taken : COOP.playerTaken[D.base] ?? 1;
      const h = D.care.get(c.id) || { hp: 0, at: 0 };
      if (!e.alive || e.hp < h.hp - 0.01) D.care.set(c.id, { hp: e.hp, at: this.time });
      else {
        if (e.hp < PLAYER.hp && this.time - h.at > H.after) e.hp = Math.min(PLAYER.hp, e.hp + H.rate * dt);
        D.care.set(c.id, { hp: e.hp, at: h.at });
      }
    }
  }

  // a breather: full health, magazines and grenades for this page's player
  _coopResupply() {
    const a = this.arsenal, p = this.player;
    if (p && p.alive) p.hp = PLAYER.hp;
    if (!a) return;
    for (const s of Object.values(a.states || {})) if (s && s.reset && !s.reloading) s.reset();
    a.grenades = Math.max(a.grenades || 0, RULES.grenades);
  }

  // ---------------------------------------------------------------- screen
  _tdmHudFrame(dt) {
    if (this.mode !== 'coop') return C._tdmHudFrame.call(this, dt);
    const D = this.coop;
    this._coopSoldiers(dt);
    TdmHudPart.prototype._tdmHudFrame.call(this, dt);
    if (D && this._coopView) this._coopView.frame(D, dt);
  }

  // names by kind, and the bodies: an enemy shows while it lives and for a moment after, a parked one never
  _coopSoldiers(dt) {
    const D = this.coop, T = this.tdm;
    if (!D || !T) return;
    for (const c of this.roster.list) {
      if (!isRed(c) || !c.ent) continue;
      const e = c.ent, root = e.model && e.model.root, kind = D.st.reds[c.id];
      if (kind) {
        const n = t('coop.kind.' + kind), row = T.names.get(c.id);
        if (c.name !== n) { c.name = n; e.name = n; }
        if (row && row.n !== n) T.names.set(c.id, { ...row, n });
      }
      if (e.alive) D.corpses.set(c.id, COOP.corpse);
      const left = D.corpses.get(c.id) || 0;
      if (!e.alive && left > 0) D.corpses.set(c.id, left - dt);
      if (root) root.visible = e.alive ? !(e.remote && !c.seen) : left > 0;
      sizeSoldier(e, kind);
    }
  }

  // the scoreboard and the end screen are about the players
  _tdmRows() {
    const rows = TdmHudPart.prototype._tdmRows.call(this);
    return this.mode === 'coop' ? rows.filter((r) => r.team === 0) : rows;
  }

  _tdmEndScreen() {
    if (this.mode !== 'coop' || !this.coop) return C._tdmEndScreen.call(this);
    this._coopView?.hide();
    this.hudTeam.end({
      show: true, win: 0, myTeam: 0, score: [this.coop.st.wave, this.coop.st.score], rows: this._tdmRows(), mvp: null, isHost: this.isHost,
      onRematch: () => this._tdmRematch(), onLobby: () => this._tdmBackToLobby(), onMenu: () => this.teamLeave(),
    });
  }

  _tdmClear() {
    if (this.coop) clearCoopBots(this);
    this.coop = null;
    if (this._coopView) this._coopView.hide();
    C._tdmClear.call(this);
  }

  _coopDebug() {
    const D = this.coop;
    if (!D) return null;
    return { host: D.host, bad: D.bad, ...JSON.parse(JSON.stringify(D.st)), queue: D.queue.length, best: { ...D.best }, record: D.record, log: D.log.slice(-60), view: this._coopView ? this._coopView.debug() : null };
  }
}
