// Bullet-hole decals, one instanced draw per impact material (concrete, metal, wood, dirt, glass, rubber),
// each a ring buffer capped by the quality preset (DECALS.cap). Holes lie flat on the hit face, are pulled
// in from the face edges, remember the collider they sit on (decalsOff(solid) removes them when it moves
// or breaks) and are never put on colliders flagged dynamic / noDecal / breakable (src/impact_material.js).
import * as THREE from 'three';
import { DECALS } from './config_gunfeel.js';
import { tierCap, FX_TABLET } from './config_fx_tablet.js';
import { holeTexture, HOLE_MATERIALS } from './fx_atlas.js';
import { reliefMaps } from './fx_relief.js';
import { clampToFace } from './impact_material.js';

const ZAX = new THREE.Vector3(0, 0, 1);
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _n = new THREE.Vector3();
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
const METAL_SKY = 0.3; // how much of the image-based sky light a metallic hole decal mirrors
const LOOK = { // per material: roughness, metalness
  concrete: [0.95, 0], metal: [0.35, 0.75], wood: [0.85, 0], dirt: [1, 0], glass: [0.15, 0], rubber: [0.9, 0],
};
const MAX = Math.max(...Object.values(DECALS.cap));
const LIFT = 0.0009; // m off the surface (plus polygon offset)
const finite = (v) => v > -1e6 && v < 1e6; // NaN / infinite from a bad hit point or normal

export class BulletHoles {
  constructor(group) {
    this.sets = {};
    const geo = new THREE.PlaneGeometry(1, 1);
    for (const mat of HOLE_MATERIALS) {
      const [rough, metal] = LOOK[mat] || LOOK.concrete;
      const relief=reliefMaps(mat);
      const material = new THREE.MeshStandardMaterial({ map:relief?.map || holeTexture(mat), normalMap:relief?.normalMap || null, transparent: true, depthWrite: false, roughness: rough, metalness: metal,
        polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
        // (bare metal mirrors the sky at full strength wherever it is: in shade and indoors its ring glowed white)
        envMapIntensity: metal ? METAL_SKY : 1 });
      const ring = {value:new THREE.Vector2(0,MAX)};
      material.onBeforeCompile = shader => {
        shader.uniforms.holeRing=ring;
        shader.vertexShader=shader.vertexShader
          .replace('#include <common>', '#include <common>\nuniform vec2 holeRing; varying float holeAlpha;')
          .replace('#include <begin_vertex>', `#include <begin_vertex>
            float age = mod(holeRing.x - 1.0 - float(gl_InstanceID) + holeRing.y,holeRing.y);
            holeAlpha = clamp((holeRing.y-age) / max(1.0,holeRing.y*.12),0.0,1.0);`);
        shader.fragmentShader=shader.fragmentShader
          .replace('#include <common>', '#include <common>\nvarying float holeAlpha;')
          .replace('#include <alphamap_fragment>', '#include <alphamap_fragment>\ndiffuseColor.a *= holeAlpha;');
      };
      material.userData.noAO = true;
      const mesh = new THREE.InstancedMesh(relief?.shape || geo, material, MAX);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      for (let i = 0; i < MAX; i++) mesh.setMatrixAt(i, ZERO);
      mesh.count = 1;
      mesh.visible = false;
      mesh.frustumCulled = false;
      mesh.receiveShadow = true;
      mesh.userData.noAO = true;
      group.add(mesh);
      this.sets[mat] = { mesh, ring, solids: new Array(MAX).fill(null), next: 0, used: 0 };
    }
    this.cap = tierCap(DECALS.cap, 'high', FX_TABLET.decals);
  }

  setQuality(q) {
    const cap = tierCap(DECALS.cap, q, FX_TABLET.decals);
    if (cap === this.cap) return;
    this.cap = cap;
    for (const k of Object.keys(this.sets)) this._shrink(this.sets[k], cap);
  }

  _shrink(set, cap) {
    for (let i = cap; i < set.used; i++) { set.mesh.setMatrixAt(i, ZERO); set.solids[i] = null; }
    set.used = Math.min(set.used, cap); if (cap > 0) set.next %= cap;
    set.ring.value.set(set.next,cap);
    set.mesh.count = Math.max(1, set.used);
    set.mesh.instanceMatrix.needsUpdate = true;
  }

