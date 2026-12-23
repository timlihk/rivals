// Sky and light of Headland Park. One idea carried through everything: a bright afternoon at a seaside theme
// park, the sun over the sea to the south-south-west, fair-weather cumulus in a blue sky, the paving still
// drying in places after a shower. The sun is 29 degrees up, so the terraces throw clear shadows north, the
// retaining walls (they face the sea) take the light full on and the sea carries a glitter path toward the islands. The teams look
// east and west along the promenades, so the sun is on both players' flank (about 75 degrees off either line).
// The sky is a radiance plate drawn once (the Harbour Pier machinery, src/pier_sky.js): the dome lookup, the
// image-based light and the reflections all read the same picture as the directional light.
import * as THREE from 'three';
import { parkEffects } from './oceanpark_fx.js';
import { RENDER } from './config_render.js';

export const PARK_SUN = new THREE.Vector3(-0.24, 0.527, 0.92).normalize();
export const PARK_LIGHT = Object.freeze({
  sun: [1.0, 0.90, 0.74], sunI: 6.3,
  fog: [0.62, 0.74, 0.90], fogD: 0.00022,
  env: 1.0, exposure: 0.92,
  grade: [1.015, 1.0, 0.985, 1.10],
  ground: [0.25, 0.24, 0.21], skyE: [0.50, 0.70, 1.0],
  hemi: [0.50, 0.69, 0.98], hemiGround: [0.23, 0.22, 0.19],
});

// FOG / SUNK: the scene fog colour and the fog's sun in-scatter (RENDER.fog.sunK x sun colour), so the plate's
// horizon is the colour distant geometry fades to.
const v3 = (c, k = 1) => `vec3(${c.map((v) => (v * k).toFixed(4)).join(',')})`;
const plateFS = () => `
#define FOG ${v3(PARK_LIGHT.fog)}
#define SUNK ${v3(PARK_LIGHT.sun, RENDER.fog.sunK)}
varying vec2 st;
uniform vec3 sun;
float h3(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.x+p.y)*p.z);}
float n3(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+1.),f.x),f.y),f.z);}
float fbm(vec3 p){float v=0.,a=.5;for(int i=0;i<6;i++){v+=a*n3(p);p=p*2.03+vec3(7.3,1.7,4.1);a*=.5;}return v;}
// Density of the cumulus deck at a point of its layer (flat layer seen in perspective: banks crowd and
// flatten toward the horizon, as trade-wind cumulus over open water does).
float deck(vec2 p,float cover){
  vec3 q=vec3(p,.0);
  float warp=n3(q*.55+3.)*1.6;
  float base=fbm(vec3(p*.62+warp*.35,1.3));
  float lobes=fbm(vec3(p*1.9-warp*.2,5.7));
  return smoothstep(cover,cover+.21,base*.78+lobes*.30);
}
void main(){
  float az=(st.x-.5)*6.2831853, el=(st.y-.5)*3.14159265;
  vec3 d=vec3(cos(el)*cos(az),sin(el),cos(el)*sin(az));
  float h=max(0.,d.y), mu=clamp(dot(sun,d),0.,1.);
  // clear air: deep zenith, a pale wet horizon that warms toward the sun's azimuth
  float toSun=pow(mu,4.);
  vec3 horizon=mix(vec3(.66,.90,1.22),vec3(1.40,1.28,1.10),toSun);
  vec3 zenith=mix(vec3(.060,.230,.700),vec3(.10,.28,.72),toSun);
  vec3 sky=mix(horizon,zenith,1.-exp(-3.3*h));
  sky+=vec3(1.0,.80,.52)*pow(mu,48.)*.7+vec3(2.2,1.8,1.25)*pow(mu,420.);
  // high ice cloud, combed by the wind. The layer is flat, so anything straight in it becomes a fan of ruled lines
  // from one point of the horizon (it read as a rendering fault): the comb is only about 2:1 and the layer is
  // warped first, so the wisps curl and no two run parallel for long.
  vec2 hp=d.xz/(d.y+.22);
  vec2 hw=hp+(vec2(n3(vec3(hp*.8,4.)),n3(vec3(hp*.8+7.,11.)))-.5)*1.1;
  float cirrus=fbm(vec3(hw.x*.62+hw.y*.5,hw.y*1.45-hw.x*.35,9.))*fbm(vec3(hp*.31,2.));
  float ice=smoothstep(.20,.46,cirrus)*smoothstep(.02,.28,d.y)*.14;
  sky=mix(sky,vec3(.84,.90,.99)+vec3(.60,.46,.28)*pow(mu,3.),ice);
  // cumulus deck
  vec2 cp=d.xz/(d.y+.105)*1.15+vec2(4.2,-1.7);
  float cover=.56+.05*smoothstep(.55,.05,d.y);
  float dens=deck(cp,cover);
  vec2 toward=normalize(sun.xz)*.34;
  float shade=deck(cp+toward,cover-.05), shade2=deck(cp+toward*2.3,cover-.05);
  float lit=exp(-1.9*shade-1.1*shade2);
  float thick=smoothstep(.15,.95,dens);
  vec3 dark=mix(vec3(.40,.46,.58),vec3(.56,.62,.74),1.-thick);
  vec3 bright=vec3(1.62,1.56,1.46)+vec3(.70,.50,.24)*pow(mu,2.5);
  vec3 cloud=mix(dark,bright,lit*(.35+.65*(1.-.55*thick)));
  cloud+=vec3(1.9,1.55,1.0)*pow(mu,10.)*(1.-thick)*.5;      // silver lining toward the sun
  float fade=smoothstep(.0,.085,d.y);
  float a=dens*fade*.96;
  sky=mix(sky,cloud,a);
  // the sun's disc shows through thin cloud only
  sky+=vec3(30.,22.,12.5)*smoothstep(.99992,.99997,mu)*max(.06,1.-a*1.4);
  sky+=vec3(.95,.75,.48)*exp(-(1.-mu)*150.)*(.3+.7*(1.-a));
  // sea haze: the last degrees dissolve into the same lit fog the far sea and the islands fade into
  vec3 hazed=FOG*(1.+SUNK*pow(mu,6.));
  sky=mix(sky,hazed,exp(-h*17.));
  // below the horizon: hazed sea out to the islands, then the park's own ground for the bounce light
  vec3 sea=mix(hazed,vec3(.09,.22,.34)+vec3(.26,.22,.15)*toSun,smoothstep(-.035,-.12,d.y));
  vec3 ground=vec3(.185,.172,.150);
  vec3 below=mix(sea,ground,smoothstep(-.10,-.32,d.y));
  gl_FragColor=vec4(mix(below,sky,smoothstep(-.012,.004,d.y)),1.);
}`;

