// Opt-in world-space overlay. One pair of draw buffers, reused for the last local round.
import * as THREE from 'three';
import { SHOT } from './config_ballistics.js';

function buffer(scene, count, dots) {
  const geo = new THREE.BufferGeometry();
  const pos = new THREE.Float32BufferAttribute(new Float32Array(count * 3), 3);
  pos.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position', pos);
  const rgb = new THREE.Float32BufferAttribute(new Float32Array(count * 3), 3);
  geo.setAttribute('color', rgb);
  const opts = { vertexColors: true, depthTest: false, depthWrite: false, toneMapped: false };
  const obj = dots ? new THREE.Points(geo, new THREE.PointsMaterial({ ...opts, size: 9, sizeAttenuation: false }))
    : new THREE.LineSegments(geo, new THREE.LineBasicMaterial(opts));
  obj.renderOrder = dots ? 1001 : 1000; obj.frustumCulled = false;
  geo.setDrawRange(0, 0); scene.add(obj);
  return { pos, rgb, geo, count, n: 0 };
}

function append(buf, x, y, z, color) {
  if (buf.n >= buf.count) return;
  buf.pos.setXYZ(buf.n, x, y, z);
  buf.rgb.setXYZ(buf.n++, color.r, color.g, color.b);
  buf.pos.needsUpdate = buf.rgb.needsUpdate = true;
  buf.geo.setDrawRange(0, buf.n);
}
const path = new THREE.Color(0x64e7ff), entry = new THREE.Color(0xffaa35), exit = new THREE.Color(0x59ffa6);

export class FlightDebug {
  constructor(game) {
    this.lines = buffer(game.scene, SHOT.debugSegments * 2, false);
    this.marks = buffer(game.scene, SHOT.debugMarks, true);
    const legend = document.createElement('div');
    legend.style.cssText = 'position:fixed;left:50%;top:12%;transform:translateX(-50%);padding:6px 10px;background:#071016d9;color:#fff;font:600 12px system-ui;pointer-events:none;z-index:20;white-space:nowrap';
    legend.innerHTML = 'Ballistics &nbsp; <span style="color:#64e7ff">━ Flight</span> &nbsp; <span style="color:#ffaa35">■ Entry</span> &nbsp; <span style="color:#59ffa6">■ Exit</span>';
    document.body.appendChild(legend);
  }
  reset() {
    this.round = null;
    this.lines.n = this.marks.n = 0;
    this.lines.geo.setDrawRange(0, 0); this.marks.geo.setDrawRange(0, 0);
  }
  start(b) { this.reset(); this.round = b; }
  segment(b, x, y, z) {
    if (this.round !== b) return;
    append(this.lines, x, y, z, path); append(this.lines, b.x, b.y, b.z, path);
  }
  mark(b, far) { if (this.round === b) append(this.marks, b.x, b.y, b.z, far ? exit : entry); }
}
