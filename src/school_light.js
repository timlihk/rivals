// Lamp light of Hillside School. Indoors every finish carries a share of its own colour as lamp light
// (src/school_look.js LAMP); here that share is shaped by the fittings that are drawn: ceiling panels on a
// world grid of 3.2 m (src/school_rooms.js lights), each a downward source whose light falls off with distance
// and angle, so walls show a scallop under each panel and fade towards the floor. Outdoors the lamps that
// stand on the parapets, the bulkheads on the retaining walls, the porch and entrance downlights and the
// canopy lamps (a 4 m grid) each lay a pool on the paving and wash the wall beside them. One list of lamp
// positions (SC_LAMPS) feeds both the fittings (src/school_dress.js) and the shader.
import * as THREE from 'three';
import { withAO } from './materials.js';
import { SC_DAY_GLSL } from './school_day.js';
import { scIndoorGlsl } from './school_indoor.js';
import { SC_Y, SC_WALK, SC_LOOP, SC_COURT, SC_HALL, SC_ATRIUM, SC_BASE_STORE } from './school_config.js';
import { SC_STORE_LAMP } from './school_store.js';
import { LAMP_DARK } from './config_lighting.js';

const { low: Y0, court: Y1, mid: Y2, top: Y3 } = SC_Y, H = SC_HALL, d = H.doors;
// East half only (x >= 0); the west half is the mirror. [x, y of the light, z, strength].
export const SC_LAMPS = {
  parapet: [[9, Y1, 16.95], [28, Y1, 16.95], [40, Y1, 16.95], [51.5, Y1, 16.85], [52.6, Y2, -3.38]], // [x, terrace y, parapet z]
  bulkhead: [[7, Y0, 17], [23.5, Y0, 17], [33, Y0, 17], [45, Y0, 17], [5.5, Y1, -3], [21.5, Y1, -3]], // [x, ground y, wall z]
  porch: [[-(d.north[0] + d.north[1]) / 2, H.rect[2] - 1.3], [-H.rect[1] - 1.3, (d.inside[0] + d.inside[1]) / 2], [-H.rect[0] + 1.3, (d.outer[0] + d.outer[1]) / 2]], // [x, z] under the porch slabs
  entrance: [[2, SC_ATRIUM.rect[2] - 1.2]],
  // lamps over the pale end panels that stand behind the long sightlines (src/school_dress.js sightEnds): [x, ground y, z]
  ends: [[54.55, Y2, -5.9], [59.45, Y3, -34.2]],
  // the bulkhead over the service door of the store every team spawn of the court terrace faces (src/school_store.js): [x of the wall, ground y, z of the door]
  store: [[-SC_BASE_STORE[0], Y1, (SC_BASE_STORE[2] + SC_BASE_STORE[3]) / 2 - Math.min((SC_BASE_STORE[3] - SC_BASE_STORE[2]) / 2 - 1.1, 1.6)]],
};
export const SC_LAMP_H = { parapet: 1.85 + 1.975, bulkhead: 2.57, porch: H.porch.y - 0.06, entrance: SC_ATRIUM.northDoor[3] - Y3 + 0.19 };
const v4 = (a) => 'vec4(' + a.map((v) => v.toFixed(2)).join(',') + ')';
const points = [
  ...SC_LAMPS.parapet.map(([x, y, z]) => [x, y + SC_LAMP_H.parapet, z - 0.72, 13]),
  ...SC_LAMPS.bulkhead.map(([x, y, z]) => [x, y + SC_LAMP_H.bulkhead, z + 0.3, 4.5]),
  ...SC_LAMPS.porch.map(([x, z]) => [x, Y0 + SC_LAMP_H.porch, z, 6]),
  ...SC_LAMPS.entrance.map(([x, z]) => [x, Y3 + SC_LAMP_H.entrance, z, 3.4]),
  ...SC_LAMPS.ends.map(([x, y, z]) => [x, y + 2.5, z, 17]),
  ...SC_LAMPS.store.map(([x, y, z]) => [x + SC_STORE_LAMP.off + 0.25, y + SC_STORE_LAMP.y, z, 5]),
];
// Canopies with lamps on the 4 m grid: [x0, x1, z0, z1] and vec2(soffit y, paving y).
const C = SC_COURT, L = SC_LOOP.canopy;
const grids = [
  [[SC_WALK.x[0], SC_WALK.x[1], SC_WALK.z[0], SC_WALK.z[1]], [SC_WALK.canopyY, Y2]],
  [[L[0], L[1], L[2], L[3]], [SC_LOOP.canopyY, Y3]],
  [[-C.wallX, C.wallX, C.wallZ[0], C.wallZ[1]], [C.roofY - 0.34, Y1]],
];

