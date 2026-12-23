// Barrel spin of a rotary gun (pure: no THREE / DOM). Shared by the player and the bot.
// spin runs 0..1: it rises over def.spinUp seconds while the trigger or aim is held and falls over
// def.spinDown seconds once released. The gun only fires at full speed; while the barrels turn the
// carrier is slowed (def.spinMoveMul) and cannot sprint.

export class SpinState {
  constructor(def) { this.def = def; this.spin = 0; this.angle = 0; }

  reset() { this.spin = 0; this.angle = 0; }

  // advance by dt; want = trigger / aim held. Returns the new spin.
  update(dt, want) {
    const d = this.def;
    if (want) this.spin = Math.min(1, this.spin + dt / d.spinUp);
    else this.spin = Math.max(0, this.spin - dt / d.spinDown);
    // one barrel per shot: at full speed the cluster turns once every spinBarrels shots
    this.angle = (this.angle + this.spin * (Math.PI * 2) / ((d.spinBarrels || 6) * d.interval) * dt) % (Math.PI * 2);
    return this.spin;
  }

  get ready() { return this.spin >= 1; }

  // movement speed multiplier: eases in over the first half of the spin-up
  moveMul() {
    const d = this.def;
    return 1 + ((d.spinMoveMul ?? 1) - 1) * Math.min(1, this.spin * 2);
  }
}
