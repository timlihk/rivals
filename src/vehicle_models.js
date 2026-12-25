// Modelled vehicles that stand parked as scenery (round 4): a saloon taxi, a light bus, a double-deck bus and a
// single-deck coach (CC-BY models, CREDITS.md; prepared by tools/f4-vehicle-prep.mjs; the pack-only prop groups
// 'f4peak' and 'f4school' of src/asset_pack_groups.js). Each lies along +x with its nose at +x and its wheels on
// y = 0. Drawn only: the caller keeps the collider it always had, and builds its own version when this returns
// false (the single-file page). Round 6: the window glass is not in the model: it is added here as breakable panes
// (src/vehicle_model_panes.js), so both players of a match hold the same panes whenever the model is placed.
import * as THREE from 'three';
import { placeProp, hasProp, propMaterials } from './assets_props.js';
import { withAO } from './materials.js';
import { modelBox, modelPaneGeometry } from './vehicle_model_panes.js';

// length: the model's own length (m); the callers scale it to the box their collider already describes.
// scale: a correction of the model's own proportions [x, y, z].
// shell: a bullet that stops on the vehicle's collision box goes on this far (m) for the glass inside it
// (src/destruct.js _shellPanes): the box is a plain block, a car's glass leans in from its sides and its screens
// stand a bonnet's length behind its ends.
export const VEHICLE_MODEL = Object.freeze({
  f4_taxi: { length: 4.7, shell: 2.2 },
  f4_minibus: { length: 6.96, shell: 1.2 },
  f4_bus: { length: 12, scale: [1, 0.915, 0.965], shell: 0.8 },   // the model stands tall and wide for its length
  f4_coach: { length: 11.39, shell: 0.8 },
  // a short car in the 4.4 m box Old Town collides with: drawn a little long
  ...Object.fromEntries(['f4_hatch', 'f4_hatch_b', 'f4_hatch_c'].map((k) => [k, { length: 3.49, scale: [1.1, 1, 1.04], shell: 1.6 }])),
});

const glassOf = new WeakMap();
// Dark tinted glass, one material per map build. Named as vehicle glass: an odd-shaped pane opens a hole.
export function modelGlass(b) {
  let m = glassOf.get(b);
  if (!m) {
    m = withAO(new THREE.MeshStandardMaterial({ color: 0x0a0f12, roughness: 0.04, metalness: 0, envMapIntensity: 1.6, side: THREE.DoubleSide }), 'pbr');
    m.name = 'Model vehicle glass';
    Object.assign(m.userData, { seeThroughPane: true, noShadow: true, noMirror: true });
    glassOf.set(b, m);
  }
  return m;
}

// The model `key` with the middle of its body at (x, y, z), nose turned by ry from +x, `len` metres long, and its
// glass. False when the model is not part of this page: the caller builds its own vehicle.
// always: also on a map that otherwise builds its props in code (Old Town).
export function vehicleModel(b, key, x, y, z, ry = 0, len = VEHICLE_MODEL[key]?.length, always = false) {
  const V = VEHICLE_MODEL[key], box = modelBox(key);
  if (!V || !box || !hasProp(key) || (b.proceduralProps && !always)) return false;
  for (const m of propMaterials(key)) if (m) m.userData.noMirror = true; // not drawn again into a planar mirror
  const k = len / V.length, s = (V.scale || [1, 1, 1]).map((v) => v * k);
  // placeProp centres the model's box; the body's middle is the model's origin, a mirror arm off-centre
  const ox = box.mid[0] * s[0], oz = box.mid[2] * s[2], cs = Math.cos(ry), sn = Math.sin(ry);
  if (placeProp(b, key, x + ox * cs + oz * sn, y, z - ox * sn + oz * cs, { fit: box.size.map((v, i) => v * s[i]), ry }) !== true) return false;
  const panes = modelPaneGeometry(key, x, y, z, ry, s);
  if (panes) b.add(modelGlass(b), panes);
  return true;
}

// marks the collider of a modelled vehicle: bullets that stop on it break the glass just inside
export const paneShell = (collider, key) => { if (collider && VEHICLE_MODEL[key]) collider.paneShell = VEHICLE_MODEL[key].shell; return collider; };
