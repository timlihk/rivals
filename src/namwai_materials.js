// Nam Wai custom procedural materials (0 KB bundle cost):
//  - namwaiWindowMat: window glass with a furnished room box behind it (see ROOM), curtains and lamps.
//  - namwaiMosaicMat: fine Hong Kong ceramic mosaic tile (紙皮石) canvas texture with gentle tonal
//    variation and fine grout that reads cleanly up close and does not alias into graph paper at 30 m.
//  - namwaiBackdropGroundMat / namwaiBackdropWaterMat: backdrop-only materials with giHooked = true
//    so the play-area GI volume never edge-clamps dark stripes across the distant bay and hills.
import * as THREE from 'three';
import { withAO } from './materials.js';
import { WX_UNIFORMS } from './weather_surface.js';
import { tint } from './material_tint.js';
import { LAMP_DARK } from './config_lighting.js';

export const NW_DEAD_POOL_U = {
  nwDeadPools: { value: Array.from({ length: LAMP_DARK.nwDeadMax }, () => new THREE.Vector4(0, 0, 0, 1)) },
  nwDeadPoolN: { value: 0 },
};
export function addNamwaiDeadPool(x, z, radius = LAMP_DARK.nwPoolRadius) {
  const n = NW_DEAD_POOL_U.nwDeadPoolN.value;
  if (n >= LAMP_DARK.nwDeadMax) return false;
  NW_DEAD_POOL_U.nwDeadPools.value[n].set(x, 0, z, radius * radius);
  NW_DEAD_POOL_U.nwDeadPoolN.value = n + 1;
  return true;
}
export function resetNamwaiDeadPools() {
  NW_DEAD_POOL_U.nwDeadPoolN.value = 0;
}

const srgb = (rgb) => new THREE.Color().setRGB(rgb[0], rgb[1], rgb[2], THREE.SRGBColorSpace);

