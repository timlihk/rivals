// Ray vs a soldier's bone-attached hit volumes (from bot.js). Returns { t, zone, point } or null.
import { length3 } from './bot_math.js';
import * as THREE from 'three';

const _inv = new THREE.Matrix4(), _lo = new THREE.Vector3(), _ld = new THREE.Vector3(), _lp = new THREE.Vector3();
const _o = [0, 0, 0], _d = [0, 0, 0], _mn = [0, 0, 0], _mx = [0, 0, 0];

function rayBox(ox, oy, oz, dx, dy, dz, x0, y0, z0, x1, y1, z1) {
  let tmin = 0, tmax = 1e9;
  _o[0] = ox; _o[1] = oy; _o[2] = oz; _d[0] = dx; _d[1] = dy; _d[2] = dz;
  _mn[0] = x0; _mn[1] = y0; _mn[2] = z0; _mx[0] = x1; _mx[1] = y1; _mx[2] = z1;
  for (let i = 0; i < 3; i++) {
    if (Math.abs(_d[i]) < 1e-9) { if (_o[i] < _mn[i] || _o[i] > _mx[i]) return -1; continue; }
    let t1 = (_mn[i] - _o[i]) / _d[i], t2 = (_mx[i] - _o[i]) / _d[i];
    if (t1 > t2) { const t = t1; t1 = t2; t2 = t; }
    if (t1 > tmin) tmin = t1;
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return -1;
  }
  return tmin;
}

export function raycastSoldier(bot, ox, oy, oz, dx, dy, dz, maxT, out) {
  if (!bot.alive) return null;
  const b = bot.body;
  const cx = b.x - ox, cy = b.y + 0.95 - oy, cz = b.z - oz;
  const along = cx * dx + cy * dy + cz * dz;
  if (along < -1.3 || along > maxT + 1.3) return null;
  const perp2 = cx * cx + cy * cy + cz * cz - along * along;
  if (perp2 > 1.3 * 1.3) return null;
  let best = maxT, zone = null;
  for (const part of bot.model.parts) {
    _inv.copy(part.matrixWorld).invert();
    _lo.set(ox, oy, oz).applyMatrix4(_inv);
    _ld.set(dx, dy, dz).transformDirection(_inv);
    const bb = part.geometry.boundingBox;
    const t = rayBox(_lo.x, _lo.y, _lo.z, _ld.x, _ld.y, _ld.z, bb.min.x, bb.min.y, bb.min.z, bb.max.x, bb.max.y, bb.max.z);
    if (t < 0) continue;
    _lp.copy(_lo).addScaledVector(_ld, t).applyMatrix4(part.matrixWorld);
    const dist = length3(_lp.x - ox, _lp.y - oy, _lp.z - oz);
    if (dist < best) { best = dist; zone = part.userData.zone; }
  }
  if (!zone) return null;
  const h = out || { point: new THREE.Vector3() };
  h.t = best; h.zone = zone; h.point.set(ox + dx * best, oy + dy * best, oz + dz * best);
  return h;
}
