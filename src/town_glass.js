// Old Town's window glass. Behind every pane is a room: the view ray is walked into a box behind the glass
// (the room-box method of src/namwai_materials.js), so the back wall, floor, ceiling and a piece or two of
// furniture slide against the frame as the player walks past. Per window: wall colour, a picture or a dark
// doorway, a table or a cupboard, drapes, a net curtain or inside shutters, and in about a quarter the lamp
// is on. In front of it the glass mirrors the evening sky and the fronts across the street (a formula of the
// reflected ray, strongest at a glancing angle), carries dust in its corners and the sun's glint.
// The pane's UVs run 0..1 across it (src/props_town.js `sashGlass`).
import { TOWN_SUN_GLSL as SUN } from './town_sun.js';
import { townU } from './town_history.js';
import { sunGlint } from './town_wet.js';

const RECESS = '.11'; // metres the pane stands back from the wall face
// What a mirror in Old Town shows along a reflected ray: evening sky, the sunlit and shaded fronts, the ground (shifting to overcast fog and dark wet walls in rain).
export const TOWN_SKY_GLSL = `
uniform vec2 townWet;
uniform vec3 townFog;
vec3 townGlassSky(vec3 r){
  float mu=max(dot(r,${SUN}),0.), h=r.y, gSun=smoothstep(.1,.85,townWet.y);
  vec3 sky=mix(vec3(1.05,.93,.74),vec3(.5,.6,.78),1.-exp(-2.6*max(h,0.)))+vec3(1.5,1.,.5)*pow(mu,9.)*gSun;
  sky=mix(townFog*(.85+.35*smoothstep(0.,.7,max(h,0.))),sky,gSun);
  float az=atan(r.z,r.x), line=.16+.06*sin(az*3.+.7)+.035*sin(az*7.+2.1);
  float lit=smoothstep(-.3,.6,-dot(normalize(r.xz+1e-4),normalize(${SUN}.xz)));
  vec3 fronts=mix(townFog*vec3(.22,.20,.18),mix(vec3(.2,.17,.14),vec3(.62,.46,.3),lit),gSun)*(.6+.4*smoothstep(0.,line,h));
  sky=mix(fronts,sky,smoothstep(line-.02,line+.02,h));
  return mix(mix(townFog*.24,vec3(.16,.14,.12),gSun),sky,smoothstep(-.06,0.,h));
}
`;
const DECL = `
varying vec2 paneUV;
${TOWN_SKY_GLSL}vec3 sashGlow=vec3(0.); float sashReveal=0.;`;
const ROOM = `
  {
    vec3 px=dFdx(vWPosAO), py=dFdy(vWPosAO); vec2 ux=dFdx(paneUV), uy=dFdy(paneUV);
    float det=ux.x*uy.y-uy.x*ux.y; det=abs(det)<1e-9?1e-9:det;
    vec3 Tu=(px*uy.y-py*ux.y)/det, Tv=(py*ux.x-px*uy.x)/det;
    float wM=clamp(length(Tu),.3,2.), hM=clamp(length(Tv),.3,3.5);
    vec3 centre=vWPosAO-Tu*(paneUV.x-.5)-Tv*(paneUV.y-.5);
    vec4 hh=fract(sin(dot(floor(centre*2.+.5),vec3(12.99,78.23,37.72))*vec4(1.,1.37,1.91,2.63))*43758.5453);
    vec3 gN=normalize(cross(px,py)); gN*=sign(dot(gN,cameraPosition-vWPosAO));
    vec3 V=normalize(vWPosAO-cameraPosition), T=normalize(Tu);
    vec3 d=vec3(dot(V,T),V.y,max(-dot(V,gN),.03));
    // the glass stands back in the wall: the ray is carried to the recessed pane, and where it leaves the
    // opening first it has struck the reveal (jamb, head or sill) and that is drawn in its place
    vec2 rUV=paneUV+d.xy/vec2(wM,hM)*(${RECESS}/d.z);
    vec2 rOut=max(-rUV,rUV-1.);
    if(max(rOut.x,rOut.y)>0.){
      float head=step(rOut.x*wM,rOut.y*hM)*step(1.,rUV.y), sill=step(rOut.x*wM,rOut.y*hM)*step(rUV.y,0.);
      float sunSide=step(0.,(rUV.x-.5)*dot(T,${SUN}));
      vec3 stone=vec3(.6,.55,.46)*(.86+.2*wxNoise(vWPosAO.xy*9.+vWPosAO.zy*7.));
      diffuseColor.rgb=stone*(head>.5?.42:sill>.5?1.05:mix(.62,.95,sunSide));
      sashReveal=1.;
    } else {
    vec3 o=vec3(rUV.x*wM,rUV.y*hM,0.);
    vec3 lo=vec3(-.5-1.8*hh.x,-.95,0.), hi=vec3(wM+.5+1.8*hh.y,hM+.6,2.6+1.6*hh.z);
    vec3 tt=(mix(lo,hi,step(0.,d))-o)/d;
    float t=min(tt.x,min(tt.y,tt.z)); vec3 p=o+d*t, w=(p-lo)/(hi-lo);
    vec3 paint=mix(vec3(.62,.56,.44),vec3(.5,.56,.52),hh.w)+.08*cos(6.28*hh.y+vec3(0.,2.,4.));
    float by=p.y-lo.y;
    vec3 c=paint*.82;
    if(t==tt.y) c=d.y<0. ? vec3(.36,.2,.13)*(.75+.25*step(.04,abs(fract(p.x*3.3)-.5))*step(.04,abs(fract(p.z*3.3)-.5)))
      : vec3(.7,.67,.6)*(1.-.45*step(abs(fract(p.z*1.4)-.5),.09));
    else if(t==tt.z){
      c=paint*(1.-.3*step(by,.95)*step(.5,hh.x));
      c=mix(c,vec3(.05,.04,.035),step(abs(w.x-.22-.5*hh.z),.13)*step(by,2.05));
      c=mix(c,mix(vec3(.3,.2,.1),vec3(.7,.62,.45),step(.06,max(abs(w.x-.72+.4*hh.z)/.09,abs(by-1.6)/.26)*.06+.0)),step(abs(w.x-.72+.4*hh.z),.09)*step(abs(by-1.6),.26));
      c*=.6+.4*smoothstep(0.,.12,min(min(w.x,1.-w.x),min(w.y,1.-w.y)));
    }
    for(int i=0;i<2;i++){
      float fz=hi.z*(i==0?.4:.76), tf=fz/d.z; vec3 q=o+d*tf;
      float qx=q.x-mix(lo.x,hi.x,i==0?.3+.4*hh.w:.14+.72*step(.5,hh.z)), qy=q.y-lo.y;
      float hit=step(tf,t)*step(abs(qx),i==0?.55+.3*hh.x:.4)*step(qy,i==0?.78:1.6+.4*hh.y);
      if(hit>.5){ c=i==0?vec3(.24,.15,.09)*(1.+1.1*smoothstep(.72,.78,qy)):mix(vec3(.3,.2,.12),vec3(.5,.47,.4),step(.5,hh.x))*(.7+.3*step(.012,abs(fract(qy*2.2)-.5))); p=q; t=tf; }
    }
    float lit=step(.74,hh.x);
    vec3 lamp=vec3(1.,.62,.3);
    float fall=mix(.95,.22+.5*lit,smoothstep(0.,1.,p.z/hi.z));
    float pool=(1.-smoothstep(.2,1.5,p.z))*step(p.y-lo.y,.05);
    vec3 room=c*(fall*(.8+.2*w.y)+.9*pool)*mix(vec3(.93,.96,1.),lamp*1.5,lit*.7);
    // at the glass: drapes drawn back, a net curtain, inside shutters, or nothing
    float kind=hh.z, cov=0., fold=.72+.28*sin(rUV.x*wM*44.+hh.x*6.+rUV.y*2.);
    vec3 cloth=mix(vec3(.74,.68,.56),.5+.35*cos(6.28*hh.y+vec3(0.,1.6,3.4)),.35);
    if(kind<.34){ float cw=.1+.2*hh.w+.05*cos(rUV.y*5.+hh.x*9.); cov=max(1.-smoothstep(cw-.03,cw,rUV.x),1.-smoothstep(cw-.03,cw,1.-rUV.x)); }
    else if(kind<.5){ cov=.62; cloth=vec3(.85,.83,.78); fold=.8+.2*sin(rUV.x*wM*90.)+.12*step(.5,fract(rUV.y*hM*30.)); }
    else if(kind<.62){ cov=1.; cloth=vec3(.2,.24,.2); fold=.55+.45*step(.3,fract(rUV.y*hM*14.)); }
    vec3 seen=mix(room,cloth*fold*(.5+.3*lit),cov);
    // dust gathered in the corners and along the bottom rail
    float dust=(1.-smoothstep(0.,.3,min(min(rUV.x,1.-rUV.x)*wM,rUV.y*hM*.7)))*(.5+.5*wxNoise(rUV*vec2(23.,31.)+hh.xy*9.));
    seen=mix(seen,vec3(.5,.46,.38),dust*.32+.05);
    diffuseColor.rgb=vec3(.035)+vec3(.3,.27,.22)*dust*.5;
    sashGlow=seen*(.34+.5*lit*(1.-cov*.5));
    }
    // an edge-on pane has no usable frame: whatever is not a number there is drawn as plain dark glass
    if(!(dot(diffuseColor.rgb,vec3(1.))+dot(sashGlow,vec3(1.))<1e5)){ diffuseColor.rgb=vec3(.04); sashGlow=vec3(0.); sashReveal=0.; }
  }`;
const MIRROR = `
  {
    vec3 gV=normalize(vViewPosition), gR=inverseTransformDirection(reflect(-gV,normal),viewMatrix);
    float F=(.05+.95*pow(1.-clamp(dot(normal,gV),0.,1.),5.))*(1.-sashReveal);
    outgoingLight=outgoingLight*(1.-F)+townGlassSky(gR)*F*.85;
  }
#include <opaque_fragment>`;

export function glassHook(shader) {
  Object.assign(shader.uniforms, townU);
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec2 paneUV;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\npaneUV=uv;');
  shader.fragmentShader = shader.fragmentShader
    .replace('void main() {', DECL + '\nvoid main() {')
    .replace('#include <map_fragment>', '#include <map_fragment>' + ROOM)
    .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=sashGlow;')
    .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,.95,sashReveal);')
    .replace('#include <lights_fragment_end>', sunGlint)
    .replace('#include <opaque_fragment>', MIRROR);
}
