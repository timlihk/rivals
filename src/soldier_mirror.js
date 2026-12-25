// The wet planes resolve the posed silhouette and large panels. Cluster the shared bind mesh once;
// keep the representative skin weights and joint so sleeves, legs and ragdolls bend with the main rig.
import * as THREE from 'three';
import { SOLDIER_SURFACE as S } from './soldier_config.js';

export function reflectionGeometry(src) {
  const {position,skinIndex,skinWeight}=src.attributes, cells=new Map(), keep=[], remap=[];
  const cell=v=>Math.round(v/S.mirrorCell);
  for(let i=0;i<position.count;i++){
    let j=0;
    for(let k=1;k<4;k++) if(skinWeight.getComponent(i,k)>skinWeight.getComponent(i,j)) j=k;
    const key=[cell(position.getX(i)),cell(position.getY(i)),cell(position.getZ(i)),skinIndex.getComponent(i,j)].join('/');
    if(!cells.has(key)){cells.set(key,keep.length);keep.push(i);}
    remap.push(cells.get(key));
  }
  // carried kit differs from man to man and the proxy is shared: it is left out of the reflection
  const look=src.attributes.look, carried=i=>!!look && look.getW(i)>.02 && look.getW(i)<.29;
  const indices=[];
  for(let i=0;i<src.index.count;i+=3){
    const a=remap[src.index.getX(i)],b=remap[src.index.getX(i+1)],c=remap[src.index.getX(i+2)];
    if(a!==b && b!==c && c!==a && !carried(src.index.getX(i))) indices.push(a,b,c);
  }
  const geo=new THREE.BufferGeometry();
  for(const name of ['position','normal','skinIndex','skinWeight','kit','team']){
    const attr=src.attributes[name], n=attr.itemSize;
    const out=new THREE.BufferAttribute(new attr.array.constructor(keep.length*n),n,attr.normalized);
    for(let i=0;i<keep.length;i++) for(let j=0;j<n;j++) out.setComponent(i,j,attr.getComponent(keep[i],j));
    geo.setAttribute(name,out);
  }
  geo.setIndex(indices);return geo;
}

const vs=`
#include <common>
#include <skinning_pars_vertex>
attribute vec4 kit,team;
uniform vec3 ambient,direct,sun;
varying vec3 radiance,p;
void main(){
 #include <beginnormal_vertex>
 #include <skinbase_vertex>
 #include <skinnormal_vertex>
 #include <begin_vertex>
 #include <skinning_vertex>
 p=(modelMatrix*vec4(transformed,1.)).xyz;
 vec3 n=normalize(mat3(modelMatrix)*objectNormal);
 float pad=max(kit.y,(1.-kit.x-kit.z)*smoothstep(1.14,1.39,kit.w*2.));
 vec3 tint=mix(vec3(.075,.085,.071),vec3(.32,.30,.24),pad);
 tint=mix(tint,vec3(.24,.125,.082),kit.z);
 tint=mix(tint,.035+team.rgb*.52,step(.001,dot(team.rgb,vec3(1.)))*max(team.a,pad*.48));
 radiance=tint*(ambient+.18+direct*max(dot(n,sun),0.));
 gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
}`;
const fs=`uniform vec3 mainEye; uniform float surfaceY; varying vec3 radiance,p;
void main(){if(p.y<surfaceY-.025)discard;
 gl_FragColor=vec4(radiance,1.-smoothstep(${S.reflectNear}.,${S.reflectEnd}.,distance(mainEye,p)));}`;

// The proxy shares only the skeleton. It has no pose callbacks, hit volumes, weapons or shadow draw.
export function soldierMirrors(scene,shared,eye) {
  const mat=new THREE.ShaderMaterial({vertexShader:vs,fragmentShader:fs,uniforms:{...shared,mainEye:{value:eye}},transparent:true});
  const geometry=new Map(),pool=[];
  let active=0;
  return {
    update(nearby) {
      active=nearby.length;
      for(let i=0;i<pool.length;i++) pool[i].visible=i<nearby.length;
      for(let i=0;i<nearby.length;i++){
        const {body,rig}=nearby[i];
        const worn=body.geometry.userData.lookBase||body.geometry; // kit and face variants share one proxy
        if(!geometry.has(worn)) geometry.set(worn,reflectionGeometry(worn));
        let mesh=pool[i];
        if(!mesh){
          mesh=new THREE.SkinnedMesh(geometry.get(worn),mat);
          mesh.name='Reflected soldier';mesh.frustumCulled=false;mesh.matrixAutoUpdate=false;
          pool.push(mesh);scene.add(mesh);
        }
        rig.rootBone.updateWorldMatrix(true,true);body.updateWorldMatrix(true,false);
        mesh.geometry=geometry.get(worn);mesh.skeleton=body.skeleton;
        mesh.bindMatrix.copy(body.bindMatrix);mesh.matrix.copy(body.matrixWorld);mesh.matrixWorldNeedsUpdate=true;
      }
    },
    // A ray from a reflected eye below a convex solid deck to a soldier over the same deck
    // must cross the boards. Leave the water draw for exposed edges and views from the channel.
    waterVisible(nearby,deck) {
      const above=(p,margin)=>p.x>deck.min.x+margin && p.x<deck.max.x-margin &&
        p.z>deck.min.z+margin && p.z<deck.max.z-margin;
      let any=false;
      for(let i=0;i<active;i++){
        const root=nearby[i].rig.root;
        pool[i].visible=!(above(eye,0) && above(root.position,2*root.scale.x));
        any ||= pool[i].visible;
      }
      return any;
    },
    dispose(){for(const g of geometry.values())g.dispose();mat.dispose();}
  };
}
