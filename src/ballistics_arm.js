// Explosive arming (pure: no THREE, no DOM). A rocket that has not travelled `def.arm` metres from the
// muzzle has not armed yet: it still hurts what it hits, but it does not go off (src/projectiles.js).
// Every other launcher leaves its arming distance out of its config, so `arm` missing means "always armed".

// true when the round has flown far enough to detonate
export function isArmed(travel, def) {
  return !(def && def.arm > 0) || travel >= def.arm;
}

// damage of an unarmed round that hits a body (no blast, no falloff)
export function impactDamage(def) {
  return def && Number.isFinite(def.armDmg) ? def.armDmg : 0;
}