// One corridor fitting has a failing tube: [x, z] of the fitting (on the 3.2 m lamp grid of the west corridor)
// and how bright it is at time t (mostly on, stuttering for a moment every few seconds).
export const SC_FLICKER = [-33.6, -17.6];
export function scFlicker(t) {
  const h = (n) => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); };
  return Math.sin(t * 1.1) + Math.sin(t * 0.37 + 2) > 0.9 ? (h(Math.floor(t * 17)) > 0.45 ? 1 : 0.12) : 1;
}
// Per-lamp state for Hillside School: 64x64 RGBA mask texture (.r lower indoor 3.2m grid, .g upper atrium 3.2m
// grid, .b outdoor canopy 4m grid) + outdoor point-lamp gain array (the east lamps, then their mirrors in the west).
const SC_GRID_N = LAMP_DARK.schoolGridSize;
const SC_GRID_HALF = SC_GRID_N >> 1;
const scLampData = new Uint8Array(SC_GRID_N * SC_GRID_N * 4).fill(255);
const scLampTex = new THREE.DataTexture(scLampData, SC_GRID_N, SC_GRID_N, THREE.RGBAFormat, THREE.UnsignedByteType);
scLampTex.minFilter = scLampTex.magFilter = THREE.NearestFilter;
scLampTex.wrapS = scLampTex.wrapT = THREE.ClampToEdgeWrapping;
scLampTex.needsUpdate = true;

export const SC_OUT_SLOTS = [
  ...points.map(([x, y, z]) => [x, y, z]),
  ...points.map(([x, y, z]) => [-x, y, z]),
];
export const SC_LAMP_U = {
  scLampTex: { value: scLampTex },
  scOutOn: { value: new Float32Array(SC_OUT_SLOTS.length).fill(1) },
};
function scCellIdx(x, z, step) {
  const gx = Math.max(0, Math.min(SC_GRID_N - 1, Math.floor(x / step) + SC_GRID_HALF));
  const gz = Math.max(0, Math.min(SC_GRID_N - 1, Math.floor(z / step) + SC_GRID_HALF));
  return (gz * SC_GRID_N + gx) * 4;
}
export function setSchoolIndoorLamp(x, y, z, gain) {
  const ch = y >= LAMP_DARK.schoolUpperY ? 1 : 0;
  scLampData[scCellIdx(x, z, 3.2) + ch] = Math.round(Math.max(0, Math.min(1, gain)) * 255);
  scLampTex.needsUpdate = true;
}
export function setSchoolCanopyLamp(x, z, gain) {
  scLampData[scCellIdx(x, z, 4.0) + 2] = Math.round(Math.max(0, Math.min(1, gain)) * 255);
  scLampTex.needsUpdate = true;
}
export function setSchoolOutLamp(i, gain) {
  if (i >= 0 && i < SC_OUT_SLOTS.length) SC_LAMP_U.scOutOn.value[i] = Math.max(0, Math.min(1, gain));
}
export function resetSchoolLamps() {
  scLampData.fill(255);
  scLampTex.needsUpdate = true;
  SC_LAMP_U.scOutOn.value.fill(1);
}

