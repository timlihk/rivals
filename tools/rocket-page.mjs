// Page-side: fire a real GOLIATH rocket (src/projectiles.js, the same spawn the launcher uses) down onto the
// ground beside a heavy object of `kind` (heavyCrate, bench, vending, cart, wreck: a car), from high enough
// above that it is armed (config.js bazooka.arm) and with nothing in its way. Returns the object's index, or
// -1 when no such object has a clear spot. `skip` takes the k-th candidate. Used by tools/mp-destruct.mjs
// and tools/rocketdmg-steps.mjs.
export const ROCKET = (kind, skip = 0, side = 1.0) => `(() => {
  const g = __game, d = g.destruct, ph = g.physics, def = g.arsenal.states.bazooka.def, V = g.camera.position.constructor;
  let k = ${skip};
  for (let i = 0; i < d.defs.length; i++) {
    const o = d.defs[i];
    if (o.kind !== '${kind}' || o.pinned || d.state.level[i]) continue;
    const b = o.box, cx = (b.minX + b.maxX) / 2, cz = (b.minZ + b.maxZ) / 2;
    for (const [ax, az] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const px = ax ? (ax > 0 ? b.maxX : b.minX) + ax * ${side} : cx, pz = az ? (az > 0 ? b.maxZ : b.minZ) + az * ${side} : cz;
      const top = b.minY + def.arm + 3, hit = {};
      if (!ph.raycast(px, top, pz, 0, -1, 0, def.arm + 4, hit)) continue;
      const y = top - hit.t;
      if (Math.abs(y - b.minY) > 0.3) continue; // a roof, an awning or the prop itself is in the way
      const my = (b.minY + b.maxY) / 2, fx = px - ax * ${side} * 0.8, fz = pz - az * ${side} * 0.8;
      if (!ph.los(px, y + 0.3, pz, fx, my, fz)) continue; // a wall between the landing spot and the prop
      if (k-- > 0) break;
      g.spawnProjectile('rocket', new V(px, top, pz), new V(0, -def.speed, 0), def, g.myId);
      return i;
    }
  }
  return -1;
})()`;
