// Co-op Survival on screen: turns the rules state every page holds into the HUD, the calls and
// the player's own refill at a breather. The same code on the host, a guest and offline.
import * as THREE from 'three';
import { COOP } from './config_coop.js';
import { PLAYER } from './config.js';
import { PHASE } from './coop_rules.js';
import { CoopHud } from './hud_coop.js';
import { events, sound, speak } from './coop_announce.js';
import { placeMarker } from './hud_ctf_math.js';
import { fallenAt } from './coop_host.js';
import { kindScale, waveKind, hasBeacon } from './coop_waves.js';
import { inBeacon, beaconPoints } from './coop_beacon.js';
import { BeaconRing } from './coop_ring.js';
import { Cheer } from './coop_cheer.js';
import { Lasers } from './coop_laser.js';
import { shownName } from './name_text.js';
import { t } from './menu_text.js';

const _v = new THREE.Vector3();
const BAND = { top: COOP.markTop, bottom: COOP.markBottom };
const HEAD = 2.3, BODY = 1.1; // m above the ground: a living enemy's marker, a fallen friend's
const LOG_MAX = 40;

export class CoopView {
  constructor(game) { this.game = game; this.hud = null; this.prev = null; this.calls = []; this.places = Array.from({ length: 5 }, () => ({})); this.lastT = 0; this.tickS = 0; }

  begin(D) {
    if (!this.hud && typeof document !== 'undefined') this.hud = new CoopHud(document);
    this.prev = D.st; this.calls = []; this.lastT = 0; this.tickS = 0; this.marks = []; this.bossId = 0;
    this._world(false);
  }

  hide() { if (this.hud) this.hud.show(false); this._world(false); }

  // the things drawn in the map: the beacon's ring, the marksmen's red lines, the fireworks. Made for the scene of
  // the map being played (a new map is a new scene), hidden whenever the mode's screen is
  _world(on) {
    const scene = this.game.scene;
    if (!on || !scene || typeof scene.add !== 'function') { if (this.fx) { this.fx.ring.hide(); this.fx.lasers.hide(); this.fx.cheer.stop(); } return null; }
    if (!this.fx || this.fx.scene !== scene) this.fx = { scene, ring: new BeaconRing(scene), lasers: new Lasers(scene, COOP.reds), cheer: new Cheer(scene) };
    return this.fx;
  }

  _worldFrame(D, dt) {
    const g = this.game, st = D.st, fx = this._world(g.state === 'live');
    if (!fx) return;
    fx.ring.sync(st.beacon, g.time, dt);
    const shooters = [];
    for (const c of g.roster.list) {
      const e = c.ent;
      if (c.team === COOP.redTeam && e && e.alive && st.reds[c.id] === 'marksman' && e.model?.root.visible !== false) shooters.push({ x: e.body.x, y: e.body.y + COOP.marks.eye, z: e.body.z, yaw: e.yaw, pitch: e.pitch || 0 });
    }
    fx.lasers.sync(shooters, g.physics, g.camera.position, g.time);
    if (st.phase === PHASE.won) { if (!fx.cheer.on) fx.cheer.start(); if (fx.cheer.update(dt, g.camera)) sound(g.audio, 'pop'); } else if (fx.cheer.on) fx.cheer.stop();
  }

  _name(id) { const n = this.game.tdm?.names.get(id); return n ? shownName(n.n) : '?'; }

  frame(D, dt) {
    const st = D.st;
    for (const e of events(this.prev, st)) this._call(D, e);
    this.prev = st;
    this._bossWatch(D);
    if (typeof document !== 'undefined') this._worldFrame(D, dt);
    if (!this.hud) return;
    const g = this.game, counting = !!g.tdm?.counting;
    this.hud.show(g.state === 'live');
    document.body.classList.toggle('tm-dead', !!g.tdm?.dead);
    this.hud.paintTop(this._top(D, counting));
    this.hud.paintCard(this._card(D));
    this._ticks(st, counting);
    this.marks = this._markers(D, dt);
    this.hud.paintMarkers(this.marks);
  }

