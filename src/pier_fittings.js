// Mooring details have no gameplay geometry. Rope is a swept tube with three twisted strands,
// rendered with its own fibre BRDF. All the lengths on the same wharf share a material batch.
import * as THREE from 'three';
import { boxGeo,place } from './geo.js';
import { fixture } from './pier_fabrication.js';

const cord=new THREE.MeshStandardMaterial({color:0x5c4f3e,roughness:.92});
cord.name='Pier manila';
cord.userData.noMirror=true;
cord.onBeforeCompile=s=>{
  s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nvarying vec2 lay;')
    .replace('#include <uv_vertex>','#include <uv_vertex>\nlay=uv;');
  s.fragmentShader=s.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
    float a=lay.y*18.85+lay.x*440.;float k=1.-smoothstep(.4,3.,fwidth(a));
    diffuseColor.rgb*=1.-k*.29*pow(.5+.5*cos(a),3.);`).replace('#include <common>','#include <common>\nvarying vec2 lay;');
};
export function rope(b,points,r,steps){
  const curve=new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(...p)));
  b.add(cord,new THREE.TubeGeometry(curve,Math.round(steps*(r<.02 ? .4 : .44)),r,r<.02 ? 3 : 5,false));
}
function ring(b,M,x,y,z,ry){
  const f=fixture(b,x,y,z,ry),trim=M.as('trim'),red=trim.paint(.54,.19,.08),white=trim.paint(.62,.59,.50);
  for(let j=0;j<8;j++){
    const angle=j%2===0 ? 1.18 : Math.PI/2-1.18;
    const start=Math.floor(j/2)*Math.PI/2+(j%2===0 ? 0 : 1.18);
    f.add(j%2===0?red:white,new THREE.TorusGeometry(.32,.080,8,6,angle).rotateZ(start));
  }
  const line=[];
  for(let j=0;j<=32;j++){
    const a=j*Math.PI/16,rad=.43+.024*Math.cos(a*4);
    line.push([Math.cos(a)*rad*Math.cos(ry)+x,y+Math.sin(a)*rad,z-Math.cos(a)*rad*Math.sin(ry)]);
  }
  rope(b,line,.008,48);
}

function skiff(b,M,x,z,ry,tint) {
  const f=fixture(b,x,-1.67,z,ry),paint=M.paint(...tint),keel=M.paint(.12,.19,.19);
  const sts=[[-2.45,.16,.60],[-1.88,.79,.53],[-1,.94,.47],[.93,.92,.47],[1.80,.66,.60],[2.55,.04,.85]];
  function panel(points,mat,reverse){
    const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(points.flat(),3));
    g.setAttribute('uv',new THREE.Float32BufferAttribute([0,0,1,0,1,1,0,1],2));g.setIndex(reverse?[0,2,1,0,3,2]:[0,1,2,0,2,3]);g.computeVertexNormals();f.add(mat,g);
  }
  for(let j=1;j<sts.length;j++)for(const s of [-1,1]){
    const [a,h,y]=sts[j-1],[c,w,v]=sts[j];
    const p=[[a,-.15,h*.68*s],[c,-.15,w*.68*s],[c,v,s*w],[a,y,s*h]];
    panel(p,paint,s<0);panel(p.map(([xx,yy,zz])=>[xx,yy,zz*.972]),keel,s>0);
    f.pipe(keel,p[2],p[3],.043);
    f.beam(M.wood,[a,.20,h*.74*s],[c,.20,w*.74*s],.06);
  }
  for(const xx of [-1.3,.12,1.2])f.box(M.wood,xx,.37,0,.28,.07,1.46,.018);
  f.box(keel,-1.88,.72,0,.47,.55,.40,.08);
  f.pipe(keel,[-1.9,.61,.14],[-1.5,.67,.28],.027);
  f.box(M.wall,0,.012,0,3.45,.10,1.3);
}
export function pierFittings(b,M) {
  for(const [x,z,ry] of [[-20,-21.91,0],[7,-21.91,0],[-8,21.91,Math.PI],[20,21.91,Math.PI],[-31.91,10,Math.PI/2],[31.91,-10,-Math.PI/2]]) ring(b,M,x,.67,z,ry);
  for(const s of [-1,1]){
    for(const zz of [-12,0,12]){
      const x=-30.6*s,z=zz*s,pts=[];
      for(let i=0;i<=75;i++){const a=i*.236,r=.215+i*.0035;pts.push([x+Math.cos(a)*r,.039,z+.61+Math.sin(a)*r*.72]);}
      rope(b,pts,.029,112);
      rope(b,[[x,.063,z+.92],[x+.22,.085,z+.53],[x+.15,.18,z+.08],[x,.21,z-.16],[x-.15,.24,z],[x,.30,z+.16],[x+.13,.35,z]],.030,48);
    }
    const x=-14*s,z=-21*s;
    rope(b,[[x,.31,z],[x-.21,.27,z-.1*s],[x-.45,.23,z-.85*s],[x-1,-.09,z-2.5*s],[x-2.3,-.98,z-4.25*s],[x-3.8,-1.17,z-6.25*s]],.034,52);
    for(let xx=-28;xx<=28;xx+=7) {
      const f=fixture(b,xx,-.38,22.38*s);
      f.add(M.rubber,new THREE.TorusGeometry(.32,.112,5,12).rotateY(.12*s));
      for(const dx of [-.16,.16])f.pipe(M.steel,[dx,.21,0],[dx*.6,.84,-.18*s],.020);
    }
  }
  for(const [x,z,ry,c] of [[-37.4,-20.5,1.5,[.25,.32,.31]],[37,-24.6,-1.62,[.28,.29,.27]],[1.6,29.2,3.2,[.55,.56,.51]],[37.8,7.2,1.52,[.28,.37,.36]]])skiff(b,M,x,z,ry,c);
  for(const [x,z] of [[-44,-31],[47,35],[12,-52],[-26,44]]) {
    const f=fixture(b,x,-1.72,z),rust=M.paint(.48,.16,.09);
    f.cylinder(rust,0,.22,0,.38,.20,.68);
    f.cylinder(rust,0,.74,0,.075,.28,.54);
    f.cylinder(M.paint(.60,.57,.47),0,1.14,0,.07,.07,.27);
  }
  // Slatted fascia below the deck and tide-darkened edge timbers give it real thickness from the water.
  for(const s of [-1,1]){
    b.add(M.wood,place(boxGeo(64,.56,.24,.025),0,-.33,s*21.91));
    b.add(M.wood,place(boxGeo(.24,.56,44,.025),s*31.91,-.33,0));
  }
}
