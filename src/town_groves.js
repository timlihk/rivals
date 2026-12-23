// One draw for the distant olive groves. Keep the original triangle order when two crowns meet
// at the same depth. A camera crossing a sector boundary only uploads the surviving index spans.
import * as THREE from 'three';

const SECTORS = 16;
const ALL = (1<<SECTORS)-1;
const FAST_TURN = Math.cos(2*Math.PI/180);
const SETTLE_DRAWS = 6;

export function groveSectors() {
  const index=[],stands=[];
  const bounds=Array.from({length:SECTORS},()=>new THREE.Box3());
  return {
    stand(bearing) {
      const sector=Math.floor(bearing*SECTORS/(2*Math.PI));
      stands.push({sector,start:index.length});
      return index;
    },
    finish(geometry) {
      geometry.setIndex(index);
      const source=geometry.index.array,position=geometry.attributes.position,point=new THREE.Vector3();
      // The world builder gives the draw mesh a separate, merged index buffer. These immutable
      // views retain just the source indices, including when the original geometry is disposed.
      const spans=stands.map(({sector,start},i)=>{
        const indices=source.subarray(start,stands[i+1]?.start ?? source.length);
        for(const id of indices) bounds[sector].expandByPoint(point.fromBufferAttribute(position,id));
        return {bit:1<<sector,indices};
      });
      index.length=stands.length=0;
      const frustum=new THREE.Frustum(),clip=new THREE.Matrix4();
      const direction=new THREE.Vector3(),previous=new THREE.Vector3();
      let lastMask=-1,settle=0;
      return function beforeDraw(renderer,scene,camera,geo) {
        // Uploading a different slice every few frames costs more than drawing the full ring
        // during a fast pan. Restore it once, then resume culling when the view has settled.
        direction.setFromMatrixColumn(camera.matrixWorld,2);
        if(lastMask!==-1 && previous.dot(direction)<FAST_TURN) settle=SETTLE_DRAWS;
        else if(settle) settle--;
        previous.copy(direction);
        let mask=ALL;
        if(!settle){
          clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).multiply(this.matrixWorld);
          frustum.setFromProjectionMatrix(clip);
          mask=0;
          for(let i=0;i<bounds.length;i++) if(!bounds[i].isEmpty() && frustum.intersectsBox(bounds[i])) mask|=1<<i;
        }
        if(mask===lastMask) return;
        lastMask=mask;
        const dst=geo.index;
        if(dst.array===source) dst.array=source.slice();
        let count=0;
        if(mask===ALL){
          dst.array.set(source);count=source.length;
        }else for(const span of spans){
          if(!(mask&span.bit))continue;
          dst.array.set(span.indices,count);count+=span.indices.length;
        }
        dst.setUsage(THREE.DynamicDrawUsage);
        dst.clearUpdateRanges();
        if(count){dst.addUpdateRange(0,count);dst.needsUpdate=true;}
        geo.setDrawRange(0,count);
      };
    },
  };
}
