// A map's photographed sky (src/photo_sky_config.js) painted into its plate, by The Peak's route
// (src/peak_real_sky.js): the visible dome samples the photo itself, the image-based light and the glass read the
// plate it is rendered into once. The map's sun, exposure and fog are untouched; the photo is scaled to the light the
// generated plate gave, and meets the map's fog colour over the last degrees above the horizon.
// Weather keeps working as on The Peak: presets whose veil closes the sky (rain, storm, snow, fog, night) cover the
// dome and light from their own overcast; dusk tints the photo through its partial veil.
import * as THREE from 'three';
import { PHOTO_SKY } from './photo_sky_config.js';
import { REAL_SKY_META } from './real_sky_meta.js';
import { cloudDome } from './pier_sky.js';

const D2R = Math.PI / 180;
const NO_AWAY = Object.freeze({ gain: 1, horizon: 0, fall: 30, desat: 0, from: 80, to: 30 }); // the photograph as it is

// Numbers differ per map, so they are uniforms: one program serves every map.
const PHOTO_GLSL = `
uniform sampler2D psPhoto; uniform vec3 psSun, psFog; uniform vec4 psK, psD; uniform vec2 psE; // psK: lowest elevation, 1 / k * gain, blend, haze; psD, psE: the dome away from the sun
vec3 photoSky(vec3 d, vec2 dx, vec2 dy, bool grad){
  float el=asin(clamp(d.y,-1.,1.));
  vec2 uv=vec2(atan(d.z,d.x)*.15915494+.5,clamp((el-psK.x)/(1.5707963-psK.x),0.,1.));
  vec3 e=min(grad?textureGrad(psPhoto,uv,dx,dy).rgb:textureLod(psPhoto,uv,0.).rgb,vec3(.996));
  vec3 L=e/(1.-e)*psK.y;
  float az=.5+.5*dot(normalize(d.xz+1e-5),normalize(psSun.xz));
  vec3 low=psFog*mix(vec3(1.),vec3(1.06,1.,.9),az*az*psK.w);
  return mix(low,L,smoothstep(-.02,psK.z,el));
}`;

const PAINT_FS = `varying vec2 st;
${PHOTO_GLSL}
void main(){
  float az=(st.x-.5)*6.2831853, el=(st.y-.5)*3.14159265;
  gl_FragColor=vec4(photoSky(vec3(cos(el)*cos(az),sin(el),cos(el)*sin(az)),vec2(0.),vec2(0.),false),1.);
}`;

// The photo's uniforms for a map under its fog colour (a THREE.Color or [r, g, b]).
export function photoUniforms(map, photo, sun, fog) {
  const s = PHOTO_SKY[map], m = REAL_SKY_META[map];
  const c = Array.isArray(fog) ? new THREE.Vector3(...fog) : new THREE.Vector3(fog.r, fog.g, fog.b);
  const a = s.away || NO_AWAY;
  return { psPhoto: { value: photo }, psSun: { value: sun.clone() }, psFog: { value: c },
    psK: { value: new THREE.Vector4(m.elMin * D2R, s.gain / m.k, s.blend * D2R, s.haze) },
    psD: { value: new THREE.Vector4(a.gain, a.horizon, Math.cos(a.from * D2R), Math.cos(a.to * D2R)) },
    psE: { value: new THREE.Vector2(1 / (a.fall * D2R), a.desat) } };
}

// Renders the photo into the plate target.
export function photoPaint(uniforms) {
  const mat = new THREE.ShaderMaterial({ uniforms,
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

// The visible dome: cloudDome with its aerial scattering, reading the photo at full resolution; the gradients come
// from the seam-free branch of u, so the wrap column keeps its mip.
export function photoSkyDome(uniforms, vs, plate, cap) {
  const mat = cloudDome(vs, plate, cap);
  Object.assign(mat.uniforms, uniforms);
  mat.fragmentShader = mat.fragmentShader
    .replace('uniform sampler2D plate;', `uniform sampler2D plate;\n${PHOTO_GLSL}
vec3 photoGrad(vec3 d){
  vec2 uv=vec2(atan(d.z,d.x)*.15915494+.5,(asin(clamp(d.y,-1.,1.))-psK.x)/(1.5707963-psK.x)); vec2 dx=dFdx(uv), dy=dFdy(uv);
  float u2=fract(uv.x+.5), dx2=dFdx(u2), dy2=dFdy(u2);
  if(abs(dx2)<abs(dx.x)) dx.x=dx2; if(abs(dy2)<abs(dy.x)) dy.x=dy2;
  vec3 L=photoSky(d,dx,dy,true);
  // the dome away from the sun (a map's away table, src/photo_sky_config.js): seen only, the plate that lights the map is untouched
  float el=asin(clamp(d.y,-1.,1.));
  float w=(1.-smoothstep(psD.z,psD.w,dot(d,psSun)))*smoothstep(psK.z,psK.z+.17,el), hz=exp(-max(el-psK.z,0.)*psE.x);
  L*=1.+w*(psD.x-1.+psD.y*hz);
  return mix(L,vec3(dot(L,vec3(.2126,.7152,.0722))),w*psE.y*(.4+.6*hz)); }`)
    .replace(/min\(textureLod\(plate,st,0\.\)\.rgb,vec3\(limit\)\)/, `min(photoGrad(d),vec3(limit))`);
  if (!mat.fragmentShader.includes('min(photoGrad(d),')) throw new Error('photo sky dome: cloudDome changed shape');
  return mat;
}

// Both shaders compiled off the frame before the swap (KHR_parallel_shader_compile where the browser has it).
async function precompile(renderer, materials) {
  if (typeof renderer.compileAsync !== 'function') return;
  const scene = new THREE.Scene(), geo = new THREE.PlaneGeometry(2, 2);
  for (const m of materials) scene.add(new THREE.Mesh(geo, m));
  try { await renderer.compileAsync(scene, new THREE.PerspectiveCamera()); } finally { geo.dispose(); }
}

// Fog colour the map was built with (weather tints scene.fog; its base keeps the map's own).
const mapFog = (game) => game.weather?.base?.fogC || game.scene.fog.color;

// The sky hook of src/real_hooks.js. Resolves true when the plate on show was repainted.
export async function applyMapPhoto(game, photo) {
  const map = game.mapKey, lighting = game.lighting;
  if (!PHOTO_SKY[map] || !REAL_SKY_META[map] || !lighting?.repaintPlate || !photo || !lighting.domeVS) return false;
  const uniforms = photoUniforms(map, photo, lighting.sunDir.clone().normalize(), mapFog(game));
  const paint = photoPaint(uniforms);
  const dome = photoSkyDome(uniforms, lighting.domeVS, lighting.sky.material.uniforms?.plate?.value || null, 64);
  await precompile(game.renderer, [dome, paint.material]);
  if (game.mapKey !== map) { dome.dispose(); paint.material.dispose(); return false; }
  // the plate is known by the map's environment key; the generated skies of src/sky.js PROC_SKY share Pier's
  const env = lighting.repaintPlate(game.map?.env || map, paint, () => dome) || lighting.repaintPlate('pier', paint, () => dome);
  if (!env) return false;
  if (game.weather?.base) game.weather.base.envTex = env;
  if (game.vmScene) game.vmScene.environment = game.scene.environment;
  return true;
}
