// Rockfall catch fence on the cope of the lower road's toe wall (round 7): galvanised posts with raking stays,
// wire ropes and a diamond mesh, the standard slope-works fence beside a hill road. Drawn only, behind the
// boundary collider (z >= 74.2), so it changes no movement, cover or sightline inside the play area.
import * as THREE from 'three';
import { withAO } from './materials.js';
import { rodGeo } from './geo.js';
import { noCast } from './peak_far.js';
import { PEAK_GEO as G } from './config_peak_geo.js';

const NO = { collide: false };

// Diamond wire mesh you can see through. The wires are drawn in world space; beyond the distance where they
// would shimmer the pane fades to their mean coverage.
export function catchMesh() {
  const m = new THREE.MeshStandardMaterial({ color: 0x6c7175, roughness: 0.6, metalness: 0.5, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  withAO(m, 'pk-catch-mesh', (s) => {
    s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
{ vec2 q=vec2(vWPosAO.x+vWPosAO.z,vWPosAO.y)/${G.catchCell.toFixed(3)};
  vec2 d=abs(fract(vec2(q.x+q.y,q.x-q.y))-.5);
  float fw=max(fwidth(q.x),fwidth(q.y));
  float wire=1.-smoothstep(.05,.05+fw*1.5,min(d.x,d.y));
  diffuseColor.a=mix(wire,.12,clamp(fw*2.2-.3,0.,1.)); }`);
  });
  m.name = 'Peak Catch Mesh';
  Object.assign(m.userData, { noShadow: true, noAOMesh: true });
  return m;
}

// Post positions of one bay [x0, x1]: both ends and about every G.catchPost between.
export function catchPosts(x0, x1) {
  const n = Math.max(1, Math.round((x1 - x0) / G.catchPost)), out = [];
  for (let i = 0; i <= n; i++) out.push(x0 + ((x1 - x0) * i) / n);
  return out;
}

// bays: [[x0, x1, top]] of the toe wall (toeBays()); z: the fence line; lite: posts and mesh only.
export function catchFence(b, P, bays, z, lite = false) {
  const steel = noCast(P.galv || P.stuccoSlate), h = G.catchH;
  for (const [x0, x1, top] of bays) {
    const y = top + 0.12;
    for (const x of catchPosts(x0 + 0.12, x1 - 0.12)) {
      b.box(steel, x, y + h / 2, z, 0.09, h, 0.1, NO);
      if (!lite) b.add(steel, rodGeo(x, y + h * 0.72, z + 0.04, x, y + 0.02, z + 0.95, 0.022, 5)); // stay to the bank behind
    }
    b.box(P.catchMesh, (x0 + x1) / 2, y + h / 2 + 0.04, z - 0.055, x1 - x0 - 0.3, h - 0.12, 0.004, NO);
    if (lite) continue;
    for (const f of [0.06, 0.52, 0.98]) b.add(steel, rodGeo(x0 + 0.12, y + h * f, z - 0.06, x1 - 0.12, y + h * f, z - 0.06, 0.011, 4));
  }
}
