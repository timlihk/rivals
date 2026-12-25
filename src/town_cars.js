// Old Town's parked vehicles stood in the street: the shapes of src/town_car_shapes.js under Town's own paint
// and glass. Two materials for all of them: the body (old lacquer gone a little flat, the evening sky and the
// sunlit fronts across the street in it, road dust on the sills and a film on the flat panels, bright metal,
// rubber) and the glazing (tinted, mirroring the same picture, dusty low down). Drawn only: the collider is
// the map's own (src/prefabs.js `car`, unchanged).
// Each vehicle also carries its own frame (carA: where a point is on that vehicle, and its half width; carB:
// the x of its door gaps and its sill; carC: its belt height), so the paint shader can shade the panels either
// side of a shut line.
import * as THREE from 'three';
import { withAO } from './materials.js';
import { TOWN_SKY_GLSL } from './town_glass.js';
import { townU } from './town_history.js';
import { sunGlint } from './town_wet.js';
import { townCarTemplate, townCarLines } from './town_car_shapes.js';
import { vehicleModel } from './vehicle_models.js';

const DECL = `
varying vec2 vCar; varying vec4 vCarA; varying vec4 vCarB; varying float vCarC;
uniform float townDetail;
${TOWN_SKY_GLSL}
float tcH(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
float tcN(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(tcH(i),tcH(i+vec2(1,0)),f.x),mix(tcH(i+vec2(0,1)),tcH(i+vec2(1,1)),f.x),f.y); }
`;
const COAT = `
float carKind=floor(vCar.y+.5), carRough=vCar.x, carMetal=0., carLac=0.; vec3 carGlow=vec3(0.);
{
  vec3 w=vWPosAO, fn=normalize(cross(dFdx(w),dFdy(w)));
  float lvl=smoothstep(.55,.9,abs(fn.y)), u=abs(fn.x)>abs(fn.z)?w.z:w.x;
  float spray=exp(-max(w.y-.14,0.)*8.)*(.45+.55*tcN(vec2(u*2.3,w.y*5.)))*(1.-lvl);
  float film=lvl*(.08+.22*tcN(w.xz*3.1))+.1*tcN(vec2(u*1.3,w.y*9.))*(1.-lvl);
  float dust=clamp(.6*spray+film,0.,.9)*(carKind==3.?.3:1.);
  if(carKind==1.){
    float fade=.5+.5*tcN(w.xz*1.7+w.y);
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(dot(diffuseColor.rgb,vec3(.33)))*1.25+.03,.18*fade*lvl+.06);   // sun-bleached on top
    carLac=1.-.9*dust; carRough=mix(vCar.x+.1,.7,dust);
    if(townDetail>.9){
      // every door is its own panel: the paint beside its shut line lies in its shadow and has lost its gloss
      float pSide=smoothstep(.45,.7,abs(vCarA.z)/vCarA.w)*smoothstep(vCarB.w-.03,vCarB.w+.01,vCarA.y)*(1.-smoothstep(vCarC-.03,vCarC,vCarA.y));
      float pGap=min(min(abs(vCarA.x-vCarB.x),abs(vCarA.x-vCarB.y)),abs(vCarA.x-vCarB.z));
      float pAo=exp(-pGap/.016)*pSide;
      diffuseColor.rgb*=1.-.30*pAo;
      carLac*=1.-.7*pAo;
    }
    carRough=mix(carRough,min(carRough,.10),wxWet*.85);
    carLac=mix(carLac,1.,wxWet*.75);
  }else if(carKind==2.) carMetal=1.;
  else if(carKind==3.){ carGlow=diffuseColor.rgb*vCar.x*.12; carRough=.25; }
  diffuseColor.rgb=mix(diffuseColor.rgb,mix(vec3(.47,.41,.33),vec3(.18,.16,.14),wxWet*.7),dust*(carKind==4.?0.:1.));
}`;
const LACQUER = `
{
  vec3 cV=normalize(vViewPosition), cR=inverseTransformDirection(reflect(-cV,normal),viewMatrix);
  if(carKind==1.){
    float F=(.045+.955*pow(1.-clamp(dot(normal,cV),0.,1.),5.))*carLac;
    outgoingLight=outgoingLight*(1.-F)+townGlassSky(cR)*F*.8;
  }else if(carKind==2.) outgoingLight+=townGlassSky(cR)*diffuseColor.rgb*(1.-.6*carRough)*.7;
  else if(carKind==4.) outgoingLight*=.5;
}
#include <opaque_fragment>`;
const GLAZE = `
{
  vec3 cV=normalize(vViewPosition), cR=inverseTransformDirection(reflect(-cV,normal),viewMatrix);
  float F=gl_FrontFacing?.07+.93*pow(1.-abs(dot(normal,cV)),5.):0.;
  float dustG=.35*exp(-max(vWPosAO.y-.86,0.)*7.)*tcN(vWPosAO.xz*4.+vWPosAO.y*3.)+.1*tcN(vWPosAO.xz*9.);
  float op=mix(vCar.x,1.,.66); // tinted glass: the cabin is a dark shape behind it, not a showcase
  float a=1.-(1.-op)*(1.-F)*(1.-dustG);
  outgoingLight=(mix(outgoingLight*vCar.x,vec3(.42,.37,.3)*(outgoingLight+.25),dustG)*(1.-F)+townGlassSky(cR)*F*.9)/max(a,.05);
  diffuseColor.a=a;
}
#include <opaque_fragment>`;

