// The beacon of Survive together in the world: a ring on the ground, a low wall of light, a
// faint disc that grows with the charge and a thin beam above head height so it is found from far away. Everything
// is kept low and thin: the people it is for stand inside it and must still see the fight. Cyan while it waits, gold while
// somebody charges it, a white burst when it is full. A few hundred triangles, no textures, the same on every tier.
import * as THREE from 'three';
import { COOP } from './config_coop.js';

const WAIT = 0x58d0ff, ON = 0xffd060, FULL = 0xffffff;
const WALL_H = 0.9, BEAM_Y = 3.2, BEAM_H = 16, RIM = 0.3, LIFT = 0.07, BURST = 1.3; // m, m, m, m, m, s
const A = { rim: 0.8, wall: 0.2, disc: 0.1, beam: 0.35, burst: 0.7 }; // opacities (additive)
const glow = (color, opacity) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, fog: false });

// an open cylinder whose light fades to nothing at the top (RGBA vertex colours)
function wallGeo(r, h) {
  const g = new THREE.CylinderGeometry(r, r, h, 48, 1, true), pos = g.attributes.position, col = new Float32Array(pos.count * 4);
  for (let i = 0; i < pos.count; i++) col.set([1, 1, 1, pos.getY(i) > 0 ? 0 : 1], i * 4);
  g.setAttribute('color', new THREE.BufferAttribute(col, 4));
  g.translate(0, h / 2, 0);
  return g;
}

export class BeaconRing {
  constructor(scene) {
    const r = COOP.beacon.radius;
    this.scene = scene; this.root = new THREE.Group(); this.root.visible = false; this.burst = 0; this.was = null;
    this.rim = new THREE.Mesh(new THREE.RingGeometry(r - RIM, r, 56).rotateX(-Math.PI / 2), glow(WAIT, A.rim));
    this.disc = new THREE.Mesh(new THREE.CircleGeometry(r - RIM, 40).rotateX(-Math.PI / 2), glow(WAIT, A.disc));
    this.wall = new THREE.Mesh(wallGeo(r, WALL_H), glow(WAIT, A.wall));
    this.wall.material.vertexColors = true;
    this.beam = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, BEAM_H, 8, 1, true).translate(0, BEAM_Y + BEAM_H / 2, 0), glow(WAIT, A.beam));
    this.rim.position.y = this.disc.position.y = LIFT;
    for (const m of [this.rim, this.disc, this.wall, this.beam]) { m.renderOrder = 3; m.frustumCulled = false; this.root.add(m); }
    scene.add(this.root);
  }

  // b: the rules' beacon or null; time: s (for the pulse); dt: s
  sync(b, time, dt) {
    if (b && !b.done) {
      const col = b.in > 0 ? ON : WAIT, pulse = 0.75 + 0.25 * Math.sin(time * (b.in > 0 ? 9 : 3));
      this.root.visible = true; this.root.position.set(b.x, b.y, b.z); this.root.scale.setScalar(1);
      for (const m of [this.rim, this.disc, this.wall, this.beam]) m.material.color.setHex(col);
      this.rim.material.opacity = A.rim * pulse; this.wall.material.opacity = A.wall * pulse; this.beam.material.opacity = A.beam; this.disc.material.opacity = A.disc;
      this.disc.visible = this.beam.visible = true;
      this.disc.scale.setScalar(Math.max(0.02, Math.sqrt(b.charge)));
      this.was = b; this.burst = 0;
      return;
    }
    // full (or the wave ended on it): one white ring runs outwards, then nothing
    if (this.was && b && b.done && this.burst === 0) this.burst = BURST;
    this.was = b && !b.done ? b : null;
    if (this.burst > 0) {
      this.burst = Math.max(0, this.burst - dt);
      const k = 1 - this.burst / BURST;
      this.root.visible = true; this.root.scale.set(1 + k * 6, 1, 1 + k * 6); this.disc.visible = this.beam.visible = false; // only the ring runs out
      for (const m of [this.rim, this.wall]) { m.material.color.setHex(FULL); m.material.opacity = (1 - k) * (m === this.rim ? A.burst : A.wall); }
      if (this.burst > 0) return;
    }
    this.root.visible = false;
  }

  // the burst is asked for by the view when the rules say "full" (the ring may already be gone from the state)
  flash(at) { if (at) this.root.position.set(at.x, at.y, at.z); this.burst = BURST; }
  hide() { this.root.visible = false; this.burst = 0; this.was = null; }
}
