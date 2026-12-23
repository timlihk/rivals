// A transient HDR sky plate rendered from two cloud layers. Only the inexpensive spherical lookup
// runs during play. The directional light, cloud rim and reflected solar disc share a direction.
import * as THREE from 'three';
import { airU, scattering } from './pier_air.js';
import { TOWN_SUN } from './town_sun.js';

// Radiance, sun illuminance, fog, indirect fill and film balance are authored together.
export const DAYLIGHT = {
  // One dominant light: a low sun (12.5 degrees) many times brighter than the cool sky fill.
  // meter: exposure from the rendered image (src/exposure_meter.js); curve: S-curve of the final pass.
  pier: { dir: new THREE.Vector3(.9115,.2164,.3498).normalize(), sun:[1,.66,.37], intensity:10.5,
    fog:[.43,.50,.60], density:.0054, fill:.48, exposure:.86, grade:[1.015,1,.985,.97],
    film: { shadows:[.76,1,1.18], highlights:[1.12,.99,.77], lift:[.0058,.0085,.0125],
      gain:.80, saturation:.93, bloom:.105, curve:.24 },
    ground:[.15,.13,.105], sky:[.68,.72,.79], hemi:[.64,.72,.83], bounce:[.185,.15,.118],
    grain:.38, ca:.42, mist:1.8, shaft:1, clouds:0, curve:.34, toe:2.6, meter:{ref:.09}, glare:1, damp:.6, aoAmbient:.85 },
  // Old Town: the same language at 17.8 degrees, an evening with a broken deck coming in over the roofs. Warm dust
  // instead of sea haze, so the fog stays warm and the far street ends fade into it; the fill is the cool sky only
  // and is kept low against the sun (the shade of the lanes is deep and blue, the lit fronts carry the picture);
  // the paving's bounce comes from the GI bake (ground). density also sets how far bots see on this map: unchanged.
  town: { dir: new THREE.Vector3(...TOWN_SUN.dir), sun:[1,.68,.40], intensity:10.5,
    fog:[.80,.74,.66], density:.0046, fill:1.5, exposure:.31, grade:[1.012,1,.985,.90],
    film: { shadows:[.78,.99,1.19], highlights:[1.12,1,.79], lift:[.006,.0082,.012],
      gain:.72, saturation:.83, bloom:.092, curve:.29 },
    ground:[.58,.49,.38], sky:[.60,.68,.84], hemi:[.60,.69,.86], bounce:[.40,.32,.22],
    grain:.29, ca:.15, mist:1.7, shaft:1, clouds:.22, haze:1, tabletMist:5,
    curve:.34, toe:.9, meter:{ref:.36}, overcastExp:.53, envTint:[.93,.97,1.04], envCap:1.5, glare:.7, damp:.35, aoAmbient:.85,
    // the sun's shadow box is 113 m wide and 44 m high in light space: a map half as high keeps its finer axis finer
    shadowFit:{ size:[3072,1536] } },
};
const plateFS = `
varying vec2 st;
uniform vec3 sun; uniform float fair;
float hash3(vec3 p) {
  p = fract(p * vec3(.1031,.1030,.0973));
  p += dot(p,p.yxz+33.33);
  return fract((p.x+p.y)*p.z);
}
float noise3(vec3 p) {
  vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(mix(hash3(i),hash3(i+vec3(1,0,0)),f.x),mix(hash3(i+vec3(0,1,0)),hash3(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(hash3(i+vec3(0,0,1)),hash3(i+vec3(1,0,1)),f.x),mix(hash3(i+vec3(0,1,1)),hash3(i+1.),f.x),f.y),f.z);
}
float cloud(vec3 p) {
  vec3 q=p*vec3(1.05,1.20,1.12); q.xz+=.76*vec2(noise3(p*1.7),noise3(p*1.41+4.));
  float v=noise3(q)*.47; q=q*2.05+7.31;
  v+=noise3(q)*.265; q=q*2.06-5.63;
  v+=noise3(q)*.155; q=q*2.07+2.13;
  return v+noise3(q)*.08+noise3(q*2.12)*.04+noise3(q*4.31)*.023;
}
// Rounded lobes sharing a condensation base. Periodic longitude makes the
// panorama seamless. The changing angular height stacks smaller banks near
// the horizon; high latitudes dissolve into the continuous upper field.
float billows(vec2 uv,vec3 d) {
  vec2 distortion=vec2(cloud(d*5.6+2.),cloud(d*5.2-8.))-.5;
  vec2 cell=uv+distortion*.62, base=floor(cell), f=fract(cell);
  float bank=0.;
  for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++) {
    vec2 k=vec2(i,j),id=base+k;id.x=mod(id.x,12.);
    float a=hash3(vec3(id,17.)),b=hash3(vec3(id,4.));
    vec2 v=f-k-vec2(.22+.57*a,.22+.52*b);
    float height=.27+.42*hash3(vec3(id,2.));
    float width=.38+.52*a;
    float belly=max(v.y,-v.y*1.42);
    vec2 u=vec2(v.x/width,belly/height);
    float core=1.-dot(u,u);
    bank=max(bank,core*smoothstep(.12,.58,b));
  }
  return bank;
}
void main() {
  float az=(st.x-.5)*6.2831853, el=(st.y-.5)*3.14159265;
  vec3 d=vec3(cos(el)*cos(az),sin(el),cos(el)*sin(az));
  if(d.y<-.12){gl_FragColor=vec4(.10,.125,.13,1.);return;}
  float h=max(0.,d.y), mu=clamp(dot(sun,d),0.,1.);
  vec3 horizon=mix(vec3(.47,.60,.73),vec3(1.43,1.10,.78),pow(mu,6.));
  vec3 sky=mix(horizon,vec3(.066,.15,.275),1.-exp(-4.2*h));
  if(fair>0.) sky=mix(horizon,vec3(.078,.222,.44),1.-exp(-4.8*h));
  sky+=vec3(.92,.57,.29)*pow(mu,76.)+vec3(2.5,1.7,.86)*pow(mu,640.);
  // Sample curved cloud sheets in direction space. Spacing stays finite at the
  // horizon. Two displaced samples in the lighting direction describe the
  // thickness of a bank and the soft shadow that it casts onto its lower face.
  vec3 q=d*vec3(3.15,5.2,3.15)+vec3(1.8,7.3,4.9);
  float high=cloud(d*vec3(4.1,7.2,4.1)-vec3(5.,.8,1.2));
  float veil=smoothstep(.48,.69,high)*.40;
  sky=mix(sky,vec3(.66,.75,.88)+vec3(.60,.28,.095)*pow(mu,3.),veil);
  vec2 cell=vec2(st.x*12.,log(1.+h*3.6)*3.1+.34);
  float mound=billows(cell,d);
  float body=cloud(q), fringe=noise3(q*6.4+vec3(2.,4.,-9.));
  // The lobes only bias a continuous turbulent density. Their rims erode
  // into the surrounding layer instead of tracing individual ellipses.
  float mass=body+(mound-.43)*.16*(1.-smoothstep(.65,.98,h))+.043*(fringe-.5);
  float bank=smoothstep(.418,.605,mass-fair*.068);
  float edge=cloud(q+sun*.31+vec3(0.,-.08,0.));
  float relief=clamp(.48+4.4*(body-edge)+.15*(1.-mound),0.,1.);
  float depth=smoothstep(.43,.69,mass);
  float transmission=exp(-3.4*max(0.,edge-.40)-2.7*max(0.,cloud(q+sun*.79)-.43));
  float facing=pow(mu,3.);
  vec3 base=mix(vec3(.185,.218,.28),vec3(.51,.54,.59),relief);
  float warmEdge=(.25+.75*relief)*(.45+.55*(1.-depth))*(.52+.48*transmission);
  vec3 bankLight=base+vec3(1.60,.79,.33)*(.13+.87*facing)*warmEdge;
  bankLight+=vec3(.65,.39,.20)*facing*exp(-h*5.)*(1.-.6*mound);
  bankLight+=fair*vec3(.40,.45,.49)*(.40+.60*relief);
  float T=1.-bank*smoothstep(-.012,.105,d.y)*.97;
  sky=mix(bankLight,sky,T);
  sky+=vec3(.76,.39,.16)*exp(-(1.-mu)*215.)*(.22+.78*T);
  sky+=vec3(27.,19.,10.)*smoothstep(.999939,.999973,mu)*max(.10,T);
  sky=mix(sky,horizon,.54*exp(-h*16.));
  sky=mix(vec3(.10,.125,.13),sky,smoothstep(-.11,-.008,d.y));
  gl_FragColor=vec4(sky,1.);
}`;

