// Only cosmetic contacts use the render skin. The swept round keeps its original world box.
import * as THREE from 'three';
const local = new THREE.Vector3(), direction = new THREE.Vector3();
const ray = new THREE.Raycaster(), hits = [];
const reach = .32;
const vehicleMesh = new THREE.Mesh();
const instance = new THREE.Matrix4(), inverse = new THREE.Matrix4(), hitNormal = new THREE.Vector3();
const vehicleLayers = ['paint', 'trim', 'plate', 'tyre', 'glass'];

// Intersect only the visible skin of this car. The gameplay collider encloses the
// whole vehicle and can be well outside its raked glass and recessed wheel wells.
export function vehicleContact(car, point, normal, fallback, brokenGlass = false) {
  const sets = car.v.sets;
  const parts = sets?.near || sets?.main || sets?.always;
  if (!parts) return fallback;
  const first = car.v.ids[0];
  if (first) first.mesh.getMatrixAt(first.id, instance);
  else instance.copy(car.base);
  inverse.copy(instance).invert();
  local.copy(point).addScaledVector(normal, .14).applyMatrix4(inverse);
  direction.copy(normal).negate().transformDirection(inverse);
  ray.set(local, direction);
  ray.far = 2.2;
  let surface = null;
  for (const layer of vehicleLayers) {
    if (brokenGlass && layer === 'glass') continue;
    const geometry = parts[layer];
    if (!geometry) continue;
    vehicleMesh.geometry = geometry;
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    hits.length = 0;
    ray.intersectObject(vehicleMesh, false, hits);
    if (!hits.length) continue;
    const hit = hits[0];
    ray.far = hit.distance;
    point.copy(hit.point).applyMatrix4(instance);
    hitNormal.copy(hit.face.normal).transformDirection(instance);
    const lens = layer === 'glass' || (fallback === 'glass' && layer === 'trim');
    surface = layer === 'tyre' ? 'rubber' : lens ? 'glass' : 'metal';
  }
  if (surface) normal.copy(hitNormal);
  return surface;
}

export function fitContact(solid, point, normal) {
  if (solid?.impactField && normal.y>0) {
    // The field splits each grid square on the (0,0) -> (1,1) diagonal.
    // Barycentric height seats a mark on the visible triangle between footstep slabs.
    const g=solid.impactField, x=(point.x-g.x0)/g.cell, z=(point.z-g.z0)/g.cell;
    const i=Math.min(g.nx-1,Math.max(0,Math.floor(x))), j=Math.min(g.nz-1,Math.max(0,Math.floor(z)));
    const u=x-i, v=z-j, a=j*g.cxn+i, h=g.corners, lo=h[a], hi=h[a+g.cxn+1];
    const dx=u>v ? h[a+1]-lo : hi-h[a+g.cxn];
    const dz=u>v ? hi-h[a+1] : h[a+g.cxn]-lo;
    point.y=lo+u*dx+v*dz; normal.set(-dx,g.cell,-dz).normalize();
  } else if (solid?.panelSkin) {
    const skin=solid.panelSkin;
    local.copy(point).sub(skin.origin);
    direction.copy(normal);
    if (skin.turned) {
      local.set(-local.z,local.y,local.x);
      direction.set(-direction.z,direction.y,direction.x);
    }
    local.addScaledVector(direction,reach);
    ray.set(local,direction.negate()); ray.far=reach*2;
    hits.length=0;
    ray.intersectObjects(skin.parts,false,hits);
    const h=hits[0];
    if (!h) return false;
    point.copy(h.point); normal.copy(h.face.normal);
    if (skin.turned) {
      point.set(point.z,point.y,-point.x);
      normal.set(normal.z,normal.y,-normal.x);
    }
    point.add(skin.origin);
  } else if (solid?.wallFrames && !normal.y) {
    let best=null, distance=Infinity;
    for (const f of solid.wallFrames) {
      if (f.nx*normal.x+f.nz*normal.z<=0) continue;
      const x=point.x-f.ox, z=point.z-f.oz, u=x*f.ux+z*f.uz;
      const d=x*f.nx+z*f.nz;
      if (u<0 || u>f.len || Math.abs(d)>=Math.abs(distance)) continue;
      best=f; distance=d;
    }
    if (!best) return false;
    normal.set(best.nx,0,best.nz); point.addScaledVector(normal,-distance);
  }
  return true;
}
