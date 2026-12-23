// Two depth-tested soft contacts per nearby rig, batched in one draw. Clip each quad to the top
// of its actual supporting collider so a shadow ends at the edge of a crate, stair or catwalk.
import * as THREE from 'three';
import { SOLDIER_SURFACE as S } from './soldier_config.js';
import { TEAM } from './config_team.js';

export const soldierStates = new WeakMap();
const ankle = new THREE.Vector3(), toe = new THREE.Vector3(), chest = new THREE.Vector3(), hit = {};
const smooth = THREE.MathUtils.smoothstep;

export function soldierSurfaces(game) {
  const count = TEAM.maxPlayers * 2, geo = new THREE.BufferGeometry(), indices = [];
  const pos = new THREE.Float32BufferAttribute(count * 12,3).setUsage(THREE.DynamicDrawUsage);
  const uv = new THREE.Float32BufferAttribute(count * 12,3).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position',pos); geo.setAttribute('foot',uv);
  for (let i=0;i<count*4;i+=4) indices.push(i,i+2,i+1,i+2,i+3,i+1);
  geo.setIndex(indices);
  const mat = new THREE.ShaderMaterial({transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1,
    vertexShader:'attribute vec3 foot; varying vec3 f; void main(){f=foot; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:'varying vec3 f; void main(){float w=max(0.,1.-dot(f.xy,f.xy)); gl_FragColor=vec4(0.,0.,0.,f.z*w*w);}'});
  const mesh = new THREE.Mesh(geo,mat), nearby = [];
  mesh.name='Boot contacts'; mesh.frustumCulled=false; mesh.userData.noAO=true;
  game.scene.add(mesh);
  let used=0;
  function foot(side,scale,fade) {
    side.foot.getWorldPosition(ankle);
    if(used>=count || !game.physics.raycast(ankle.x,ankle.y+.04*scale,ankle.z,0,-1,0,S.contactHeight*scale,hit) || hit.ny!==1) return;
    const strength=fade*(1.-smooth(S.ankle,S.contactHeight,hit.t/scale));
    if(strength<=0) return;
    side.toe.getWorldPosition(toe);
    const dx=toe.x-ankle.x, dz=toe.z-ankle.z, len=Math.hypot(dx,dz);
    if(len<.001) return;
    const fx=dx/len,fz=dz/len,x=ankle.x+dx*.34,z=ankle.z+dz*.34;
    const width=S.width*scale,length=S.length*scale;
    const rx=Math.abs(fz)*width+Math.abs(fx)*length,rz=Math.abs(fx)*width+Math.abs(fz)*length;
    const floor=hit.solid;
    for(let i=0;i<4;i++){
      const px=THREE.MathUtils.clamp(x+(i&1?rx:-rx),floor.minX,floor.maxX);
      const pz=THREE.MathUtils.clamp(z+(i&2?rz:-rz),floor.minZ,floor.maxZ);
      pos.setXYZ(used*4+i,px,floor.maxY+.001,pz);
      uv.setXYZ(used*4+i,((px-x)*fz-(pz-z)*fx)/width,((px-x)*fx+(pz-z)*fz)/length,S.opacity*strength);
    }
    used++;
  }
  return function update(needReflections) {
    const eye=game.camera.position, reflect=needReflections?S.reflectEnd:0, limit=Math.max(reflect,S.contactEnd);
    used=0;nearby.length=0;
    for(const root of game.scene.children){
      const st=soldierStates.get(root);
      if(!st?.ready || !root.visible || !st.body.visible) continue;
      const dist=eye.distanceTo(root.position);
      if(dist>=limit) continue;
      st.rig.neck.getWorldPosition(chest);
      if(!game.physics.losVec(eye,chest)) continue;
      if(dist<reflect) nearby.push(st);
      if(dist>=S.contactEnd) continue;
      const fade=1.-smooth(S.contactNear,S.contactEnd,dist);
      foot(st.rig.side.l,root.scale.x,fade);
      foot(st.rig.side.r,root.scale.x,fade);
    }
    geo.setDrawRange(0,used*6); mesh.visible=used>0;
    if(used){pos.needsUpdate=true;uv.needsUpdate=true;}
    return nearby;
  };
}
