// Bouncing grenades: the hand-thrown frag (RULES.grenades per round) and the THUMPER 40's 40 mm rounds.
// Both share one fixed contact step (loose_contact.js) and the blast in blast.js. A 40 mm round also
// detonates on a direct hit on the opponent. owner: the thrower's combatant id; only the owner's client
// resolves hits and damage (roster.isMine, see blast.js), other copies are visual.
// LAN: the thrower sends 'nade' { p, v, k (weapon id, absent for a frag), id, s } and, when it goes off,
// 'boom' { id, p, s }; the other side flies a visual copy (keyed by s and id) that waits for that 'boom' (with a short grace
// past the fuse in case it is lost) so both players see it explode at the same spot.
import * as THREE from 'three';
import { NADE_TRAIL } from './fx_look.js';
import { hookTree } from './gi_shader.js';
import { GRENADE, EFFECTS, NET, NOISE, SPECIAL_FX } from './config.js';
import { buildGrenade, buildGrenade40 } from './models.js';
import { compileAsyncCapped } from './load_warm.js';
import { CONTACT } from './config_contacts.js';
import { ticks, contactTick, resetContact } from './loose_contact.js';
import { v2 } from './net_bot.js';
import { blast } from './blast.js';

const _prev = new THREE.Vector3(), _d = new THREE.Vector3();
const NEG_Z = new THREE.Vector3(0, 0, -1);
const NADE_GLOW = new THREE.Color(3.2, 1.6, 0.5);

export class Grenades {
  constructor(game) {
    this.game = game;
    this.list = [];
    this.nextId = 1;
  }

  // def: WEAPONS entry for a launcher round, or null for a frag. id: LAN id (remote copies use the thrower's).
  spawn(pos, vel, owner, def = null, id = 0) {
    const g = this.game, launched = !!def;
    // one shared template per round type; a clone shares geometry and materials (none are disposed)
    const tpl = this._tpl || (this._tpl = {});
    const key = launched ? 'g40' : 'frag';
    const mesh = (tpl[key] || (tpl[key] = launched ? buildGrenade40(g.MM) : buildGrenade(g.MM, true))).clone();
    mesh.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    mesh.position.copy(pos);
    g.scene.add(mesh);
    const c = def || GRENADE, mine = g.roster.isMine(owner);
    const n = {
      id: id || (mine ? this.nextId++ : 0), pos: pos.clone(), vel: vel.clone(), owner, def, mesh,
      fuse: c.fuse + (!mine && id ? GRENADE.remoteGrace : 0), trail: 0, flown: 0, bounced: false,
      spin: new THREE.Vector3(Math.random() * 8, Math.random() * 8, Math.random() * 8),
    };
    resetContact(n);
    n.rule = { gravity:c.gravity, bounce:c.restitution, slide:c.friction, sleep:CONTACT.grenadeSleep, roll:CONTACT.rollLoss };
    if (launched) {
      mesh.quaternion.setFromUnitVectors(NEG_Z, _d.copy(vel).normalize());
      // a hot glow on the round so it reads in flight against the sky and concrete
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: g.S.glow, color: NADE_GLOW, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
      glow.scale.set(SPECIAL_FX.nadeGlow * NADE_TRAIL.glow, SPECIAL_FX.nadeGlow * NADE_TRAIL.glow, 1); glow.position.z = 0.05; glow.userData.noAO = true;
      mesh.add(glow);
    }
    this.list.push(n);
    return n;
  }

  prime(entity, owner) {
    const n = this.spawn(entity.chest(_prev), _d.set(0, 0, 0), owner);
    this.hold(n, entity);
    this._send(n);
    return n;
  }

  hold(n, entity) {
    n.holder = entity;
    n.life = entity.life;
    n.mesh.visible = entity !== this.game.player;
  }

  release(n, pos, vel) {
    n.holder = null;
    n.mesh.visible = true;
    n.pos.copy(pos); n.mesh.position.copy(pos); n.vel.copy(vel);
    this._send(n);
  }

