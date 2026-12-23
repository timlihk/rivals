// PEAKREAL sky: the photographed sky (Poly Haven kloofendal 38d, rolled so its sun stands on PEAK_SUN's
// bearing) painted into The Peak's plate, so the visible dome and the image-based light both come from it.
// The sun light, its colour, the exposure and the fog stay those of PEAK_LOOK: the photo's sky is scaled so
// it lights level ground as the generated plate did (SKY.gain), and the plate's warm haze band is kept in
// part over the horizon so the photo meets the same fog. Below the photo's lowest row the plate's ground
// value takes over, as before.
// The visible dome samples the photo itself (up to 4096 x 1068, sharper than the 2048-wide plate); the
// plate keeps the IBL's copy.
import * as THREE from 'three';
import { SKY } from './peak_real_config.js';
import { PEAK_REAL_META } from './peak_real_meta.js';
import { cloudDome } from './pier_sky.js';
import { PEAK_LOOK } from './peak_fx.js';

const META = PEAK_REAL_META.sky;
const f = (v) => (Number.isInteger(v) ? v.toFixed(1) : String(+v.toFixed(6)));
const v3 = (a) => `vec3(${a.map(f).join(',')})`;

// The photo's radiance in direction d (GLSL), scaled to the Peak's light, with the plate's haze and ground.
const PHOTO_GLSL = `
uniform sampler2D pkPhoto; uniform vec3 pkSun;
const float pkElMin=${f((META?.elMin ?? -4) * Math.PI / 180)}, pkInvK=${f(1 / (META?.k || 1))}, pkGain=${f(SKY.gain)};
vec3 pkPhotoSky(vec3 d, vec2 dx, vec2 dy, bool grad){
  float el=asin(clamp(d.y,-1.,1.));
  vec2 uv=vec2(atan(d.z,d.x)*.15915494+.5,clamp((el-pkElMin)/(1.5707963-pkElMin),0.,1.));
  vec3 e=min(grad?textureGrad(pkPhoto,uv,dx,dy).rgb:textureLod(pkPhoto,uv,0.).rgb,vec3(.996));
  vec3 L=e/(1.-e)*pkInvK*pkGain;
  // the low sky fades into the map's own fog colour over the last few degrees (and stays it below the photo),
  // so the photo meets the hazy sea and city with no seam; a warm tint toward the sun as on the plate
  float azK=.5+.5*dot(normalize(d.xz+1e-5),normalize(pkSun.xz));
  vec3 fogC=${v3(PEAK_LOOK.fog)}*mix(vec3(1.),vec3(1.06,1.,.9),azK*azK*${f(SKY.haze)});
  L=mix(L,fogC,1.-smoothstep(-.02,${f(SKY.horizonBlend * Math.PI / 180)},el));
  return L;
}`;

const PAINT_FS = `varying vec2 st;
${PHOTO_GLSL}
void main(){
  float az=(st.x-.5)*6.2831853, el=(st.y-.5)*3.14159265;
  vec3 d=vec3(cos(el)*cos(az),sin(el),cos(el)*sin(az));
  gl_FragColor=vec4(pkPhotoSky(d,vec2(0.),vec2(0.),false),1.);
}`;

// Renders the photo into the plate target (the IBL's source and, through cloudDome, the dome's fallback).
export function paintPhoto(photo, sun) {
  const mat = new THREE.ShaderMaterial({ uniforms: { pkPhoto: { value: photo }, pkSun: { value: sun } },
    vertexShader: 'varying vec2 st; void main(){ st=uv; gl_Position=vec4(position.xy,0.,1.); }',
    fragmentShader: PAINT_FS, depthTest: false, depthWrite: false });
  const paint = (renderer, target) => {
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
    const previous = renderer.getRenderTarget();
    renderer.setRenderTarget(target);
    renderer.render(quad, new THREE.Camera());
    renderer.setRenderTarget(previous);
    quad.geometry.dispose(); mat.dispose();
  };
  paint.material = mat;
  return paint;
}

// The visible dome: cloudDome's material (its aerial scattering kept) reading the photo at full resolution,
// with gradients from the seam-free branch of u so the wrap column keeps its mip.
export function photoDome(photo, sun) {
  return (vs, plate, cap) => {
    const mat = cloudDome(vs, plate, cap);
    mat.uniforms.pkPhoto = { value: photo };
    mat.uniforms.pkSun = { value: sun };
    const look = 'pkPhotoGrad(d)';
    mat.fragmentShader = mat.fragmentShader
      .replace('uniform sampler2D plate;', `uniform sampler2D plate;\n${PHOTO_GLSL}
vec3 pkPhotoGrad(vec3 d){
  float u=atan(d.z,d.x)*.15915494+.5, el=asin(clamp(d.y,-1.,1.));
  vec2 uv=vec2(u,(el-pkElMin)/(1.5707963-pkElMin)); vec2 dx=dFdx(uv), dy=dFdy(uv);
  float u2=fract(u+.5), dx2=dFdx(u2), dy2=dFdy(u2);
  if(abs(dx2)<abs(dx.x)) dx.x=dx2; if(abs(dy2)<abs(dy.x)) dy.x=dy2;
  return pkPhotoSky(d,dx,dy,true); }`)
      .replace(/min\(textureLod\(plate,st,0\.\)\.rgb,vec3\(limit\)\)/, `min(${look},vec3(limit))`);
    if (!mat.fragmentShader.includes('min(pkPhotoGrad(d),')) throw new Error('Peak photo dome: cloudDome changed shape');
    return mat;
  };
}

// Both new shaders compiled off the frame (KHR_parallel_shader_compile where the browser has it) before the
// swap, so the repaint costs one plate render and one environment bake, not two program links as well.
async function precompile(renderer, materials) {
  if (typeof renderer.compileAsync !== 'function') return;
  const scene = new THREE.Scene(), geo = new THREE.PlaneGeometry(2, 2);
  for (const m of materials) scene.add(new THREE.Mesh(geo, m));
  try { await renderer.compileAsync(scene, new THREE.PerspectiveCamera()); } finally { geo.dispose(); }
}

// Applies the photo to the live Peak sky. Resolves true when the plate was repainted.
export async function applyPhotoSky(game, photo) {
  const lighting = game.lighting;
  if (!lighting?.repaintPlate || !photo || !lighting.domeVS) return false;
  const sun = lighting.sunDir.clone().normalize();
  const paint = paintPhoto(photo, sun);
  const dome = photoDome(photo, sun)(lighting.domeVS, lighting.sky.material.uniforms?.plate?.value || null, 64);
  await precompile(game.renderer, [dome, paint.material]);
  const env = lighting.repaintPlate('peak', paint, () => dome);
  if (!env) return false;
  if (game.weather?.base) game.weather.base.envTex = env;
  if (game.vmScene) game.vmScene.environment = game.scene.environment;
  return true;
}
