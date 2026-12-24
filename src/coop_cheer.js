// The end of a won mission: fireworks over the field while the team cheers. One Points object,
// a fixed pool, one small drawn dot as its texture; it costs nothing until the mission is won. The dots are plain
// colour, not added light: a daylight sky would wash added light out to nothing.
import * as THREE from 'three';

const BURSTS = 10, PER = 72, GAP = 0.34, LIFE = 1.9, SPEED = [5, 10], G = 3, DRAG = 0.9; // -, -, s, s, m/s, m/s^2, 1/s
const AHEAD = [26, 46], UP = [8, 17], SIDE = 0.95, FRONT = 0.7, SIZE = 1.7;            // m, m, rad, share in front, m

function dot() {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, '#fff'); g.addColorStop(0.35, '#fff'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}
const COLORS = [0xffd060, 0x58d0ff, 0xff6b9a, 0x8dff8a, 0xffffff, 0xc59bff];

export class Cheer {
  constructor(scene) {
    const n = BURSTS * PER;
    this.scene = scene; this.on = false; this.t = 0; this.next = 0; this.slot = 0;
    this.pos = new Float32Array(n * 3); this.col = new Float32Array(n * 4); this.vel = new Float32Array(n * 3);
    this.base = new Float32Array(n * 3); this.born = new Float32Array(BURSTS).fill(-1e9);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.col, 4));
    this.points = new THREE.Points(geo, new THREE.PointsMaterial({ size: SIZE, map: dot(), vertexColors: true, transparent: true, depthWrite: false, toneMapped: false, fog: false }));
    this.points.frustumCulled = false; this.points.visible = false; this.points.renderOrder = 4;
    scene.add(this.points);
  }

  start() { this.on = true; this.next = 0; this.points.visible = true; }
  stop() { this.on = false; this.points.visible = false; this.born.fill(-1e9); this.col.fill(0); this.points.geometry.attributes.color.needsUpdate = true; }

  _burst(cam, rnd) {
    const i = this.slot, o = i * PER * 3, c = new THREE.Color(COLORS[Math.floor(rnd() * COLORS.length)]);
    // most of them where the player looks, the rest all around
    const yaw = Math.atan2(-cam.matrixWorld.elements[8], -cam.matrixWorld.elements[10]) + (rnd() - 0.5) * 2 * (rnd() < FRONT ? SIDE : Math.PI);
    const d = AHEAD[0] + rnd() * (AHEAD[1] - AHEAD[0]), x = cam.position.x + Math.sin(yaw) * d, z = cam.position.z + Math.cos(yaw) * d, y = cam.position.y + UP[0] + rnd() * (UP[1] - UP[0]);
    for (let k = 0; k < PER; k++) {
      const a = rnd() * Math.PI * 2, u = rnd() * 2 - 1, s = Math.sqrt(1 - u * u), v = SPEED[0] + rnd() * (SPEED[1] - SPEED[0]), q = o + k * 3;
      this.pos[q] = x; this.pos[q + 1] = y; this.pos[q + 2] = z;
      this.vel[q] = Math.cos(a) * s * v; this.vel[q + 1] = u * v; this.vel[q + 2] = Math.sin(a) * s * v;
      this.base[q] = c.r; this.base[q + 1] = c.g; this.base[q + 2] = c.b;
    }
    this.born[i] = this.t; this.slot = (i + 1) % BURSTS;
  }

  // -> true when a new one went up in this step (the view gives it a sound)
  update(dt, cam, rnd = Math.random) {
    if (!this.on || !cam) return false;
    this.t += dt; this.next -= dt;
    const fresh = this.next <= 0;
    if (fresh) { this.next = GAP * (0.6 + rnd() * 0.8); this._burst(cam, rnd); }
    const drag = Math.exp(-DRAG * dt);
    for (let i = 0; i < BURSTS; i++) {
      const age = this.t - this.born[i], f = age < LIFE ? Math.min(1, 2.2 * (1 - age / LIFE)) : 0, o = i * PER * 3;
      for (let q = o; q < o + PER * 3; q += 3) {
        if (f > 0) {
          this.vel[q] *= drag; this.vel[q + 1] = this.vel[q + 1] * drag - G * dt; this.vel[q + 2] *= drag;
          this.pos[q] += this.vel[q] * dt; this.pos[q + 1] += this.vel[q + 1] * dt; this.pos[q + 2] += this.vel[q + 2] * dt;
        }
        const a = (q / 3) * 4;
        this.col[a] = this.base[q]; this.col[a + 1] = this.base[q + 1]; this.col[a + 2] = this.base[q + 2]; this.col[a + 3] = f;
      }
    }
    this.points.geometry.attributes.position.needsUpdate = true; this.points.geometry.attributes.color.needsUpdate = true;
    return fresh;
  }
}