  _send(n) {
    const g = this.game;
    if (g.mp && g.roster.isMine(n.owner)) g.net.send({ t: 'nade', s: n.owner, id: n.id,
      p: v2(n.pos), v: v2(n.vel), m:g.tdm?.id ?? g.mpId, r:g.round, held: Number(!!n.holder), fuse: Math.max(0, n.fuse) });
  }

  clear() {
    for (const n of this.list) { n.holder = null; this.game.scene.remove(n.mesh); }
    this.list.length = 0;
  }

  async warm(target, deadlineMs = 1000) {
    const g = this.game, r = g?.renderer;
    if (!r || !g.scene || !g.camera) return false;
    const tpl = this._tpl || (this._tpl = {});
    tpl.frag ||= buildGrenade(g.MM, true);
    if (!tpl.g40) {
      const m40 = buildGrenade40(g.MM);
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: g.S?.glow || null, color: NADE_GLOW, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
      glow.scale.set(SPECIAL_FX.nadeGlow * NADE_TRAIL.glow, SPECIAL_FX.nadeGlow * NADE_TRAIL.glow, 1); glow.position.z = 0.05; glow.userData.noAO = true;
      m40.add(glow);
      tpl.g40 = m40;
    }
    const tmp = new THREE.Group();
    if (typeof g.camera.getWorldDirection === 'function') {
      g.camera.getWorldDirection(_d);
      tmp.position.copy(g.camera.position).addScaledVector(_d, 1.5);
    }
    tmp.scale.setScalar(1e-4);
    tmp.userData.noAO = true;
    tmp.add(tpl.frag.clone(), tpl.g40.clone());
    tmp.traverse(o => { if (o.isMesh || o.isSprite) { o.frustumCulled = false; if (o.isMesh) o.castShadow = true; } });
    if (g.gi) hookTree(tmp);
    g.scene.add(tmp);
    const prev = r.getRenderTarget();
    try {
      await compileAsyncCapped(r, tmp, g.camera, target, deadlineMs, g.scene);
      if (target) { r.setRenderTarget(target); r.render(g.scene, g.camera); }
      return true;
    } catch { return false; }
    finally { r.setRenderTarget(prev); g.scene.remove(tmp); }
  }

  // another player's grenade (thrower s) went off on their screen
  boom(s, id, p, quiet = false, frag = false) {
    const i = this.list.findIndex((n) => n.owner === s && n.id === id && !this.game.roster.isMine(s));
    if (i < 0) {
      // A late joiner can receive the burst without its launch. Its only local job is presentation.
      if (frag && !quiet && !this.game.roster.isMine(s)) this._burst(_prev.fromArray(p), s, null, false);
      return;
    }
    const n = this.list[i];
    n.pos.set(p[0], p[1], p[2]);
    this._detonate(i, quiet);
  }

  update(dt) {
    for (let i = this.list.length - 1; i >= 0; i--) if (this._tick(this.list[i], dt)) this._expire(i);
  }

  // fly one grenade on its own for t s (a remote copy catching up with the thrower's real one)
  advance(n, t) {
    for (let left = t; left > 1e-4; left -= NET.ffStep) {
      if (this._tick(n, Math.min(NET.ffStep, left))) { const i = this.list.indexOf(n); if (i >= 0) this._expire(i); return; }
    }
  }

  // one step of one grenade; true when it must go off now
  _tick(n, dt) {
    if (n.holder) {
      const e = n.holder;
      if (e.alive && e.life === n.life) e.chest(n.pos);
      else if (this.game.roster.isMine(n.owner)) this.release(n, n.pos, _d.set(0,0,0));
      n.mesh.position.copy(n.pos);
    }
    const remaining = Math.max(0, n.fuse);
    n.fuse -= dt;
    if (!n.holder) for (let steps=ticks(n, Math.min(dt, remaining)); steps>0; steps--)
      if (this._step(n, CONTACT.step)) return true;
    if (n.fuse <= 1e-9) return true;
    return false;
  }

