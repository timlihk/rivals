// Animation level of detail for the soldiers, done from bot.js without touching the
// soldier files: a soldier more than AI_TEAM.lodDist m from the camera and outside its view updates its model
// every other frame with the summed time step (its hit volumes then lag a frame, which is acceptable).
//   ViewLod: update(camera) once per frame (bot_squad.js), far(x, y, z) -> true when out of view and far
//   animDt(bot, dt, lod) -> the time step to animate the model with this frame, or -1 to skip it
import * as THREE from 'three';
import { AI_TEAM as T } from './config_bot_team.js';

const _m = new THREE.Matrix4(), _s = new THREE.Sphere();

export class ViewLod {
  constructor() { this.frustum = new THREE.Frustum(); this.ok = false; this.x = 0; this.y = 0; this.z = 0; }

  update(camera) {
    this.ok = !!(camera && camera.projectionMatrix && camera.matrixWorldInverse);
    if (!this.ok) return;
    _m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(_m);
    const e = camera.matrixWorld.elements;
    this.x = e[12]; this.y = e[13]; this.z = e[14];
  }

  mobileInterval(x, y, z) {
    const dx = x-this.x, dy = y-this.y, dz = z-this.z;
    if (!this.ok || dx*dx+dy*dy+dz*dz < T.mobileNear*T.mobileNear) return 0;
    _s.center.set(x,y,z); _s.radius = T.lodRadius;
    return 1 / (this.frustum.intersectsSphere(_s) ? T.mobileMidHz : T.mobileHiddenHz);
  }

  far(x, y, z) {
    if (!this.ok) return false;
    const dx = x - this.x, dy = y - this.y, dz = z - this.z;
    if (dx * dx + dy * dy + dz * dz < T.lodDist * T.lodDist) return false;
    _s.center.set(x, y, z); _s.radius = T.lodRadius;
    return !this.frustum.intersectsSphere(_s);
  }
}

export function animDt(bot, dt, lod) {
  bot.animAcc = (bot.animAcc || 0) + dt;
  const b = bot.body;
  const mobile = bot.game?.tdm && (bot.game.qualityLevel === 'low' || bot.game.qualityLevel === 'tablet');
  if (mobile && lod?.mobileInterval && dt > 0) {
    if (bot.animAcc < lod.mobileInterval(b.x,b.y + 0.9,b.z)) return -1;
  } else if (lod && dt > 0 && lod.far(b.x, b.y + 0.9, b.z) && (bot.animSkip = !bot.animSkip)) return -1;
  const out = bot.animAcc;
  bot.animAcc = 0;
  return out;
}
