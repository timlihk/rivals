// Medium cab-over box truck from the vehicle kit, built to the 20 ft container's collision box
// (6.06 long x 2.44 wide x 2.59 high) so it can stand in for one. Assembled from the lofted cab with
// its grille, lamps, mirrors and interior (vehicle_truck_cab.js), the dry-freight box with a roll-up
// or barn-door rear (vehicle_truck_box.js) and the running gear, tanks, guards and wheels
// (vehicle_truck_chassis.js). The cab colour comes from a fleet palette by seed; the box stays an
// off-white body with its own road film (vehicle_truck_dims.js). Near and distance shells go to the
// vehicle batch.
import * as THREE from 'three';
import { transformParts } from './vehicle_mesh.js';
import { addVehicle } from './vehicle_batch.js';
import { decalQuad } from './vehicle_decals.js';
import { hash01 } from './vehicle_look.js';
import { W, H, HL, frontX, truckPaints } from './vehicle_truck_dims.js';
import { truckCab } from './vehicle_truck_cab.js';
import { truckBox } from './vehicle_truck_box.js';
import { truckChassis } from './vehicle_truck_chassis.js';

export function truckParts(near, seed = 0) {
  const P = { paint: [], trim: [], glass: [], plate: [], tyre: [] };
  const c = { P, near, plate: Math.floor(hash01(seed, 8.3) * 8), ...truckPaints(P, seed, near) };
  truckCab(c); truckBox(c, seed); truckChassis(c);
  if (near) { const q = decalQuad('plate' + c.plate, 0.52, 0.12); q.rotateY(Math.PI / 2); q.translate(frontX(0.6) + 0.082, 0.58, 0); P.plate.push(q); }
  return P;
}

// Box truck at (cx, cz) with the container collider: o.axis 'x' | 'z' (length axis), o.dir = +-1
// (cab towards +axis or -axis), o.seed picks the cab colour.
export function boxTruck(b, M, cx, cz, o = {}) {
  const axis = o.axis || 'x', dir = o.dir || 1;
  const ry = axis === 'x' ? (dir > 0 ? 0 : Math.PI) : (dir > 0 ? -Math.PI / 2 : Math.PI / 2);
  const mat = new THREE.Matrix4().makeTranslation(cx, 0, cz).multiply(new THREE.Matrix4().makeRotationY(ry));
  const near = transformParts(truckParts(true, o.seed || 0), mat), far = transformParts(truckParts(false, o.seed || 0), mat);
  addVehicle(b, M, near, far, cx, cz, near.tyreSrc || null);
  const hl = HL, hw = W / 2;
  if (axis === 'x') b.collider(cx - hl, 0, cz - hw, cx + hl, H, cz + hw, { surface: 'metal' });
  else b.collider(cx - hw, 0, cz - hl, cx + hw, H, cz + hl, { surface: 'metal' });
}
