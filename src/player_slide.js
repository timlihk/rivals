// The player's slide: crouch pressed while sprinting on the ground starts it (src/slide_math.js holds the
// rules and maths, SLIDE in src/config_move.js the numbers). While it runs the player keeps the crouch
// collider and eye height, the movement keys only steer, and the ground is followed down stepped ramps.
// Exposes on the player: sliding (bool) and slide (0..1, smoothed strength for camera / view-model effects).
import { PLAYER, NOISE, damp } from './config.js';
import { slideConfig } from './move_profile.js';
import * as S from './slide_math.js';
import { surfaceAt, slideDust, slideSound, snapDown } from './slide_fx.js';

export class SlideCtl {
  constructor(player) {
    this.p = player;
    this.s = S.createSlide();
    this.px = 0; this.py = 0; this.pz = 0;
    this.dustT = 0; this.noiseT = 0; this.side = 1; this.surface = ''; this.snd = null;
  }

  get state() { return this.s; }

  reset() {
    S.resetSlide(this.s);
    this._stopSound();
    this.p.sliding = false; this.p.slide = 0;
  }

  // before the crouch code: a crouch press while sprinting starts a slide; the keys steer a running one
  pre(input, wx, wz, len, dt) {
    const p = this.p, b = p.body, s = this.s, st = p.stamina, cfg = slideConfig(p.game);
    S.tickCooldown(s, dt);
    if (!s.active && !p.frozen && input.hit('KeyC')) {
      const ctx = { sprinting: p.sprinting, onGround: b.onGround, speed: Math.hypot(b.vx, b.vz), stamina: st.value, exhausted: st.exhausted };
      if (S.canStart(cfg, s, ctx) && st.spend(cfg.staminaCost) && S.start(cfg, s, b.vx, b.vz)) this._begin(input, cfg);
    }
    if (s.active && len > 0) S.steer(cfg, s, wx, wz, dt);
    p.sliding = s.active;
  }

  _begin(input, cfg = slideConfig(this.p.game)) {
    const p = this.p, b = p.body, s = this.s, g = p.game;
    p.crouching = true; b.h = PLAYER.crouchHeight;
    p.shake = Math.min(2.5, p.shake + cfg.shake);
    // tilt away from a sideways slide; straight ahead leans a little left
    const lateral = s.dx * Math.cos(p.yaw) - s.dz * Math.sin(p.yaw);
    this.side = lateral > 0.35 ? -1 : 1;
    this.surface = surfaceAt(g.physics, b.x, b.y, b.z, g);
    this._stopSound();
    this.snd = slideSound(g.audio, this.surface, (s.speed - cfg.endSpeed) / cfg.friction, 0, 0);
    g.noise(b.x, b.y, b.z, NOISE.slide, g.myId);
    this.noiseT = cfg.noiseEvery; this.dustT = 0;
    // on a touch screen the CROUCH tap was the trigger, not a crouch toggle: stand up after the slide
    if ((input.touch || input.crouchToggle) && input.clearCrouchToggle) input.clearCrouchToggle();
  }

  // instead of the ground movement: velocity along the slide, friction and slope on the speed
  move(dt) {
    const b = this.p.body, s = this.s, cfg = slideConfig(this.p.game);
    this.px = b.x; this.py = b.y; this.pz = b.z;
    S.step(cfg, s, dt, b.onGround);
    b.vx = s.dx * s.speed; b.vz = s.dz * s.speed;
  }

  // after the physics step: walls, ground following, grade, end conditions, effects
  post(dt) {
    const s = this.s, p = this.p, b = p.body, cfg = slideConfig(p.game);
    if (!s.active) return;
    if (b.hitWall && !S.wallContact(cfg, s, b.vx, b.vz)) { this.end('wall'); return; }
    const snapped = snapDown(p.game.physics, b, cfg.snapDown);
    if (b.onGround || snapped) S.measureGrade(cfg, s, b.y - this.py, Math.hypot(b.x - this.px, b.z - this.pz), dt);
    const why = S.endReason(cfg, s);
    if (why) { this.end(why); return; }
    this._effects(dt, cfg);
  }

  _effects(dt, cfg = slideConfig(this.p.game)) {
    const p = this.p, b = p.body, s = this.s, g = p.game, k = S.intensity(cfg, s);
    p.shake = Math.max(p.shake, cfg.rumble * k);
    this.dustT -= dt;
    if (this.dustT <= 0 && b.onGround) {
      this.dustT = cfg.dustEvery;
      this.surface = surfaceAt(g.physics, b.x, b.y, b.z, g) || this.surface;
      slideDust(g.fx, b.x, b.y, b.z, s.dx, s.dz, k, this.surface);
    }
    this.noiseT -= dt;
    if (this.noiseT <= 0) { this.noiseT = cfg.noiseEvery; g.noise(b.x, b.y, b.z, NOISE.slide, g.myId); }
  }

  // slide-jump: stands up (needs head room) and keeps part of the speed. Returns false if it cannot.
  jump() {
    const p = this.p, b = p.body, s = this.s, cfg = slideConfig(p.game);
    if (!s.active || !p.game.physics.boxFree(b.x, b.y, b.z, b.r, PLAYER.height)) return false;
    const v = S.jumpSpeed(cfg, s);
    b.vx = s.dx * v; b.vz = s.dz * v;
    p.crouching = false; b.h = PLAYER.height;
    this.end('jump');
    return true;
  }

  // ends the slide; the crouch code then keeps the crouch (key held / no head room) or stands up
  end(reason) {
    const p = this.p, s = this.s, cfg = slideConfig(p.game);
    if (!s.active) return;
    S.finish(cfg, s, reason);
    p.sliding = false;
    if (reason !== 'slow') this._stopSound();
    else this.snd = null;
    if (reason === 'wall') { p.shake = Math.min(2.5, p.shake + 0.3); p.landDipGoal = Math.max(p.landDipGoal || 0, 0.05); p.game.audio.land(4); }
  }

  // per frame: the smoothed 0..1 strength the camera and the view model read
  update(dt) {
    const s = this.s, cfg = slideConfig(this.p.game), target = s.active ? 0.4 + 0.6 * S.intensity(cfg, s) : 0;
    this.p.slide = damp(this.p.slide, target, cfg.rate, dt);
    if (this.p.slide < 1e-3 && !s.active) this.p.slide = 0;
  }

  _stopSound() { if (this.snd) { this.snd.stop(); this.snd = null; } }
}
