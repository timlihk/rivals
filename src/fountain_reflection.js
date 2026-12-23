// Only a small part of a planar reflection can reach the fountain. Keep the full projection
// and texel grid, but scissor the draw and cull scenery against the rays the pool can sample.
// Culling uses each mesh's world-space bounding box: merged cells have large bounding spheres
// that reach the pool's narrow ray cone from far outside their actual geometry.
import * as THREE from 'three';
import { waterBend } from './surface_reflection.js';

const lo=(v,n)=>THREE.MathUtils.clamp(Math.floor((v-waterBend)*n)-1,0,n-1);
const hi=(v,n)=>THREE.MathUtils.clamp(Math.ceil((v+waterBend)*n)+1,1,n);

export function fountainFootprint(bounds) {
  const point=new THREE.Vector4(), clip=new THREE.Matrix4(), crop=new THREE.Matrix4();
  const frustum=new THREE.Frustum(), boxes=new Map();
  function boxOf(mesh) {
    let b=boxes.get(mesh);
    if (!b) {
      const geo=mesh.geometry;
      if (!geo.boundingBox) geo.computeBoundingBox();
      mesh.updateMatrixWorld(true);
      b=geo.boundingBox.clone().applyMatrix4(mesh.matrixWorld);
      boxes.set(mesh,b);
    }
    return b;
  }
  return function restrict(camera, target, scenery) {
    clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    let left=1,right=0,bottom=1,top=0;
    const {center,radius}=bounds;
    for(let corner=0;corner<4;corner++){
      point.set(center.x+(corner&1?radius:-radius),center.y,center.z+(corner&2?radius:-radius),1).applyMatrix4(clip);
      if(point.w<=camera.near){
        // The rectangle straddles the eye. Projecting its corners cannot bound it.
        target.scissorTest=false;
        for(const mesh of scenery)mesh.visible=true;
        return true;
      }
      const x=.5+.5*point.x/point.w, y=.5+.5*point.y/point.w;
      left=Math.min(left,x);right=Math.max(right,x);
      bottom=Math.min(bottom,y);top=Math.max(top,y);
    }
    // The pool is off screen: no water pixel can sample the target.
    if(right<=0 || left>=1 || bottom<=0 || top>=1) return false;
    // Include the maximum normal offset on either axis and a bilinear sample footprint.
    const w=target.width,h=target.height;
    const x=lo(left,w),y=lo(bottom,h),width=hi(right,w)-x,height=hi(top,h)-y;
    target.scissor.set(x,y,width,height);target.scissorTest=true;
    crop.set(w/width,0,0,(w-2*x-width)/width, 0,h/height,0,(h-2*y-height)/height,
      0,0,1,0, 0,0,0,1);
    frustum.setFromProjectionMatrix(crop.multiply(clip));
    for(const mesh of scenery)mesh.visible=frustum.intersectsBox(boxOf(mesh));
    return true;
  };
}
