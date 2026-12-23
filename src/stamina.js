import { breathMeter, createSway, swayStep } from './aim_optics.js';

// Pure stamina + breath model (no THREE / DOM). Sprinting and jumping spend stamina, which comes back
// after a short rest. Running dry locks sprint until it has recovered to cfg.recoverTo.
//
// Holding breath has ONE timer and it is not here: the aim_optics breath machine (swayStep) decides how long a
// hold lasts, how far it steadies the sway and when the aim is exhausted, and breathMeter() reports the budget
// the HUD shows. This file only spends the stamina that machine asks for (cfg.breathCost / cfg.breathDrain,
// derived from OPTICS.breath in src/config.js), so the meter, the sway and the exhaustion penalty agree.

export class Stamina {
  constructor(cfg) { this.cfg = cfg; this.reset(); }

  reset() {
    this.value = this.cfg.max;
    this.exhausted = false;
    this.rest = 0;          // s since stamina was last spent
    this.sway = createSway();
    this.swayInput = {};
    this.breathMeter = { value: 1, state: 'ready', recoverT: 0 }; // filled by breathMeter (no per-frame alloc)
  }

  get holding() { return this.sway.breath === 'holding'; }
  get exhale() { return this.sway.recoverT; }
  // the breath budget the HUD shows: same state the sway reduction and the exhaustion penalty read
  get breath() { return breathMeter(this.sway, this.breathMeter); }

  get frac() { return this.value / this.cfg.max; }
  canSprint() { return !this.exhausted && this.value > 0; }

  _spend(n) {
    this.value = Math.max(0, this.value - n);
    this.rest = 0;
    if (this.value <= 0) this.exhausted = true;
  }

  // Spend a fixed cost (a slide). Returns false, spending nothing, when there is not enough left.
  spend(n) {
    if (this.exhausted || this.value < n) return false;
    this._spend(n);
    return true;
  }

  // Spend a jump. Returns false when there was not enough left for a full jump.
  jump() {
    const full = this.value >= this.cfg.jumpCost;
    this._spend(this.cfg.jumpCost);
    return full;
  }

  // Per frame. state: { sprinting, wantBreath } (wantBreath = hold-breath key while aimed).
  update(dt, sprinting, wantBreath, stance = 'stand', speed = 0, touch = false) {
    const c = this.cfg;
    const held = this.holding, input = this.swayInput;
    input.stamina = this.frac; input.stance = stance; input.speed = speed; input.touch = touch;
    input.holdBreath = wantBreath;
    input.canStart = this.value > c.breathCost;
    swayStep(this.sway, input, dt, this.sway);
    if (!held && this.holding) this._spend(c.breathCost);
    if (sprinting) this._spend(c.sprintDrain * dt);
    if (this.holding) this._spend(c.breathDrain * dt);
    if (!sprinting && !this.holding) {
      this.rest += dt;
      if (this.rest >= c.regenDelay) this.value = Math.min(c.max, this.value + c.regen * dt);
    }
    if (this.exhausted && this.value >= c.recoverTo) this.exhausted = false;
    return this;
  }
}
