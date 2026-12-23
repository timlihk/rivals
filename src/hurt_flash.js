// The red edge flash when the player is hit (#hurt, src/hud.js). Pure. Its strength follows the damage of the hit;
// a stream of small hits holds a steady edge and never builds up to a red screen. mul: the reduced-motion factor.
export const HURT_FLASH = Object.freeze({
  base: 0.14,     // opacity of the lightest hit
  perHp: 0.011,   // ... plus this much per hit point lost (34 hp: 0.51)
  stack: 0.2,     // share of the weaker of (flash showing, new hit) added on top
  cap: 0.6,       // never stronger than this, whatever comes in
  decay: 1.8,     // opacity lost per second
});

export function hurtAfterHit(now, amount, mul = 1, C = HURT_FLASH) {
  const hit = (C.base + Math.max(0, Number(amount) || 0) * C.perHp) * mul;
  return Math.min(C.cap * mul, Math.max(now, hit) + Math.min(now, hit) * C.stack);
}

export const hurtDecay = (now, dt, C = HURT_FLASH) => Math.max(0, now - dt * C.decay);
