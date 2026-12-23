// Small plates, survey marks and hull lettering. Geometry carries only ink-mask coordinates;
// worn pigment and salt pits are evaluated in the receiving frame in the shader.
import * as THREE from 'three';
import { field } from './pier_surface.js';
import { pierInk } from './pier_ink.js';

let white,black;
function ink(dark) {
  if(dark?black:white) return dark?black:white;
  const m=new THREE.MeshStandardMaterial({color:dark?0x242e33:0xa6a390,roughness:.7,side:THREE.DoubleSide,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2});
  m.onBeforeCompile=s=>{
    s.uniforms.pierInk={value:pierInk()};
    s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 inkP; varying vec2 inkUV;')
      .replace('#include <begin_vertex>','#include <begin_vertex>\ninkP=position;inkUV=uv;');
    s.fragmentShader=s.fragmentShader.replace('#include <common>','#include <common>\n'+field+'\nvarying vec3 inkP;varying vec2 inkUV;uniform sampler2D pierInk;')
      .replace('#include <map_fragment>',`#include <map_fragment>
      float mask=texture2D(pierInk,inkUV).r;
      if(mask<.38 || pn(inkP.xz*71.+inkP.y*58.)>.84)discard;
      diffuseColor.rgb*=.61+.44*pn(inkP.xz*9.+inkP.y*8.);`);
  };
  m.customProgramCacheKey=()=>'pier-ink';
  m.userData.noShadow=m.userData.noAOMesh=true;
  if(dark)black=m;else white=m;return m;
}
export const MARK={fleet:[0,0,960,148],name:[20,425,478,502],berth:[644,218,922,418],registry:[15,175,595,422]};
export function mark(f,key,x,y,z,w,h,ry=0,flat=false,dark=false) {
  const g=new THREE.PlaneGeometry(w,h), uv=g.attributes.uv, [x0,y0,x1,y1]=MARK[key];
  for(let i=0;i<uv.count;i++) uv.setXY(i,(x0+(x1-x0)*uv.getX(i))/1024,1-(y1-(y1-y0)*uv.getY(i))/512);
  if(flat)g.rotateX(-Math.PI/2);
  if(ry)g.rotateY(ry);
  f.add(ink(dark),g.translate(x,y,z));
}