// The room behind each pane. The glass quad carries (window id + 0..1, 0..1) UVs; the view ray is walked into a
// box of the window's own size class (walls a random way out to either side, floor a metre under the sill,
// 2.6 to 4.4 m deep), which gives parallax as the player walks past. Per window id: wall paint, a cupboard, a
// picture and a doorway on the back wall, a table and a tall cabinet standing in the room, the lamp on or off,
// and at the glass side curtains, a blind, a drawn curtain, a net curtain or nothing, now and then a window
// air-conditioner. v 2..3: a far block's pane, which also draws its own frame. v 4..5: an open doorway seen
// through a barred gate (no glass, no curtains, the floor at the threshold).
// nwRoom 0 (the low tier, or window.__nwOff 'rooms'): flat dark glass with the curtains only.
const ROOM = `
vec3 nwGlow=vec3(0.);float nwDoor=step(3.5,vWinUv.y);
{float own=step(1.5,vWinUv.y)*(1.-nwDoor),wid=floor(vWinUv.x);
vec2 luv=vec2(fract(vWinUv.x),vWinUv.y-2.*own-4.*nwDoor);
vec4 hh=fract(sin(wid*vec4(127.1,269.5,419.2,631.2)+vec4(311.7,183.3,73.1,17.7))*43758.5453);
vec3 px=dFdx(vWPosAO),py=dFdy(vWPosAO);vec2 ux=dFdx(vWinUv),uy=dFdy(vWinUv);
float det=ux.x*uy.y-uy.x*ux.y;det=abs(det)<1e-9?1e-9:det;
vec3 Tu=(px*uy.y-py*ux.y)/det;
float wM=clamp(length(Tu),.4,3.),hM=clamp(length((py*ux.x-px*uy.x)/det),.4,2.6);
vec3 room=vec3(.02,.03,.04),lamp=mix(vec3(1.,.66,.36),vec3(.82,.92,1.),step(.5,hh.y));
float lit=max(step(.8,hh.x),step(.5,hh.x)*clamp(wxLampCol.g*.5,0.,1.));
if(nwRoom>.5){
vec3 nW=normalize((vec4(vNormal,0.)*viewMatrix).xyz),V=normalize(vWPosAO-cameraPosition);
vec3 T=normalize(vec3(-nW.z,0.,nW.x));T*=sign(dot(T,Tu));
vec3 d=vec3(dot(V,T),V.y,max(-dot(V,nW),.03)),o=vec3(luv.x*wM,luv.y*hM,0.);
vec3 lo=vec3(-.4-2.2*hh.x,nwDoor-1.,0.),hi=vec3(wM+.4+2.2*hh.y,hM+.55,2.6+1.8*hh.z);
vec3 tt=(mix(lo,hi,step(0.,d))-o)/d;
float t=min(tt.x,min(tt.y,tt.z));vec3 p=o+d*t,w=(p-lo)/(hi-lo);
vec3 paint=vec3(.60,.58,.52)+.10*cos(6.28*hh.w+vec3(0.,2.,4.));
float by=p.y-lo.y;
vec3 c=paint*.86;
if(t==tt.y)c=d.y<0.?vec3(.27,.20,.15)*(.8+.2*step(.5,fract(p.x*2.5))*step(.5,fract(p.z*2.5))):vec3(.74)+2.*lit*step(abs(w.x-.5),.22)*step(abs(w.z-.45),.03);
else if(t==tt.z){c=paint;
c=mix(c,vec3(.21,.13,.08)*(.7+.3*step(.012,abs(fract(w.x*9.)-.5))),step(abs(w.x-.25-.5*hh.z),.14)*step(by,1.85));
c=mix(c,mix(vec3(.55,.10,.07),vec3(.80,.74,.58),hh.x),step(abs(w.x-.75+.5*hh.z),.06)*step(abs(by-1.55),.2));
c=mix(c,vec3(.035),step(.5,hh.y)*step(abs(w.x-hh.w),.085)*step(by,2.));
c*=.6+.4*smoothstep(0.,.1,min(min(w.x,1.-w.x),min(w.y,1.-w.y)));}
for(int i=0;i<2;i++){float fz=hi.z*(i==0?.42:.74),tf=fz/d.z;vec3 q=o+d*tf;
float qx=q.x-mix(lo.x,hi.x,i==0?.3+.4*hh.w:.12+.76*step(.5,hh.z)),qy=q.y-lo.y;
float f=step(tf,t)*step(abs(qx),i==0?.5+.3*hh.x:.36)*step(qy,i==0?.76:1.5+.4*hh.y);
if(f>.5){c=i==0?vec3(.20,.13,.08)*(1.+.9*smoothstep(.70,.76,qy)):mix(vec3(.60,.60,.57),vec3(.17,.11,.07),step(.5,hh.x))*(.75+.25*step(.01,abs(qy-.9)));p=q;t=tf;}}
room=c*mix(.6,.12+.4*lit,smoothstep(0.,1.,p.z/hi.z))*(.8+.2*w.y);
nwGlow=room*lamp*lit*.5;room*=vec3(.86,.93,.91);}
vec3 fab=mix(.5+.4*cos(6.28*hh.y+vec3(0.,1.7,3.6)),vec3(.80,.78,.70),.55);
float ct=hh.z+nwDoor,cov=0.,pl=.72+.28*sin(luv.x*wM*38.+hh.x*6.);
if(ct<.26){float cw=.12+.2*hh.w;cov=max(1.-smoothstep(cw-.03,cw,luv.x),(1.-smoothstep(cw-.03,cw,1.-luv.x))*step(.35,hh.y));}
else if(ct<.40){cov=step(.3+.5*hh.w,luv.y);fab=vec3(.74,.73,.67);pl=.78+.22*step(.5,fract(luv.y*hM*26.));}
else if(ct<.52)cov=1.;
else if(ct<.60){cov=.6;fab=vec3(.82);}
float ac=step(.87,hh.w)*step(luv.x*wM,.62)*step(luv.y*hM,.42)*(1.-nwDoor);
vec3 col=mix(mix(room,fab*pl,cov),vec3(.70,.70,.66)*(.55+.45*step(.35,fract(luv.y*hM*30.)))*smoothstep(0.,.03,min(.62-luv.x*wM,.42-luv.y*hM)+.03),ac);
nwGlow*=1.-max(cov*.75,ac);nwGlow+=fab*pl*lamp*lit*cov*.22*(1.-ac);
float sash=smoothstep(0.,.07,luv.x)*smoothstep(0.,.07,1.-luv.x)*smoothstep(0.,.08,luv.y)*smoothstep(0.,.08,1.-luv.y)*smoothstep(.018,.032,abs(luv.x-.5));
col=mix(col,mix(vec3(.10),col,sash),own);nwGlow*=mix(1.,sash,own);
diffuseColor.rgb=col/.78;}
`;
export const NW_ROOM = { value: 1 }; // set per tier in src/namwai_fx.js
let _winMat = null;
export function namwaiWindowMat(M) {
  if (!M || !M.windowGlass || !M.windowGlass.isMaterial) return (M && (M.windowGlass || M.glass)) || {};
  if (_winMat) return _winMat;
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.07, metalness: 0.22 });
  withAO(mat, 'nw-window-v3', (shader) => {
    shader.uniforms.nwRoom = NW_ROOM;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vWinUv;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvWinUv = uv;');
    if (!shader.fragmentShader.includes('wxLampCol')) return;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vWinUv; uniform float nwRoom;')
      .replace('#include <map_fragment>', '#include <map_fragment>\n' + ROOM)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,.9,nwDoor);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor*=1.-nwDoor;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=nwGlow;');
  });
  mat.userData.noShadow = true;
  mat.userData.glass = true; // breakable window glass (src/destruct_glass.js) ...
  mat.userData.glassOpenV = 3.5; // ... except the doorways this shader draws (nwDoor above)
  _winMat = mat;
  return mat;
}