// Old Town's plate: late light through dust. Pale straw horizon, a grey-blue zenith between the banks of a
// broken deck, a wide warm aureole. A text variant, so the other maps compile the plate program above unchanged.
// Anchors carry no indentation: the build squeezes shader text.
const edit = (text, from, to) => { if (!text.includes(from)) throw new Error('sky plate: ' + from); return text.replace(from, to); };
const hazeFS = [
  ['sky+=vec3(.92,.57,.29)*pow(mu,76.)', `    vec3 low=mix(vec3(.50,.62,.80),vec3(1.45,1.04,.64),pow(mu,5.));
    sky=mix(low,mix(vec3(.085,.155,.30),vec3(.29,.33,.40),.16+.5*mu),1.-exp(-3.1*h));
    sky+=vec3(1.05,.60,.26)*pow(mu,34.)*exp(-h*2.2);
    horizon=low;
  sky+=vec3(.92,.57,.29)*pow(mu,76.)`],
  ['float bank=smoothstep(.418,.605,mass-fair*.068);', 'float bank=.93*smoothstep(.418,.605,mass-fair*.068+.026);'],
  ['sky=mix(sky,horizon,.54*exp(-h*16.));', 'sky=mix(sky,horizon,.86*exp(-h*7.5));'],
  ['sky+=vec3(.76,.39,.16)*exp(-(1.-mu)*215.)', 'sky+=vec3(.42,.22,.09)*exp(-(1.-mu)*300.)'],
].reduce((text, [from, to]) => edit(text, from, to), plateFS);