const lightGlsl = (full) => `
uniform vec4 scFx, scWx;
uniform sampler2D scLampTex; uniform float scOutOn[${SC_OUT_SLOTS.length}];` + SC_DAY_GLSL + `
bool scIn(vec3 p){float a=abs(p.x);return (p.z>23.&&a>18.&&a<46.&&p.y<8.3)||(p.z>-3.&&p.z<13.&&a>24.&&a<46.&&p.y>3.9&&p.y<7.7)||(p.z<-9.&&p.z>-27.&&p.y>7.9&&((a<13.&&p.y<18.6)||(a>22.&&a<46.&&p.y<11.5)));}
float scGridMask(vec2 c,float stepM,int ch){vec2 ij=clamp(floor(c/stepM)+${SC_GRID_HALF}.0,0.0,${SC_GRID_N - 1}.0);vec4 t=texture2D(scLampTex,(ij+0.5)/${SC_GRID_N}.0);return ch==0?t.r:ch==1?t.g:t.b;}
// how bright the fitting at grid point c burns: a few are out, a few are dim, one has a failing tube, and shot-out panels go dark
float scLampKAt(vec2 c,float upper){c=(floor(c/3.2)+.5)*3.2;float m=scGridMask(c,3.2,upper>.5?1:0);float h=fract(sin(dot(floor(c),vec2(12.9898,78.233)))*43758.5453);float base=abs(c.x-(${SC_FLICKER[0].toFixed(1)}))+abs(c.y-(${SC_FLICKER[1].toFixed(1)}))<.2?scFx.w:h<.09?0.:h<.22?.4:1.;return base*m;}
float scLampK(vec2 c){return scLampKAt(c,0.);}
float scCanopyK(vec2 c){return scGridMask((floor(c/4.0)+.5)*4.0,4.0,2);}
float scLampIn(vec3 p,vec3 n){
float F=p.z>17.?0.:p.z>-3.5?4.:8.,H=(p.z>17.?8.2:p.z>-3.5?7.6:abs(p.x)<13.?(p.z<-20.6&&p.y<11.9?11.6:18.5):11.4)-.05;
float up=step(${LAMP_DARK.schoolUpperY.toFixed(1)},H);
if(n.y<-.5){vec2 g=p.xz/3.2-.5,gf=fract(g);gf=gf*gf*(3.-2.*gf);g=(floor(g)+.5)*3.2;
return .32+.40*mix(mix(scLampKAt(g,up),scLampKAt(g+vec2(3.2,0.),up),gf.x),mix(scLampKAt(g+vec2(0.,3.2),up),scLampKAt(g+vec2(3.2),up),gf.x),gf.y);}
float I=max(1.,(H-F)*(H-F)/11.5),s=0.;vec2 g=floor(p.xz/3.2-.5);
for(int i=0;i<4;i++){vec2 c=(g+vec2(float(i&1),float(i>>1))+.5)*3.2;vec3 L=vec3(c.x-p.x,H-p.y,c.y-p.z);float w=smoothstep(3.2,1.8,abs(L.x))*smoothstep(3.2,1.8,abs(L.z));float d2=dot(L,L)+.9,id=inversesqrt(dot(L,L)+.2);s+=w*max(L.y*id,0.)*max(dot(n,L)*id,0.)/d2*scLampKAt(c,up);}
return .05+8.6*I*s;}  // .9: a panel is a 1.2 m area, not a point (with .2 a wall showed a hard scallop under each)
// the ceiling panels mirrored in a smooth floor: where the view ray, turned at the floor, meets a panel
vec3 scGloss(vec3 p,vec3 n,float rough){rough=mix(rough,.36,.65); // a floor is polished as one: unit to unit the finish differs far less than the units do

vec3 v=normalize(p-cameraPosition);if(n.y<.7||v.y>-.02)return vec3(0.);
float H=(p.z>17.?8.2:p.z>-3.5?7.6:abs(p.x)<13.?(p.z<-20.6&&p.y<11.9?11.6:18.5):11.4)-.05,t=(H-p.y)/-v.y;
float up=step(${LAMP_DARK.schoolUpperY.toFixed(1)},H);
vec2 hp=p.xz+v.xz*t,dl=(fract(hp/3.2)-.5)*3.2,vd=normalize(v.xz+vec2(1e-4)),a=abs(vec2(dot(dl,vd),dot(dl,vec2(-vd.y,vd.x))));
vec2 he=vec2(abs(vd.x)*.6+abs(vd.y)*.3,abs(vd.y)*.6+abs(vd.x)*.3);
// the fitting's image, spread by the finish: wider with distance, and longer along the line of sight the lower
// the eye (which is why a waxed floor shows streaks, not rectangles). The spread keeps the light it spreads, and
// past the fittings' spacing the neighbours' streaks run together into an even sheen.
float ln=length(vec3(v.xz*t,H-p.y)),K=scLampKAt(hp-dl,up);
vec2 bl=vec2(1./max(-v.y,.16),1.)*(.05+(.035+rough*.30)*ln);
vec2 pk=min(vec2(1.),he/bl),m=smoothstep(vec2(.7),vec2(1.5),bl);
vec2 s2=smoothstep(he+bl,he-bl,a)*pk/clamp((he+bl)/(2.*bl),vec2(.001),vec2(1.));
s2=mix(s2,he/1.6,m);
float k=s2.x*s2.y*mix(K,.8,m.x*m.y);
float f0=clamp(1.+v.y,0.,1.),f2=f0*f0;
return vec3(1.,.96,.88)*(k*(.05+.95*f2*f2*f0)*(1.-rough)*mix(2.2,1.3,m.x*m.y));}
// nearest jittered cell point: xy the offset to it, z the squared distance, w a number of its own
vec4 scCell(vec2 p){vec2 ci=floor(p),cf=fract(p);vec4 r=vec4(0.,0.,9.,0.);
for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){vec2 o=vec2(float(i),float(j)),h=fract(sin(vec2(dot(ci+o,vec2(127.1,311.7)),dot(ci+o,vec2(269.5,183.3))))*43758.5453),d=o+.1+.8*h-cf;
float dd=dot(d,d);if(dd<r.z)r=vec4(d,dd,fract(h.x*7.3+h.y*3.1));}return r;}
// the net of light that ripples focus on the floor of a pool: bright along the borders between jittered cells
float scCau(vec2 p){vec2 ci=floor(p),cf=fract(p);float a=9.,b=9.;
for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){vec2 o=vec2(float(i),float(j)),h=fract(sin(vec2(dot(ci+o,vec2(127.1,311.7)),dot(ci+o,vec2(269.5,183.3))))*43758.5453),d=o+.1+.8*h-cf;
float dd=dot(d,d);if(dd<a){b=a;a=dd;}else if(dd<b)b=dd;}
float e=max(1.-(sqrt(b)-sqrt(a))*1.7,0.);e*=e*e;return e*e;}
` + scIndoorGlsl(full) + `
float scLampOut(vec3 p,vec3 n){
if(scFx.x<.5)return 0.;
const vec4 SL[${points.length}]=vec4[${points.length}](${points.map(v4).join(',')});
float e=0.;vec3 q=vec3(abs(p.x),p.y,p.z),m=vec3(n.x*sign(p.x),n.y,n.z);
int sideOff=p.x<0.?${points.length}:0;
for(int i=0;i<${points.length};i++){float on=scOutOn[i+sideOff];if(on<=.001)continue;vec3 L=SL[i].xyz-q;if(abs(L.z)>8.||abs(L.x)>8.||L.y<-.3||L.y>6.)continue;float d2=dot(L,L)+.06,id=inversesqrt(d2);e+=on*SL[i].w*(.3+.7*max(L.y*id,0.))*max(dot(m,L)*id,0.)/d2;}
${grids.map(([r, h]) => `{vec4 r=${v4(r)};vec2 h=${'vec2(' + h.map((v) => v.toFixed(2)).join(',') + ')'};if(p.x>r.x-3.&&p.x<r.y+3.&&p.z>r.z-3.&&p.z<r.w+3.&&p.y>h.y-.3&&p.y<h.x-.3){vec2 g=floor(p.xz/4.-.5);
for(int i=0;i<4;i++){vec2 c=(g+vec2(float(i&1),float(i>>1))+.5)*4.;if(c.x<r.x||c.x>r.y||c.y<r.z||c.y>r.w)continue;float ck=scCanopyK(c);if(ck<=.001)continue;vec3 L=vec3(c.x-p.x,h.x-p.y,c.y-p.z);float d2=dot(L,L)+.1,id=inversesqrt(d2);e+=ck*${(2.2 * (h[0] - h[1]) ** 1.5).toFixed(2)}*max(L.y*id,0.)*max(dot(n,L)*id,0.)/d2;}}}`).join('\n')}
return e;}
`;
export const SC_LIGHT_GLSL = lightGlsl(false), SC_LIGHT_FULL_GLSL = lightGlsl(true);
// Which form of the room light the materials are compiled with, and the materials that hold it. scTier changes it
// (on a change of quality tier): every material with the lamp functions is compiled again, under another key.
const TIER = { full: false }, LIT = new Set();
const keyed = (mat) => {
  if (mat.customProgramCacheKey.scTier) return;
  const base = mat.customProgramCacheKey, key = () => base() + (TIER.full ? '~full' : '~small');
  key.scTier = true; mat.customProgramCacheKey = key;
};
export function scTier(scene, full) {
  if (TIER.full === !!full) return false;
  TIER.full = !!full;
  const all = new Set(LIT);
  scene?.traverse((o) => { for (const m of [].concat(o.material || [])) if (m.userData?.scLit) all.add(m); });
  for (const m of all) { keyed(m); m.needsUpdate = true; }
  return true;
}
export const SC_FX_U = { scFx: { value: new THREE.Vector4(1, 0, 0, 0) }, scWx: { value: new THREE.Vector4(1, 0, 0, 1) } }; // scFx: lamps, canopy, sunIn, flicker; scWx: sunDirect, overcast, full, indoorExpComp