let _mosaicTex = null;
function mosaicTextures() {
  if (_mosaicTex) return _mosaicTex;
  if (typeof document === 'undefined') return null;
  const N = 128, cols = 6, rows = 10; // ~17 cm x 10 cm ceramic tiles on a 1 m repeat
  const cw = N / cols, rh = N / rows;
  const cCol = document.createElement('canvas'); cCol.width = cCol.height = N;
  const ctx = cCol.getContext('2d');
  // Mortar sits a few levels under the tile so the grout does not alias into graph paper.
  ctx.fillStyle = '#d9d4c8';
  ctx.fillRect(0, 0, N, N);
  let seed = 1337;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const v = 214 + Math.round((rnd() - 0.5) * 16);
    const w = Math.round((rnd() - 0.5) * 6);
    ctx.fillStyle = `rgb(${Math.min(236, v + w)},${Math.min(236, v)},${Math.min(236, v - w)})`;
    ctx.fillRect(c * cw + 1.2, r * rh + 1.2, cw - 2.2, rh - 2.2);
  }
  const map = new THREE.CanvasTexture(cCol);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 4;
  _mosaicTex = { map };
  return _mosaicTex;
}

const _mosaicCache = new Map();
export function namwaiMosaicMat(M, key, rgb) {
  if (!M || !M.plaster || !M.plaster.isMaterial) return M ? M.plaster : {};
  const ck = key + rgb.join(',');
  if (_mosaicCache.has(ck)) return _mosaicCache.get(ck);
  const tex = mosaicTextures();
  if (!tex) {
    const fallback = tint(M.plaster, ...rgb);
    _mosaicCache.set(ck, fallback);
    return fallback;
  }
  const m = withAO(new THREE.MeshStandardMaterial({
    map: tex.map,
    color: srgb(rgb),
    roughness: 0.62,
    metalness: 0.02,
  }), 'nw-mosaic');
  _mosaicCache.set(ck, m);
  return m;
}

