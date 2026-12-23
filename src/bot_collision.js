// Movement only needs the colliders within the footprint swept this frame. Keep the original
// collider order and Physics resolver. Sight and long ballistic rays still use the whole world.
import { Physics } from './physics.js';
import { BOT_TUNING as T } from './bot_hooks.js';

export function movementPhysics(bot, dt) {
  const g = bot.game, phys = g.physics, b = bot.body;
  if (!(phys instanceof Physics)) return phys;
  const view = bot.moveView ||= new Physics([]);
  view.flights = phys.flights;
  const reach = b.r + Math.max(Math.abs(b.vx), Math.abs(b.vz))*dt;
  const version = g.destruct?.epoch || 0;
  if (view.world === phys && view.count === phys.solids.length && view.version === version &&
      Math.abs(b.x-view.x)+reach <= view.radius && Math.abs(b.z-view.z)+reach <= view.radius) return view;
  view.world = phys; view.count = phys.solids.length; view.version = version;
  view.x = b.x; view.z = b.z; view.radius = T.moveMargin + reach;
  const r = view.radius, near = view.solids;
  let n = 0;
  for (let i=0; i<phys.solids.length; i++) {
    const c = phys.solids[i];
    if (c.maxX >= b.x-r && c.minX <= b.x+r && c.maxZ >= b.z-r && c.minZ <= b.z+r) near[n++] = c;
  }
  near.length = n;
  return view;
}