const SC_CANOPY_GLSL = `uniform sampler2D scLampTex;
float scCanopyK(vec2 c){vec2 ij=clamp(floor(c/4.0)+${SC_GRID_HALF}.0,0.0,${SC_GRID_N - 1}.0);return texture2D(scLampTex,(ij+0.5)/${SC_GRID_N}.0).b;}`;
export function scCanopyHook(mat) {
  if (!mat || mat.userData?.scCanopy) return mat;
  mat.userData.scCanopy = true;
  return withAO(mat, (mat.userData.aoKey || 'nw') + '-sccan', (s) => {
    s.uniforms.scLampTex = SC_LAMP_U.scLampTex;
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + SC_CANOPY_GLSL);
  });
}

// Gives a material the lamp functions. emissive: also add the indoor lamp light to it (plain finishes).
// full: shader text compiled with the full form only (one material's own detail, e.g. the court markings).
export function scLit(mat, emissive = 0, full = '') {
  if (mat.userData.scLit) return mat;
  mat.userData.scLit = true;
  LIT.add(mat);
  lit(mat, emissive, full); keyed(mat);
  return mat;
}
function lit(mat, emissive, full) {
  return withAO(mat, mat.userData.aoKey + (emissive ? '-sclit' : '-sc'), (s) => {
    s.uniforms.scFx = SC_FX_U.scFx;
    s.uniforms.scWx = SC_FX_U.scWx;
    Object.assign(s.uniforms, SC_LAMP_U);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + (TIER.full ? SC_LIGHT_FULL_GLSL + full : SC_LIGHT_GLSL));
    if (emissive) s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
{vec3 scL=scIndoor(vWPosAO,normalize((vec4(vNormal,0.)*viewMatrix).xyz));if(scL.x>=0.)totalEmissiveRadiance+=diffuseColor.rgb*scL+scAir(vWPosAO);}`);
    // indoors the map's ambient light is cut to the share the room code left (scAmb), and the sun of the shadow
    // map, which leaks in under the roof slabs, is kept only below the door heads (scDir)
    // (and the shared library's ground bounce onto undersides, which indoors would light every ceiling)
    s.fragmentShader = s.fragmentShader.replace('vec3 totalDiffuse', 'reflectedLight.indirectDiffuse*=scAmb;reflectedLight.indirectSpecular*=scAmb;reflectedLight.directDiffuse*=scDir;reflectedLight.directSpecular*=scDir;\nvec3 totalDiffuse')
      .replace('vec3(.050,.042,.030)*nwUnder', 'vec3(.050,.042,.030)*nwUnder*step(.99,scAmb)');
  });
}