// Backdrop-only vertex-coloured terrain material: uses M.sand textures without giVol clamping,
// so play-area boundary shadows never smear as dark stripes across the distant bay and fields.
export function namwaiBackdropGroundMat(M) {
  if (!M || !M.sand || !M.sand.isMaterial) return M ? M.sand : {};
  const src = M.sand;
  const m = new THREE.MeshStandardMaterial({
    map: src.map,
    normalMap: src.normalMap,
    roughnessMap: src.roughnessMap,
    aoMap: src.aoMap,
    roughness: 0.94,
    metalness: 0,
    vertexColors: true,
  });
  m.userData.giHooked = true;
  m.userData.aoHooked = true;
  return m;
}

// Backdrop-only bay water material: shares M.water's animated normalMap (scrolled every frame by M.tick)
// without giVol clamping, eliminating the dark stripes across the bay.
export function namwaiBackdropWaterMat(M) {
  if (!M || !M.water || !M.water.isMaterial) return M ? M.water : {};
  const src = M.water;
  const m = new THREE.MeshStandardMaterial({
    color: src.color ? src.color.clone() : new THREE.Color().setRGB(0.05, 0.14, 0.18, THREE.SRGBColorSpace),
    roughness: 0.12,
    metalness: 0.45,
    normalMap: src.normalMap,
    normalScale: new THREE.Vector2(0.45, 0.45),
  });
  m.userData.noShadow = true;
  m.userData.giHooked = true;
  m.userData.aoHooked = true;
  return m;
}

// Soft additive light spill on the carriageway under a street lamp. Uses per-fragment radial
// falloff from plane UVs (no hard disc edge, no extra real lights). Invisible by day: rainy dusk
// sets wxLampCol, afternoon leaves it black.
let _poolMat = null;
export function namwaiLampPoolMat() {
  if (_poolMat) return _poolMat;
  const mat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    depthWrite: false,
    fog: false,
    blending: THREE.AdditiveBlending,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
  });
  mat.userData.noShadow = true;
  mat.userData.noReceive = true;
  mat.userData.giHooked = true;
  mat.userData.aoHooked = true;
  mat.customProgramCacheKey = () => 'nw-lamp-pool-v3';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.wxLampCol = WX_UNIFORMS.wxLampCol;
    Object.assign(shader.uniforms, NW_DEAD_POOL_U);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vPoolUv;\nvarying float vPoolDist;\nvarying vec2 vPoolWxz;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPoolUv = uv;\nvPoolWxz = (modelMatrix * vec4(transformed, 1.0)).xz;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvPoolDist = length(mvPosition.xyz);');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform vec3 wxLampCol;\nuniform vec4 nwDeadPools[${LAMP_DARK.nwDeadMax}];\nuniform float nwDeadPoolN;\nvarying vec2 vPoolUv;\nvarying float vPoolDist;\nvarying vec2 vPoolWxz;`)
      .replace('#include <color_fragment>', [
        '#include <color_fragment>',
        'float nwAlive = 1.0;',
        'if (nwDeadPoolN > 0.5) {',
        `  for (int i = 0; i < ${LAMP_DARK.nwDeadMax}; i++) {`,
        '    if (float(i) >= nwDeadPoolN) break;',
        '    vec2 dd = vPoolWxz - nwDeadPools[i].xz;',
        '    if (dot(dd, dd) < nwDeadPools[i].w) { nwAlive = 0.0; break; }',
        '  }',
        '}',
        'vec2 nwP = vPoolUv * 2.0 - 1.0;',
        'float nwR2 = dot(nwP, nwP);',
        'float nwWin = max(0.0, 1.0 - nwR2);',
        'float nwFall = (nwWin * nwWin) / (1.0 + 3.2 * nwR2);',
        'float nwNight = clamp(wxLampCol.r * 0.28, 0.0, 1.0);',
        'float nwFog = exp(-vPoolDist * 0.0085);',
        'vec3 nwCol = mix(vec3(1.0, 0.56, 0.20), vec3(1.0, 0.80, 0.48), nwFall);',
        'diffuseColor = vec4(nwCol * (nwFall * nwNight * nwFog * 0.58 * nwAlive), 1.0);',
      ].join('\n'));
  };
  _poolMat = mat;
  return mat;
}