  _step(n, dt) {
    const g = this.game;
    _prev.copy(n.pos);
    contactTick(n, n.contacts || g.fx.contacts, n.pos, n.vel, CONTACT.grenadeRadius, n.rule);
    const direct = n.def && !n.bounced && this._direct(n);
    if (n.splash) {
      _d.set(n.splashX, n.splashY + CONTACT.grenadeRadius, n.splashZ);
      if (!direct || _d.distanceToSquared(_prev) <= n.pos.distanceToSquared(_prev))
        g.fx.impact(_d.setY(n.splashY), 0,1,0, 'water');
    }
    const impact = n.speed;
    if (n.still) n.spin.set(0,0,0);
    else if (n.contact) {
      n.spin.multiplyScalar(n.spinKeep);
      n.spin.x += n.vel.z * (1 - n.spinKeep) / CONTACT.grenadeRadius;
      n.spin.z -= n.vel.x * (1 - n.spinKeep) / CONTACT.grenadeRadius;
    }
    if (direct) return true;
    if (n.contact) n.bounced = true;
    if (impact > 2) {
      g.audio.bounce(g.distTo(n.pos.x, n.pos.z), g.panTo(n.pos.x, n.pos.z));
      g.noise(n.pos.x, n.pos.y, n.pos.z, NOISE.bounce, n.owner);
    }
    this._visual(n, dt);
    return false;
  }

  // a 40 mm round still in its first flight touching one of its owner's targets (owner's client only)
  _direct(n) {
    const g = this.game, len = _d.subVectors(n.pos, _prev).length();
    if (len < 1e-6 || !g.roster.isMine(n.owner)) return false;
    _d.multiplyScalar(1 / len);
    const h = g.roster.rayHit(n.owner, _prev.x, _prev.y, _prev.z, _d.x, _d.y, _d.z, len + 0.1);
    if (!h) return false;
    n.pos.copy(h.point);
    return true;
  }

  _visual(n, dt) {
    const m = n.mesh, fx = this.game.fx;
    m.position.copy(n.pos);
    if (n.def && !n.bounced) {
      m.quaternion.setFromUnitVectors(NEG_Z, _d.copy(n.vel).normalize());
      n.trail -= dt; n.flown += dt;
      if (n.trail <= 0) {
        n.trail = EFFECTS.nadeTrail;
        // a 40 mm round burns nothing in flight: no glow, only the thin grey thread of propellant gas it drags out of the tube
        const T = NADE_TRAIL, k = Math.max(0, 1 - n.flown / T.fade);
        if (k > 0) fx.spawn({ pos: n.pos, vel: _d.set((Math.random() - 0.5) * 0.3, 0.15, (Math.random() - 0.5) * 0.3), life: T.life, size0: T.size[0], size1: T.size[1], color: this._smoke || (this._smoke = new THREE.Color(...T.tone)), alpha: T.alpha * k, drag: 2, map: fx.S.smoke });
      }
    } else { m.rotation.x += n.spin.x * dt; m.rotation.y += n.spin.y * dt; m.rotation.z += n.spin.z * dt; }
  }

  _expire(i) {
    const n = this.list[i];
    this._detonate(i, !n.def && !this.game.roster.isMine(n.owner));
  }

  _detonate(i, quiet = false) {
    const g = this.game, n = this.list[i];
    g.scene.remove(n.mesh);
    this.list.splice(i, 1);
    const inHand = !!n.holder;
    n.holder = null;
    if (n.after) n.after(n.pos); // a drone grenade (src/dronebomb_play.js): drones in the burst, the copy's burst point
    if (quiet) return;
    if (g.mp && n.id && g.roster.isMine(n.owner)) g.net.send({ t: 'boom', id: n.id, s: n.owner, p: v2(n.pos),
      frag: !n.def || undefined, m: g.tdm?.id ?? g.mpId, r: g.round });
    this._burst(n.pos, n.owner, n.def, inHand, n.tag);
  }

  _burst(pos, owner, d, inHand, tag) {
    blast(this.game, pos, {
      radius: d ? d.radius : GRENADE.radius, dmg: d ? d.dmg : GRENADE.dmg, owner,
      weapon: d ? d.id : tag || 'grenade', selfMul: d ? d.selfMul : inHand ? 1 : GRENADE.selfMul, frag: !d, big: false,
    });
  }
}
