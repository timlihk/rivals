import { SHOT } from './config_ballistics.js';
import { COMBAT as C } from './config_combat.js';
import { PLAYER } from './config.js';

// Sample the avatar at its current stance. The two midpoint probes are deliberately
// short, bounded shortcuts for game audio/pressure near a free edge.
// core: inner full-damage radius fraction (C.core for frags; 0 for linear non-frag falloff).
export function sampleBurst(physics, p, chest, body, radius, out, water, core = C.core) {
  const x = chest.x, y = chest.y, z = chest.z;
  const dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, y - p.y, dz);
  out.damage = out.pressure = out.visible = 0;
  if (d >= radius) return out;
  const horizontal = Math.hypot(dx, dz);
  const sx = horizontal ? -dz / horizontal : 1, sz = horizontal ? dx / horizontal : 0;
  const r = Number.isFinite(body?.r) ? body.r : PLAYER.radius;
  const h = Number.isFinite(body?.h) ? body.h : PLAYER.height;
  const by = Number.isFinite(body?.y) ? body.y : y - h * 0.65;
  const side = r * C.sideSample;
  const sees = (tx, ty, tz) => physics.los(p.x, p.y, p.z, tx, ty, tz);
  let fragments=0;
  const probe=(tx,ty,tz)=>{
    if (!sees(tx,ty,tz)) return 0;
    const dx=tx-p.x, dy=ty-p.y, dz=tz-p.z, len=Math.hypot(dx,dy,dz);
    const wet=len && water ? water.path(p.x,p.y,p.z,dx/len,dy/len,dz/len,len) : 0;
    fragments+=Math.max(0,1-wet/SHOT.waterRange)**2;
    return 1;
  };
  const count = probe(x,y,z) + probe(x,by + h*C.lowSample,z)
    + probe(x,by + h*C.highSample,z)
    + probe(x+side*sx,y,z+side*sz) + probe(x-side*sx,y,z-side*sz);
  const visible = count / 5;
  let aperture = visible;
  if (horizontal > C.cornerReach) {
    const my = (p.y + y) / 2;
    let openSides = 0;
    for (const sign of [-1, 1]) {
      const mx = (x + p.x) / 2 + sign*sx*C.cornerReach;
      const mz = (z + p.z) / 2 + sign*sz*C.cornerReach;
      if ((!physics.boxFree || physics.boxFree(mx,my,mz,C.probeSkin,C.probeSkin)) &&
          sees(mx,my,mz) && physics.los(mx,my,mz,x,y,z)) openSides++;
    }
    aperture = visible ? visible * (1 - C.doorLoss * (2-openSides)) : openSides ? C.edgeShare : 0;
  }
  const falloff = Math.min(1, (1 - d/radius) / (1 - core));
  out.visible = visible;
  out.pressure = aperture * falloff;
  out.damage = falloff * ((1-C.pressureShare)*fragments/5 + C.pressureShare*aperture);
  return out;
}
