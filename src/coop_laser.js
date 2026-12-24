// A marksman gives itself away: a thin red line runs from its rifle to wherever it aims, and
// its sight glints, the brighter the more it points at you. With its slow first shot (COOP.marks) that is a warning
// a player can read: the red light is on me, step behind something. Every page draws it from what it already knows
// of the soldier (place, facing), so nothing is added to the wire.
//   aimDir(yaw, pitch) -> [x, y, z]     glintOf(dir, toEye, dist) -> 0..1 how much it points at the eye
import * as THREE from 'three';
import { COOP } from './config_coop.js';

const M = COOP.marks;
export const aimDir = (yaw, pitch) => { const c = Math.cos(pitch); return [-Math.sin(yaw) * c, Math.sin(pitch), -Math.cos(yaw) * c]; };
// 1 when the line passes within M.glintNear m of the eye, falling to 0 at M.glintFar m
export function glintOf(dir, toEye) {
  const along = dir[0] * toEye[0] + dir[1] * toEye[1] + dir[2] * toEye[2];
  if (!(along > 0)) return 0;
  const off = Math.hypot(toEye[0] - dir[0] * along, toEye[1] - dir[1] * along, toEye[2] - dir[2] * along);
  return Math.min(1, Math.max(0, (M.glintFar - off) / (M.glintFar - M.glintNear)));
}

const mat = (opacity) => new THREE.MeshBasicMaterial({ color: M.color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false });
const _hit = { t: 0 }, _q = new THREE.Quaternion(), _z = new THREE.Vector3(0, 0, 1), _d = new THREE.Vector3();

export class Lasers {
  constructor(scene, n) {
    this.root = new THREE.Group(); scene.add(this.root);
    const line = new THREE.BoxGeometry(1, 1, 1).translate(0, 0, 0.5), dot = new THREE.OctahedronGeometry(1, 1);
    this.items = Array.from({ length: n }, () => {
      const beam = new THREE.Mesh(line, mat(M.lineAlpha)), glint = new THREE.Mesh(dot, mat(1));
      beam.visible = glint.visible = false; beam.frustumCulled = glint.frustumCulled = false; beam.renderOrder = glint.renderOrder = 3;
      this.root.add(beam, glint);
      return { beam, glint };
    });
  }

  // list: [{ x, y, z (the eye), yaw, pitch }]; eye: the camera's place
  sync(list, physics, eye, time) {
    this.items.forEach((it, i) => {
      const m = list[i];
      it.beam.visible = it.glint.visible = !!m;
      if (!m) return;
      const d = aimDir(m.yaw, m.pitch), ox = m.x + d[0] * M.muzzle, oy = m.y + d[1] * M.muzzle, oz = m.z + d[2] * M.muzzle;
      const len = physics && physics.raycast(ox, oy, oz, d[0], d[1], d[2], M.reach, _hit) ? _hit.t : M.reach;
      const toEye = [eye.x - ox, eye.y - oy, eye.z - oz], dist = Math.hypot(toEye[0], toEye[1], toEye[2]), g = glintOf(d, toEye);
      const w = M.width * (1 + dist * M.widen); // a little wider far away, so it does not break into dots
      it.beam.position.set(ox, oy, oz);
      it.beam.quaternion.copy(_q.setFromUnitVectors(_z, _d.set(d[0], d[1], d[2])));
      it.beam.scale.set(w, w, Math.max(0.1, len));
      it.beam.material.opacity = M.lineAlpha * (0.6 + 0.4 * g);
      const s = (M.glint[0] + (M.glint[1] - M.glint[0]) * g) * Math.max(1, dist / M.glintRef) * (g > 0.5 ? 0.8 + 0.2 * Math.sin(time * 30) : 1);
      it.glint.position.set(ox, oy, oz); it.glint.scale.setScalar(s); it.glint.material.opacity = 0.35 + 0.65 * g;
    });
  }

  hide() { for (const it of this.items) it.beam.visible = it.glint.visible = false; }
}
