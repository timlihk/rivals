// The kill replay's effects: the recorded shots and blasts played again through the normal
// effects (src/fx.js: muzzle flash, smoke, tracer, explosion) and the grenades and rockets in flight drawn as
// glows. Everything goes through the live effect pools and materials, which the match warm-up already
// compiled, as the replay's own effects (src/killcam_quiet.js: the live fight's effects are dropped meanwhile,
// the replay's sounds go to the UI bus). The recorder is muted meanwhile, so a replayed shot is never recorded again.
import * as THREE from 'three';
import { KILLCAM } from './config_killcam.js';
import { evField, EVF, EV_SHOT, EV_BLAST } from './killcam_ring.js';
import { bigExplosion } from './fx_heavy.js';

const ITEM_COLOR = new THREE.Color(3.0, 1.7, 0.6);

export class KillcamFx {
  constructor(game, rec, quiet, cfg = KILLCAM) {
    this.g = game; this.rec = rec; this.quiet = quiet; this.cfg = cfg; this.killer = 0; this.cam = null;
    this._m = new THREE.Vector3(); this._d = new THREE.Vector3(); this._e = new THREE.Vector3(); this._p = new THREE.Vector3();
    this._hit = {};
    this._shot = { id: cfg.fxId, weapon: '', muzzle: this._m, dir: this._d, vx: 0, vz: 0 };
    this._glow = { pos: this._p, vel: null, life: cfg.itemGlowLife, size0: cfg.itemGlow, size1: cfg.itemGlow * 0.6, color: ITEM_COLOR, additive: true, map: null };
    this._event = (r, k) => this._play(r, k);
    this._item = (x, y, z) => this._drawItem(x, y, z);
    this._evR = null; this._t0 = 0; this._t1 = 0;
    this._runEvents = () => this._each(this._evR, this._t0, this._t1);
    this._runItems = () => this._itemsAt(this._evR, this._t0, this._itemsFn);
    this._gun = ''; this._boomDist = 0; this._itemsFn = null;
    this._gunSound = () => this.g.audio.gunshot(this._gun, 0, 0, null);
    this._boomSound = () => this.g.audio.explosion(this._boomDist, 0, null, false);
  }

  // plays every event with t0 < t <= t1 (absolute recorded times); killer: whose shots are heard; cam: the eye
  events(ring, t0, t1, killer, cam) {
    this.killer = killer; this.cam = cam;
    this.rec.muted = true;
    this._evR = ring; this._t0 = t0; this._t1 = t1;
    try { this.quiet.own(this._runEvents); } finally { this.rec.muted = false; }
  }

  _each(ring, t0, t1) {
    for (let n = ring.evCount - 1; n >= 0; n--) {
      const k = (ring.evHead - n + ring.nEvents * 2) % ring.nEvents, t = evField(ring, k, EVF.t);
      if (t > t0 && t <= t1) this._event(ring, k);
    }
  }

  _play(r, k) {
    const g = this.g, type = evField(r, k, EVF.type);
    this._m.set(evField(r, k, EVF.x), evField(r, k, EVF.y), evField(r, k, EVF.z));
    if (type === EV_SHOT) this._replayShot(r, k);
    else if (type === EV_BLAST && g.fx) {
      if (evField(r, k, EVF.code)) bigExplosion(g.fx, this._m); else g.fx.explosion(this._m);
      const dist = this.cam ? this.cam.distanceTo(this._m) : 0;
      if (this.cfg.sound && g.audio && g.audio.explosion) { this._boomDist = dist; this.quiet.sound(this._boomSound); }
    }
  }

  _replayShot(r, k) {
    const g = this.g, cfg = this.cfg, m = this._m, d = this._d, weapon = this.rec.gunIds[evField(r, k, EVF.code)] || 'ar';
    d.set(evField(r, k, EVF.dx), evField(r, k, EVF.dy), evField(r, k, EVF.dz));
    if (!(d.lengthSq() > 0.5)) return;
    this._shot.weapon = weapon;
    if (g.fx) g.fx.shot(this._shot);
    const hit = g.physics && g.physics.raycast(m.x, m.y, m.z, d.x, d.y, d.z, cfg.maxShotRange, this._hit);
    this._e.copy(m).addScaledVector(d, hit ? this._hit.t : cfg.maxShotRange);
    if (g.fx) g.fx.tracer(m, this._e, cfg.tracerWidth, cfg.tracerLife);
    const owner = evField(r, k, EVF.owner);
    if (cfg.sound && owner === this.killer && g.audio && g.audio.gunshot) { this._gun = weapon; this.quiet.sound(this._gunSound); }
  }

  // the projectiles of the recorded sample nearest t (absolute), as glows
  items(ring, t, itemsAt) {
    if (!this.g.fx || !this.g.fx.S) return;
    this._glow.map = this.g.fx.S.glow;
    this._evR = ring; this._t0 = t; this._itemsFn = itemsAt;
    this.quiet.own(this._runItems);
  }

  _itemsAt(ring, t, itemsAt) { itemsAt(ring, t, this._item); }

  _drawItem(x, y, z) {
    this._p.set(x, y, z);
    this.g.fx.spawn(this._glow);
  }
}