  _top(D, counting) {
    const st = D.st, g = this.game, rest = st.phase === PHASE.rest, won = st.phase === PHASE.won || st.won, boss = this._leader(st), next = st.wave + 1, of = COOP.last;
    // a breather says what comes next, so the team can get ready for it
    const nextKind = rest && !counting ? t('coop.nextKind', { kind: t('coop.w.' + waveKind(next, !!g.specials?.allowed?.())) }) + (hasBeacon(next) ? ' + ' + t('coop.beaconMark') : '') : '';
    const b = st.beacon && !st.beacon.done && !rest ? st.beacon : null, me = g.player && g.player.alive ? g.player.body : null, inside = !!(b && me && inBeacon(b, { alive: true, x: me.x, y: me.y, z: me.z }));
    return {
      wave: won ? t('coop.won') : rest ? (counting ? t('coop.ready') : t('coop.next', { n: next, s: Math.max(1, Math.ceil(st.clock)) })) : of ? t('coop.waveOf', { n: st.wave, of }) : t('coop.wave', { n: st.wave }),
      kind: won ? '' : rest ? nextKind : t('coop.w.' + st.kind), left: rest || won ? '' : t('coop.left', { n: st.left }), score: t('coop.score', { n: st.score }),
      best: D.best.wave ? t('coop.best', { n: Math.max(D.best.wave, st.wave) }) : t('coop.noBest'),
      boss: boss ? boss.ent.hp / PLAYER.hp : -1, last: st.stand > 0 ? t('coop.last', { s: Math.ceil(st.stand) }) : st.again > 0 ? t('coop.againIn', { s: Math.ceil(st.again) }) : '',
      beacon: b ? { charge: b.charge, on: b.in > 0, text: t(inside ? (b.in >= COOP.beacon.rate ? 'coop.bcnTwo' : 'coop.bcnOne') : b.in > 0 ? 'coop.bcnJoin' : 'coop.bcnGo', { p: Math.floor(b.charge * 100) }) } : null,
      won,
    };
  }

  // the leader that was up a frame ago has fallen: the moment of the wave (every page sees it by itself)
  _bossWatch(D) {
    const g = this.game, up = this._leader(D.st), was = this.bossId ? g.roster.get(this.bossId) : null;
    if (was && D.st.phase !== PHASE.over && !was.ent?.alive && (!up || up.id !== this.bossId)) this._call(D, { ev: 'boss' });
    this.bossId = up ? up.id : 0;
  }

  _leader(st) {
    for (const key of Object.keys(st.reds)) {
      if (st.reds[key] !== 'leader') continue;
      const c = this.game.roster.get(Number(key));
      if (c && c.ent && c.ent.alive) return c;
    }
    return null;
  }

  // my own card while I am down, else the bar of the friend I am lifting up
  _card(D) {
    const g = this.game, me = g.roster.local, st = D.st;
    if (!me) return null;
    const m = st.men[me.id];
    if (g.tdm?.dead) {
      if (st.again > 0) return { title: t('coop.youDown'), sub: t('coop.againIn', { s: Math.ceil(st.again) }), prog: 1 - st.again / COOP.secondChanceAfter, help: true };
      if (m && m.by) return { title: t('coop.youDown'), sub: t('coop.lifting', { name: this._name(m.by) }), prog: m.prog, help: true };
      const bot = g.roster.list.find((c) => c.team === 0 && c.kind === 'bot' && c.ent?.alive);
      return { title: t('coop.youDown'), sub: bot ? t('coop.coming', { name: this._name(bot.id) }) : t('coop.waitMate'), prog: m ? m.prog : 0 };
    }
    for (const key of Object.keys(st.men)) if (st.men[key].by === me.id && st.men[key].down) return { title: t('coop.youLift', { name: this._name(Number(key)) }), sub: '', prog: st.men[key].prog, help: true };
    return null;
  }

  // the last three seconds before a wave
  _ticks(st, counting) {
    const s = st.phase === PHASE.rest && !counting ? Math.ceil(st.clock) : 0;
    if (s !== this.tickS && s > 0 && s <= 3) sound(this.game.audio, 'tick');
    this.tickS = s;
  }