// Draws the park's HDR radiance plate once for src/sky.js PROC_SKY.
export function parkSkyPlate(renderer, width) {
  const target = new THREE.WebGLRenderTarget(width, width / 2, {
    type: THREE.HalfFloatType, depthBuffer: false, wrapS: THREE.RepeatWrapping,
    generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter,
  });
  target.texture.name = 'Headland sky radiance';
  const mat = new THREE.ShaderMaterial({
    uniforms: { sun: { value: PARK_SUN } },
    vertexShader: 'varying vec2 st; void main(){ st=uv; gl_Position=vec4(position.xy,0.,1.); }',
    fragmentShader: plateFS(), depthTest: false, depthWrite: false,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  const previous = renderer.getRenderTarget();
  renderer.setRenderTarget(target);
  renderer.render(quad, new THREE.Camera());
  renderer.setRenderTarget(previous);
  quad.geometry.dispose();
  mat.dispose();
  return target;
}

// Registered in src/sky.js PROC_SKY so lighting, shadow fit and post tone/meter read one table.
export const PARK_SKY = {
  plate: parkSkyPlate,
  sunDir: PARK_SUN,
  sunColor: PARK_LIGHT.sun, sunIntensity: PARK_LIGHT.sunI,
  fogColor: PARK_LIGHT.fog, fogD: PARK_LIGHT.fogD,
  sightFog: 0.0004,
  envIntensity: PARK_LIGHT.env, exposure: PARK_LIGHT.exposure, grade: PARK_LIGHT.grade,
  ground: PARK_LIGHT.ground, skyE: PARK_LIGHT.skyE,
  hemi: PARK_LIGHT.hemi, hemiGround: PARK_LIGHT.hemiGround,
  grain: 0.30, ca: 0.30, curve: 0.34, toe: 2.35, meter: { ref: 0.12 }, glare: 1.0, damp: 0.45, aoAmbient: 0.88,
  shadow: { reach: 120, casterTop: 42 },
  fx: parkEffects,
};