function hook(coat) {
  return (shader) => {
    Object.assign(shader.uniforms, townU);
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vCar; varying vec4 vCarA; varying vec4 vCarB; varying float vCarC;\nattribute vec4 carA; attribute vec4 carB; attribute float carC;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCar=uv; vCarA=carA; vCarB=carB; vCarC=carC;');
    let fs = shader.fragmentShader.replace('void main() {', DECL + 'void main() {').replace('#include <lights_fragment_end>', sunGlint).replace('#include <opaque_fragment>', coat ? LACQUER : GLAZE);
    if (coat) fs = fs.replace('#include <color_fragment>', '#include <color_fragment>\n' + COAT)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=carRough;')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor=carMetal;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=carGlow;');
    else fs = fs.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=.05;');
    shader.fragmentShader = fs;
  };
}
function finishes(M) {
  if (!Object.hasOwn(M, 'townCar')) {
    const coat = withAO(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4 }), 'town-car-coat', hook(true));
    const pane = withAO(new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide }), 'town-car-pane', hook(false));
    coat.name = 'town/car body'; pane.name = 'town/car glazing'; pane.userData.noShadow = true;
    M.townCar = { coat, pane };
  }
  return M.townCar;
}

const _c = new THREE.Color();
function stand(t, x, z, ry, rgb, lines) {
  const cs = Math.cos(ry), sn = Math.sin(ry), n = t.z.length, P = new Float32Array(n * 3), N = new Float32Array(n * 3), C = t.c.slice();
  const A = new Float32Array(n * 4), B = new Float32Array(n * 4), D = new Float32Array(n);
  const paint = _c.setRGB(...rgb, THREE.SRGBColorSpace).toArray();
  for (let i = 0; i < n; i++) {
    const k = i * 3;
    P[k] = x + t.p[k] * cs + t.p[k + 2] * sn; P[k + 1] = t.p[k + 1]; P[k + 2] = z - t.p[k] * sn + t.p[k + 2] * cs;
    N[k] = t.n[k] * cs + t.n[k + 2] * sn; N[k + 1] = t.n[k + 1]; N[k + 2] = -t.n[k] * sn + t.n[k + 2] * cs;
    if (t.z[i]) C.set(paint, k);
    A[k] = t.p[k]; A[k + 1] = t.p[k + 1]; A[k + 2] = t.p[k + 2]; A[k + 3] = lines.halfWidth;
    B[k] = lines.gaps[0]; B[k + 1] = lines.gaps[1]; B[k + 2] = lines.gaps[2]; B[k + 3] = lines.sill; D[i] = lines.belt;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  g.setAttribute('color', new THREE.BufferAttribute(C, 3)); g.setAttribute('uv', new THREE.BufferAttribute(t.u.slice(), 2)); g.setIndex(new THREE.BufferAttribute(t.i.slice(), 1));
  g.setAttribute('carA', new THREE.BufferAttribute(A, 4)); g.setAttribute('carB', new THREE.BufferAttribute(B, 4)); g.setAttribute('carC', new THREE.BufferAttribute(D, 1));
  return g;
}

// One vehicle at (x, z) heading ry (its nose along +x when ry = 0). kind: 'hatch' | 'truck'; rgb: its paint (sRGB).
// The modelled hatchback (src/vehicle_models.js, three paints) nearest to a colour: red, blue, or the pale one.
const hatchOf = ([r, g, bl]) => (r > g * 1.6 && r > bl * 1.6 ? 'f4_hatch' : bl > r * 1.25 ? 'f4_hatch_c' : 'f4_hatch_b');
const HATCH_LEN = 3.7; // of 3.49: with the model's own stretch it nearly fills the 4.4 m box the map collides with

// model: true where a player can walk up to it: the modelled hatchback with its breakable glass when the page has
// it (packs). Returns the model's key then, so the caller can mark its collider (paneShell).
export function townCar(b, M, x, z, ry, rgb, kind = 'hatch', model = false) {
  if (model && kind === 'hatch') {
    const key = hatchOf(rgb);
    if (vehicleModel(b, key, x, 0, z, ry, HATCH_LEN, true)) return key;
  }
  const A = finishes(M);
  const lines = townCarLines(kind);
  townCarTemplate(kind).forEach((m, i) => { if (m.i.length) b.add(i ? A.pane : A.coat, stand(m, x, z, ry, rgb, lines)); });
  return null;
}