// The deck of the hour after rain (Nam Wai, Hillside School: light.deck): the same banks grown together until the
// blue between them is the smaller part, a zenith greyed by humidity, grey-violet undersides. A text variant.
const deckFS = [
  ['vec3 sky=mix(horizon,vec3(.066,.15,.275),1.-exp(-4.2*h));', 'vec3 sky=mix(horizon,vec3(.082,.135,.215),1.-exp(-3.6*h));'],
  ['float bank=smoothstep(.418,.605,mass-fair*.068);', 'float bank=smoothstep(.385,.57,mass);'],
  ['vec3 base=mix(vec3(.185,.218,.28),vec3(.51,.54,.59),relief);', 'vec3 base=mix(vec3(.20,.215,.255),vec3(.50,.52,.56),relief);'],
].reduce((text, [from, to]) => edit(text, from, to), plateFS);

const plateFSOf = (light) => (light.deck ? deckFS : plateFS);

export function cloudPlate(renderer, width, light) {
  const target = new THREE.WebGLRenderTarget(width, width / 2, {
    type: THREE.HalfFloatType, depthBuffer: false, wrapS: THREE.RepeatWrapping,
    // The dome and PMREM source both sample explicit level zero.
    generateMipmaps: false, minFilter: THREE.LinearFilter,
  });
  target.texture.name = 'Cloud radiance';
  const mat = new THREE.ShaderMaterial({ uniforms: { sun: {value: light.dir}, fair:{value:light.clouds} },
    vertexShader: 'varying vec2 st; void main(){ st=uv; gl_Position=vec4(position.xy,0.,1.); }',
    fragmentShader: light.haze ? hazeFS : plateFSOf(light), depthTest:false, depthWrite:false });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2,2), mat);
  const previous = renderer.getRenderTarget();
  renderer.setRenderTarget(target);
  renderer.render(quad, new THREE.Camera());
  renderer.setRenderTarget(previous);
  quad.geometry.dispose(); mat.dispose();
  return target;
}

// tint (optional, a map's daylight.envTint): the image-based fill is the sky without the sun's aureole, so a
// hazy plate does not pour warm light into the shade; a text variant, the plain dome's program is unchanged.
export function cloudDome(vs, plate, cap, tint = null) {
  const lit = tint ? `min(textureLod(plate,st,0.).rgb,vec3(limit))*vec3(${tint.map((v) => v.toFixed(3)).join(',')})` : 'min(textureLod(plate,st,0.).rgb,vec3(limit))';
  return new THREE.ShaderMaterial({ side:THREE.BackSide, depthWrite:false, fog:false, vertexShader:vs,
    uniforms:{ ...airU, plate:{value:plate}, limit:{value:cap} },
    fragmentShader:`#include <packing>
    ${scattering}
    uniform sampler2D plate; uniform float limit; varying vec3 vW;
    void main(){ vec3 d=normalize(vW-cameraPosition);
      vec2 st=vec2(atan(d.z,d.x)*.159154943+.5,asin(clamp(d.y,-1.,1.))*.318309886+.5);
      gl_FragColor=vec4(${lit}+(limit>4.?saltAir(d,48.):vec3(0.)),1.); }` });
}
