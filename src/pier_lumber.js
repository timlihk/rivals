// Generate one sawn timber field on the GPU. Store finite-difference slopes beside the colour and
// mipmap them together. Screen-space derivatives of subpixel grain caused a dotted pattern in motion.
import * as THREE from 'three';
import { field } from './pier_surface.js';
export const lumber={value:null};

const FS=`
varying vec2 st;
${field}
vec3 section(vec2 p){
  // The annual rings bend around a changing cut depth (the broad arches of flat-sawn boards).
  float drift=pf(p*vec2(.43,1.8))* .075+pn(p*vec2(1.1,4.4))*.029;
  float sap=pn(vec2(p.x*.47,8.27))*.23;
  float y=p.y+drift;
  float radius=sqrt((y-.52)*(y-.52)+(.12+sap)*(.12+sap));
  vec2 cell=floor(p*vec2(.78,2.34));
  vec2 k=fract(p*vec2(.78,2.34))-.30-vec2(.39*ph(cell+1.),.39*ph(cell-2.));
  float eye=dot(k*vec2(3.8,2.9),k*vec2(3.8,2.9));
  float knot=exp(-eye*12.)*smoothstep(.32,.63,ph(cell+3.));
  float ring=radius*668.+pn(p*vec2(.9,12.))*4.+10.*knot;
  float late=pow(.5+.5*sin(ring+1.4*sin(ring*.34)),3.5);
  float sliver=pf(vec2(p.x*2.9,(y+.027*knot)*154.));
  float fibre=pn(vec2(p.x*17.,(y+.027*knot)*663.));
  float check=smoothstep(.56,.84,sliver)*smoothstep(.32,.57,pn(p*vec2(3.,7.)));
  float fissure=pow(smoothstep(.47,.86,pn(vec2(p.x*4.,(y+.012*knot)*289.))),2.)*smoothstep(.40,.64,sliver);
  float patina=pf(p*vec2(.94,6.8));
  float value=.44+.35*patina+.10*fibre-.085*late-.14*check-.19*knot-.14*fissure;
  float height=.00045*fibre+.00035*late+.0012*sliver-.0021*check-.00095*fissure-.001*knot;
  return vec3(value,height,patina);
}
void main(){
  vec2 size=vec2(4.85,1.05),p=st*size, delta=vec2(.0024,.0013);
  vec3 a=section(p);
  vec2 slope=vec2(section(p+vec2(delta.x,0.)).y-a.y,section(p+vec2(0.,delta.y)).y-a.y)/delta;
  gl_FragColor=vec4(a.x,clamp(.5+slope*.72,0.,1.),a.z);
}`;

export function bakeLumber(renderer,compact) {
  const rt=new THREE.WebGLRenderTarget(compact?1024:2048,compact?256:768,{depthBuffer:false,
    generateMipmaps:true,minFilter:THREE.LinearMipmapLinearFilter});
  rt.texture.name='Pier sawn timber';
  rt.texture.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());
  const m=new THREE.ShaderMaterial({vertexShader:'varying vec2 st; void main(){st=uv;gl_Position=vec4(position.xy,0.,1.);}',fragmentShader:FS,depthTest:false,depthWrite:false});
  const q=new THREE.Mesh(new THREE.PlaneGeometry(2,2),m),old=renderer.getRenderTarget();
  renderer.setRenderTarget(rt);renderer.render(q,new THREE.Camera());renderer.setRenderTarget(old);q.geometry.dispose();m.dispose();
  lumber.value=rt.texture;
  return rt;
}
