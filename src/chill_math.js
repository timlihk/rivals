// Freeze ray chill (pure: no THREE / DOM). Each hit adds c.perHit up to c.cap; after c.hold s with no new
// hit the chill thaws at c.decay per s. The victim keeps (1 - chill) of their movement speed and
// (1 - chill * c.turnShare) of their turn speed, so even at the cap they can still move and aim.
export class ChillState {
  constructor(c) { this.c = c; this.reset(); }

  reset() { this.chill = 0; this.holdT = 0; }

  hit(n = 1) {
    this.chill = Math.min(this.c.cap, this.chill + this.c.perHit * n);
    this.holdT = this.c.hold;
  }

  update(dt) {
    if (this.holdT > 0) { this.holdT -= dt; return; }
    if (this.chill > 0) this.chill = Math.max(0, this.chill - this.c.decay * dt);
  }

  get active() { return this.chill > 0; }
  // 0..1 share of the cap, for screen effects and the icy tint
  get level() { return this.c.cap > 0 ? this.chill / this.c.cap : 0; }
  moveMul() { return 1 - this.chill; }
  turnMul() { return 1 - this.chill * this.c.turnShare; }
}

// Longest time (s) the chill can last after the final hit, from the cap.
export function chillDuration(c) {
  return c.hold + c.cap / c.decay;
}