  // hole of `size` m at pos on the face of `solid` with axis normal (nx, ny, nz); rnd() in [0, 1)
  add(mat, pos, nx, ny, nz, size, solid, rnd = Math.random, flight = null) {
    const set = this.sets[mat === 'grass' ? 'dirt' : mat] || this.sets.concrete;
    if (!(this.cap > 0) || !pos) return; // a tier with no holes at all, or a hit with no point
    if (!finite(pos.x) || !finite(pos.y) || !finite(pos.z) || !finite(size) || !finite(nx) || !finite(ny) || !finite(nz)) return;
    _n.set(nx,ny,nz);
    if (_n.lengthSq() < 1e-8) return;
    _n.normalize();
    _q.setFromUnitVectors(ZAX,_n);
    let spin = (typeof rnd === 'number' ? rnd : rnd())*Math.PI*2, length = 1, width = 1;
    // Project the incoming line into decal space. The long axis of a scrape
    // follows the surface tangent even on ceilings and slanted corrugations.
    if (flight && (mat === 'metal' || mat === 'concrete' || mat === 'brick')) {
      _s.set(flight.dx,flight.dy,flight.dz);
      const incidence = -_s.dot(_n);
      if (incidence >= 0 && incidence < .46) {
        _s.applyQuaternion(_q2.copy(_q).invert());
        spin = Math.atan2(_s.y,_s.x);
        length = 1.4 + 2*(1-incidence/.46); width = .50;
      }
    } else if (mat === 'wood' && Math.abs(ny)<.5) {
      // The exposed fibres in the tile run along V. Wall planks run along U.
      spin = Math.PI*(.5 + (spin/(2*Math.PI)-.5)*.10);
    }
    _p.copy(pos);
    if (solid && !solid.panelSkin && !solid.wallFrames && !solid.impactField && !solid.vehicle) {
      const diameter = Math.min(nx===0 ? solid.maxX-solid.minX : Infinity,
        ny===0 ? solid.maxY-solid.minY : Infinity, nz===0 ? solid.maxZ-solid.minZ : Infinity);
      size = Math.min(size, diameter/(Math.SQRT2*length));
      const r = size*length*.5*Math.SQRT2;
      if (nx === 0) _p.x = clampToFace(_p.x,r,solid.minX,solid.maxX);
      if (ny === 0) _p.y = clampToFace(_p.y,r,solid.minY,solid.maxY);
      if (nz === 0) _p.z = clampToFace(_p.z,r,solid.minZ,solid.maxZ);
    }
    _p.addScaledVector(_n,LIFT);
    _q.multiply(_q2.setFromAxisAngle(ZAX,spin));
    _m.compose(_p,_q,_s.set(size*length,size*width,size));
    const i = set.next;
    set.mesh.setMatrixAt(i, _m);
    set.solids[i] = solid || null;
    set.next = (i + 1) % this.cap;
    set.ring.value.set(set.next,this.cap);
    set.used = Math.max(set.used, i + 1);
    set.mesh.visible = true;
    set.mesh.count = set.used;
    set.mesh.instanceMatrix.clearUpdateRanges();
    set.mesh.instanceMatrix.needsUpdate = true;
  }

  // remove every hole on a collider (it moved, broke or was taken away)
  off(solid) {
    if (!solid) return;
    for (const k of Object.keys(this.sets)) {
      const set = this.sets[k];
      let hit = false, left = 0;
      for (let i = 0; i < set.used; i++) {
        if (set.solids[i] === solid) { set.mesh.setMatrixAt(i, ZERO); set.solids[i] = null; hit = true; }
        else if (set.solids[i]) left++;
      }
      if (!hit) continue;
      set.mesh.instanceMatrix.needsUpdate = true;
      // a broken-off pane takes the last holes of its material with it: stop drawing the ring until the
      // next hit (the count is per material, so this is the whole set, not one slot)
      if (!left) { set.used = 0; set.next = 0; set.mesh.count = 1; set.mesh.visible = false; }
    }
  }

  get live() { let n = 0; for (const k of Object.keys(this.sets)) n += this.sets[k].used; return n; }

  clear() {
    for (const k of Object.keys(this.sets)) {
      const set = this.sets[k];
      for (let i = 0; i < set.used; i++) { set.mesh.setMatrixAt(i, ZERO); set.solids[i] = null; }
      set.used = 0; set.next = 0; set.mesh.count = 1; set.mesh.visible = false;
      set.mesh.instanceMatrix.needsUpdate = true;
    }
  }
}
