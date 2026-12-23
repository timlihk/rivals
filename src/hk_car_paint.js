// The car program: two families of Central's material library (src/hk_materials.js `compile`), reading the
// finish each vertex carries (src/hk_car_soup.js). carCoat: base coat under a clear lacquer. The lacquer is a
// sharp, calm mirror with a fresnel edge: washed sky above, a soft wall of towers round the horizon, the wet
// road below, drawn as a formula so no cloud or façade stripe wanders over a door. The sun's highlight is the
// light's own lobe (it follows the body's curvature and goes out in shade); metal flake sparkles in it within a
// few metres. Road dirt and dried runs stay low on the sills, beads of rain stand on the horizontal panels.
// carPane: tinted glazing that mirrors the same picture and lets the cabin show faintly through.
import { CENTRAL_SUN } from './hk_sky.js';

const f = (v) => v.toFixed(3);
const DECL = `
varying vec2 vCar;
uniform sampler2D hkPlate;
vec3 carSky(vec3 r){
  vec3 S=vec3(${f(CENTRAL_SUN.x)},${f(CENTRAL_SUN.y)},${f(CENTRAL_SUN.z)});
  float mu=max(dot(r,S),0.), h=r.y;
  float night=clamp(wxFillCol.r*4.,0.,1.), rainD=clamp(wxRain,0.,1.);
  float az=atan(r.z,r.x);
  vec3 plate=textureLod(hkPlate,vec2(az*.159154943+.5,asin(clamp(h,-1.,1.))*.318309886+.5),1.4).rgb;
  vec3 sky=plate*mix(1.05,.62,rainD)*(1.-.82*night)+vec3(1.15,.72,.35)*pow(mu,42.)*(1.-clamp(wxRain*1.2,0.,1.))*(1.-night);
  float line=.20+.07*sin(az*2.+.6)+.04*sin(az*5.+2.);
  float lit=smoothstep(-.2,.7,-dot(normalize(r.xz+1e-4),normalize(S.xz)))*(1.-.65*rainD)*(1.-night);
  float win=.78+.22*step(.35,fract(h*14.+floor(az*5.)*.37))*step(.22,fract(az*26.));
  vec3 town=mix(vec3(.055,.065,.08),vec3(.18,.21,.26),smoothstep(0.,line,h))*win+vec3(.44,.32,.20)*lit*smoothstep(0.,.65*line,h)*.34;
  town=mix(town,vec3(.03,.035,.045),night*.75);
  sky=mix(town,sky,smoothstep(line-.045,line+.045,h));
  vec3 road=mix(vec3(.022,.024,.028),vec3(.095,.10,.115),smoothstep(-.45,0.,h))*(1.-.55*night);
  return mix(road,sky,smoothstep(-.02,.02,h));
}
`;
const COAT = `
float carKind=floor(vCar.y+.5), carRough=vCar.x, carMetal=0., carLac=0.; vec3 carGlow=vec3(0.);
vec3 hkW=vWPosAO, carFn=normalize(cross(dFdx(hkW),dFdy(hkW)));
float carFine=1.-smoothstep(.003,.02,max(length(fwidth(hkW)),.0005));
if(carKind==1.){
  float vert=1.-smoothstep(.45,.8,abs(carFn.y)), u=abs(carFn.x)>abs(carFn.z)?hkW.z:hkW.x;
  float spray=exp(-max(hkW.y-.2,0.)*6.5)*(.4+.6*pn(vec2(u*1.7,hkW.y*4.)))*vert;
  float marks=smoothstep(.45,.9,pn(vec2(u*9.,hkW.y*5.)))*smoothstep(.62,.28,hkW.y)*vert;   // where runs dried: short, low, blotched
  float dirt=clamp(.7*spray+.07*marks,0.,.85);
  diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.15,.14,.125),dirt);
  hkHeight=.0008*smoothstep(.73,.83,pn(hkW.xz*170.))*smoothstep(.6,.85,abs(carFn.y))*carFine*step(.05,wxWet)*hkMirrorFx.z;
  if(abs(vCar.x-.2)<.01){ // a coach side: sheet panels with their seams and beading, one or two repainted, traffic film to waist height, runs under the windows
    float pid=floor(u/1.22), sx=abs(fract(u/1.22)-.5)*1.22, nr=1.-smoothstep(.004,.03,max(length(fwidth(hkW)),.0005));
    float seam=(1.-smoothstep(.003,.008,.61-sx))*vert*nr;
    diffuseColor.rgb*=(.93+.14*ph(vec2(pid,floor(hkW.y/1.9))))*(1.-.5*seam);
    float film=smoothstep(1.3,.3,hkW.y)*(.35+.65*pn(vec2(u*1.1,hkW.y*2.5)))*vert, runs=smoothstep(.55,.9,pn(vec2(u*14.,hkW.y*.9)))*(.5+.5*pn(vec2(u*.7,3.)))*vert;
    dirt=clamp(dirt+.42*film+.16*runs,0.,.9); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.16,.15,.135),.42*film+.16*runs);
    hkHeight+=.0015*seam;
  }
  carRough=mix(vCar.x,.62,dirt); carLac=1.-.85*dirt;
  float carAa=max(length(fwidth(hkW)),.001);
  if(carAa<.04){
    if(abs(vCar.x-.2)<.01){
      vec4 dmgC=paintDamage(vec2(u,hkW.y),.34*vert,carAa);
      diffuseColor.rgb=paintWorn(diffuseColor.rgb,dmgC,carAa<.025?pn(vec2(u,hkW.y)*73.):.5);
      carRough=paintRough(carRough,dmgC); carLac*=1.-.75*max(dmgC.x,dmgC.y*.5);
    }else if(hkW.y<.48){
      float sillC=(1.-smoothstep(.16,.48,hkW.y))*vert;
      if(sillC>.02){
        vec4 dmgS=paintDamage(vec2(u,hkW.y),.14*sillC,carAa);
        diffuseColor.rgb=paintWorn(diffuseColor.rgb,dmgS,.5);
        carRough=paintRough(carRough,dmgS); carLac*=1.-.6*dmgS.x;
      }
    }
  }
}else if(carKind==2.) carMetal=1.;
else if(carKind==3.){ carGlow=diffuseColor.rgb*vCar.x*1.35; carRough=.3; }
else if(carKind==4.) diffuseColor.rgb*=.7;
`;
const FLAKE = `
vec3 carN=normal;
if(carKind==1.){
  vec3 c=floor(hkW*1900.);
  normal=normalize(normal+(vec3(ph(c.xy+c.z*7.3),ph(c.yz+c.x*5.1+3.),ph(c.zx+c.y*9.7+11.))-.5)*.045*carFine*(1.-smoothstep(1.,4.5,length(vViewPosition))));
}`;
const LACQUER = `
{
  vec3 cV=normalize(vViewPosition), cR=inverseTransformDirection(reflect(-cV,carN),viewMatrix);
  if(carKind==1.){
    float F=(.07+.93*pow(1.-clamp(dot(carN,cV),0.,1.),5.))*carLac;
    outgoingLight=(outgoingLight-reflectedLight.indirectSpecular)*(1.-F)+carSky(cR)*F;
  }else if(carKind==2.) outgoingLight+=carSky(cR)*diffuseColor.rgb*(1.-.6*carRough)-reflectedLight.indirectSpecular;
  else if(carKind==4.) outgoingLight*=.55;
}
#include <opaque_fragment>`;
const PANE = `
vec3 hkW=vWPosAO, carFn=normalize(cross(dFdx(hkW),dFdy(hkW)));
hkHeight=.0008*smoothstep(.72,.82,pn(hkW.xz*170.))*smoothstep(.45,.8,abs(carFn.y))*(1.-smoothstep(.003,.02,max(length(fwidth(hkW)),.0005)))*step(.05,wxWet)*hkMirrorFx.z;
`;
const GLAZE = `
{
  vec3 cV=normalize(vViewPosition), cR=inverseTransformDirection(reflect(-cV,normal),viewMatrix);
  float F=gl_FrontFacing?.085+.915*pow(1.-abs(dot(normal,cV)),5.):0.;
  vec3 spec=gl_FrontFacing?reflectedLight.directSpecular:vec3(0.);
  float a=1.-(1.-vCar.x)*(1.-F);
  outgoingLight=((outgoingLight-reflectedLight.directSpecular-reflectedLight.indirectSpecular)*vCar.x*(1.-F)+carSky(cR)*F+spec)/a;
  diffuseColor.a=a;
}
#include <opaque_fragment>`;

export const CAR_FAMILY = { carCoat: 1, carPane: 1 };
// Called by the library's compile step after its own edits (fs: the fragment text so far).
export function carShader(family, shader, fs) {
  shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vCar;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvCar=uv;');
  const coat = family === 'carCoat';
  fs = fs.replace('void main() {', DECL + 'void main() {').replace('#include <color_fragment>', '#include <color_fragment>\n' + (coat ? COAT : PANE))
    .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=' + (coat ? 'carRough' : '.04') + ';')
    .replace('#include <opaque_fragment>', coat ? LACQUER : GLAZE);
  if (coat) fs = fs.replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor=carMetal;')
    .replace('vec2(dFdx(hkHeight),dFdy(hkHeight)));', 'vec2(dFdx(hkHeight),dFdy(hkHeight)));' + FLAKE)
    .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=carGlow;');
  return fs;
}