  _markers(D, dt) {
    const g = this.game, st = D.st, cam = g.camera, p = g.player && g.player.body, out = [];
    if (!cam || !p || !g.roster.local) return out;
    const myId = g.roster.localId, points = [], b = st.beacon;
    if (b && !b.done && st.phase === PHASE.fight) points.push({ x: b.x, y: b.y, z: b.z, up: BODY, label: t('coop.beaconMark'), kind: 'zone', hide: COOP.beacon.radius });
    for (const c of g.roster.list) {
      if (!c.ent || !c.ent.body) continue;
      const m = st.men[c.id];
      if (c.team === 0) {
        if (c.id !== myId && m && m.down && !c.ent.alive) points.push({ ...fallenAt(g, D, c), up: BODY, label: t('coop.liftMark', { name: this._name(c.id) }), kind: 'help' });
        else if (c.ent.alive) D.rest.delete(c.id);
        continue;
      }
      if (c.ent.alive && st.reds[c.id] === 'leader') points.push({ x: c.ent.body.x, y: c.ent.body.y, z: c.ent.body.z, up: HEAD + (kindScale('leader') > 1 ? COOP.boss.markUp : 0), label: t('coop.kind.leader'), kind: 'leader' });
    }
    this.lastT = st.phase === PHASE.fight && st.left > 0 && st.left <= COOP.markLast ? this.lastT + dt : 0;
    if (this.lastT > COOP.markAfter) for (const c of g.roster.list) {
      if (c.team === COOP.redTeam && c.ent && c.ent.alive && st.reds[c.id] !== 'leader') points.push({ x: c.ent.body.x, y: c.ent.body.y, z: c.ent.body.z, up: HEAD, label: t('coop.enemy'), kind: 'foe' });
    }
    const view = { w: window.innerWidth || 1, h: window.innerHeight || 1 }, k = Math.min(1, view.h / 720), band = { top: BAND.top * k, bottom: BAND.bottom * k };
    for (const q of points.slice(0, this.places.length)) {
      const dist = Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z);
      if (dist < (q.hide || COOP.markHide)) continue;
      _v.set(q.x, q.y + q.up, q.z).applyMatrix4(cam.matrixWorldInverse);
      const behind = _v.z > 0;
      _v.set(q.x, q.y + q.up, q.z).project(cam);
      out.push({ label: q.label, kind: q.kind, dist, place: placeMarker(_v, behind, view, 60, this.places[out.length], band) });
    }
    return out;
  }

  _call(D, e) {
    const g = this.game, me = g.roster.localId, feed = (text) => g.hudTeam?.feed({ text });
    this.calls = [...this.calls, e.ev + (e.n || e.id || '')].slice(-LOG_MAX);
    if (e.ev === 'wave') {
      const title = t('coop.wave', { n: e.n }), kind = t('coop.w.' + e.kind), boss = e.kind === 'leader' || e.kind === 'final';
      g.hud.banner(title + ' · ' + kind, t(e.beacon ? 'coop.d.beacon' : 'coop.d.' + e.kind), '', e.beacon ? 4.5 : 2.8);
      sound(g.audio, boss ? 'leader' : 'wave');
      speak(g.audio, title + '. ' + kind + (e.beacon ? '. ' + t('coop.sayBeacon') : ''));
    } else if (e.ev === 'charged') {
      g.hud.banner(t('coop.charged'), t('coop.chargedSub', { n: beaconPoints(e.n) }), '', 3);
      sound(g.audio, 'charged');
      speak(g.audio, t('coop.charged'));
      this.fx?.ring.flash(e.at);
    } else if (e.ev === 'won') {
      g._coopResupply();
      g.hud.banner(t('coop.won'), t('coop.wonSub', { n: e.n }), 'cp-won', COOP.winHold);
      sound(g.audio, 'won');
      speak(g.audio, t('coop.sayWon'));
    } else if (e.ev === 'again') {
      g.hud.banner(t('coop.again'), t('coop.againSub'), '', COOP.secondChanceAfter);
      sound(g.audio, 'up');
      speak(g.audio, t('coop.again'));
    } else if (e.ev === 'clear') {
      const best = D.best.wave > 0 && e.n === D.best.wave + 1; // the wave after the old best has been beaten: said once
      g._coopResupply();
      g.hud.banner(t('coop.clear', { n: e.n }), best ? t('coop.newBest') : t('coop.clearSub'), '', 3.2);
      sound(g.audio, best ? 'best' : 'clear');
      speak(g.audio, t('coop.sayClear', { n: e.n }));
    } else if (e.ev === 'backup') {
      g.hud.banner(t('coop.backup'), t('coop.backupSub', { n: e.n }), '', 2.6);
      sound(g.audio, 'backup');
      speak(g.audio, t('coop.backup'));
    } else if (e.ev === 'boss') {
      g.hud.banner(t('coop.bossDown'), t('coop.bossDownSub', { n: COOP.kinds.leader.points }), '', 2.6);
      sound(g.audio, 'boss');
      speak(g.audio, t('coop.bossDown'));
      g.hud.career?.note('boss');
    } else if (e.ev === 'down') {
      feed(t('coop.down', { name: this._name(e.id) }));
      sound(g.audio, 'down');
      speak(g.audio, t(e.id === me ? 'coop.sayYou' : 'coop.sayDown'));
    } else {
      feed(e.by ? t('coop.lifted', { by: this._name(e.by), name: this._name(e.id) }) : t('coop.up', { name: this._name(e.id) }));
      if (e.by && e.by === me) g.hud.career?.note('revive');
      if (e.by) g.hud.career?.note('lift'); // anyone lifted anyone: the goal for two
      sound(g.audio, 'up');
    }
  }

  debug() { return { calls: [...this.calls], markers: (this.marks || []).map((m) => ({ kind: m.kind, on: !!m.place.onScreen, dist: Math.round(m.dist) })) }; }
}
