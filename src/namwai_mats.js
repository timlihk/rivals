// Material library of the Nam Wai look: every surface is a MeshStandardMaterial whose colour, roughness
// and relief come from the world-space functions in src/namwai_surface.js. It plugs into the shared
// material hook (withAO: baked indirect light, weather wetness, night lamps) the way the Harbour Pier
// library does, and reuses its noise set and its shadow-sampled sun shafts.
import * as THREE from 'three';
import { withAO } from './materials.js';
import { RENDER } from './config_render.js';
import { WX_UNIFORMS, setWetClass } from './weather_surface.js';
import { field } from './pier_surface.js';
import { airU, scattering } from './pier_air.js';
import { puddles } from './namwai_puddles.js';
import { NW_SITE, NW_FIELD } from './namwai_site.js';
import { NW_SUN } from './namwai_sky.js';
import { decl, pre, bodies } from './namwai_surface.js';
import { nwOn, NW_PLANE, NW_VILLAGE, NW_WET } from './namwai_fx.js';
import { mirrorUniforms } from './surface_reflection.js';
import { wetGround, wetU } from './wet_ground.js';
import { wetSurfaceHook } from './wet_surfaces.js';
import { paintDamageGLSL } from './paint_damage.js';
import { nwReal } from './namwai_real.js';

export const NW_U = { nwTime: WX_UNIFORMS.wxTime, nwSun: { value: NW_SUN }, nwV: NW_VILLAGE, nwWetBase: NW_WET };

// The kinds with standing water, which take the planar mirror.
export const WET = new Set(['ground', 'lane', 'road', 'water']);
// The scenery materials stay out of the baked-light hook, so they also missed its fog, which thins with
// height: seen from above (the menu's aerial view) the stock fog whited out the far ground and left the far
// village standing on a blank sheet. This is the same height rule, written out for them.
const FAR_FOG = `
#ifdef FOG_EXP2
{float nfK=exp(-${RENDER.fog.falloff.toFixed(4)}*clamp(.5*(vWPosAO.y+cameraPosition.y)-${RENDER.fog.heightRef.toFixed(2)},-12.,80.));
vec3 nfV=vWPosAO-cameraPosition; float nfL=length(nfV);
float nfD=fogDensity*nfK*exp(-.02*max(cameraPosition.y-8.,0.))*nfL;
float nfS=nwV>.5?pow(max(dot(nfV/max(nfL,1e-3),nwSun),0.),${RENDER.fog.sunPower.toFixed(1)})*(1.-wxWet):0.;
gl_FragColor.rgb=mix(gl_FragColor.rgb,fogColor*(1.+vec3(.22,.20,.16)*nfS),1.-exp(-nfD*nfD));}
#endif
`;
// The shared planar mirror in the wet surfaces. Its plane sits at the ground under the camera; a puddle at
// another height looks the image up as if it lay on the plane, shifted by twice the difference, which keeps
// the reflected direction right. Where the mirror drew nothing (alpha 0) the sky reflection stays.
const PLANAR = `float nwPl=0.;
if(nwV>.5){
if(pierMirrors>.5&&nwFilm>(wetFx.x<1.5?.34:.05)){float pdy=nwPlaneY-vWPosAO.y;
if(abs(pdy)<${(1.5).toFixed(1)}){vec4 sc=seaMatrix*vec4(vWPosAO+vec3(0.,2.*pdy,0.),1.);
vec3 pnW=normalize(inverseTransformDirection(normal,viewMatrix));
vec3 nwAxis=normalize(vWPosAO-cameraPosition);
vec2 nwBend=vec2(dot(pnW,(vec4(1.,0.,0.,0.)*viewMatrix).xyz),dot(pnW.xz,nwAxis.xz));
vec2 pu=sc.xy/sc.w+nwBend*vec2(.014,.014+.22*roughnessFactor);
float ign=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
vec4 bounce=vec4(0.);
for(int i=0;i<3;i++){
if(float(i)>=wetFx.x)break;
float t=wetFx.x>1.5?(float(i)+ign)/wetFx.x-.5:0.;
bounce+=texture2D(seaReflection,clamp(pu+vec2(0.,t*roughnessFactor*.06),.001,.999));
}
bounce/=wetFx.x;
float pfr=max(.08,.035+.965*pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),5.));
float tabFade=wetFx.x<1.5?smoothstep(.62,.16,roughnessFactor)*smoothstep(.34,.62,nwFilm):1.;
nwPl=nwFilm*clamp(bounce.a,0.,1.)*.90*tabFade;bounce.rgb*=.88;
outgoingLight=mix(outgoingLight,outgoingLight-reflectedLight.indirectSpecular+bounce.rgb*pfr,nwPl);}}
}else{
if(pierMirrors>.5&&nwFilm>.3){float pdy=nwPlaneY-vWPosAO.y;
if(abs(pdy)<${(1.5).toFixed(1)}){vec4 sc=seaMatrix*vec4(vWPosAO+vec3(0.,2.*pdy,0.),1.);
vec3 pnW=normalize(inverseTransformDirection(normal,viewMatrix));
vec2 pu=sc.xy/sc.w+pnW.xz*(.02+nwMirK);vec4 bounce=vec4(0.);
for(int i=0;i<5;i++){vec2 po=i==0?vec2(0.):vec2(i<3?-1.:1.,mod(float(i),2.)<.5?-1.:1.)*.0022;bounce+=texture2D(seaReflection,clamp(pu+po,.001,.999));}
bounce*=.2;
float pfr=max(.08,.035+.965*pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),5.));
nwPl=nwFilm*clamp(bounce.a,0.,1.)*.88;bounce.rgb*=.8;
outgoingLight=mix(outgoingLight,outgoingLight-reflectedLight.indirectSpecular+bounce.rgb*pfr,nwPl);}}
}
`;
// Sunlight thrown back up from the ground onto undersides (slabs over car ports, balcony soffits), and a
// little sky fill everywhere: it is lost in the sun but lifts the deep lane shade, so that a figure standing
// in it shows against the wall behind.
const BOUNCE = `
if(nwV>.5){
#if NUM_DIR_LIGHTS > 0
float nwWallB=exp(-max(nwPos.y-nwS.r,0.)*.62)*(1.-abs(nwN.y))*step(nwS.a,.95);
float nwGndB=smoothstep(.65,.95,nwN.y)*(.35+.65*smoothstep(1.0,.05,nwS.a))*(1.-step(-40.,nwS.g)*smoothstep(1.5,2.5,nwS.g-nwPos.y));
outgoingLight+=diffuseColor.rgb*directionalLights[0].color*(vec3(.048,.046,.042)*nwUnder+vec3(.032,.030,.026)*nwWallB+vec3(.038,.036,.032)*nwGndB);
#endif
outgoingLight+=diffuseColor.rgb*vec3(.046,.054,.066);
}else{
#if NUM_DIR_LIGHTS > 0
outgoingLight+=diffuseColor.rgb*directionalLights[0].color*vec3(.050,.042,.030)*nwUnder;
#endif
outgoingLight+=diffuseColor.rgb*vec3(.030,.040,.055);
}
`;
// Anisotropic broken sun streak along wet ground, lanes and road towards the low sun (shadow-gated via directLight.color).
const SUN_STREAK = `
#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )
if(nwV>.5){
  if(wxWet>.2)reflectedLight.directSpecular*=1.-.78*smoothstep(.2,.8,wxWet);
  if(nwStreak>.01){
    reflectedLight.directSpecular*=mix(1.,.28,nwStreak*smoothstep(.45,.05,roughnessFactor));
    vec3 svW=cameraPosition-vWPosAO; float svD=length(svW); vec3 svV=svW/max(svD,1e-3);
    vec2 svF=normalize(-svV.xz+vec2(1e-5)), svS=vec2(-svF.y,svF.x);
    float svAz=dot(svF,normalize(nwSun.xz));
    if(svAz>.25){
      vec3 svH=normalize(svV+nwSun);
      float hS=dot(svH.xz,svS)+nwStPert.x;
      float hF=dot(svH.xz,svF)+nwStPert.y;
      float rCl=clamp(roughnessFactor,0.,1.);
      float sSide=mix(.085,.21,rCl);
      float sFwd=mix(.48,.68,rCl);
      float lobe=exp(-(hS*hS)/(sSide*sSide)-(hF*hF)/(sFwd*sFwd));
      float core=exp(-(hS*hS)/(.065*.065)-(hF*hF)/(.46*.46))*smoothstep(.55,.06,rCl);
      float fres=.08+.92*pow(1.-clamp(svV.y,0.,1.),3.8);
      float distK=smoothstep(1.8,6.5,svD)*(1.-.22*smoothstep(100.,200.,svD));
      float streak=(lobe*.45+core*1.15)*fres*distK*nwStreak*nwStBreak*smoothstep(.25,.55,svAz);
      reflectedLight.directSpecular+=directLight.color*streak*.24;
    }
  }
}
#endif
`;
// Non-ground opaque Nam Wai surfaces that receive rain streaks, wet sills, and wall-foot splash (dry under cover).
const WET_SURF_KINDS = new Set(['pkplaster', 'pktile', 'pkbrick', 'pksheet', 'board', 'conc', 'roof', 'plaster', 'tile', 'brick', 'bark', 'hull', 'awning']);
const WET_COPING_KINDS = new Set(['pkplaster', 'pktile', 'pkbrick', 'conc', 'plaster', 'tile', 'brick']);
const RAIN_COPING = `
if(nwV>.5&&wxWet>.01){
  float rCop=wxWet*wxOpenV*exp(-max(nwBelow,0.)/1.4)*(1.-abs(wxWN.y));
  diffuseColor.rgb*=1.-.22*rCop;
  roughnessFactor=mix(roughnessFactor,.18,rCop*.7);
}
#include <lights_physical_fragment>`;
// The packed kinds (src/namwai_pack.js, names beginning pk): nwK 1 says the geometry carries a colour and a variant
// in place of UVs. Declared only for them, so every other kind's shader text is what it was.
const PK_DECL = `uniform float nwK;
vec3 nwCol(float c){c=floor(c+.5);return pow(V3(floor(c/1024.),mod(floor(c/32.),32.),mod(c,32.))/31.,V3(2.2));}
`;
function finish(mat, kind, P, K) {
  const baseKind = kind.endsWith('_p') ? kind.slice(0, -2) : kind;
  const pkd = kind.startsWith('pk') ? PK_DECL : '';
  withAO(mat, 'nw-' + kind, (s) => {
    Object.assign(s.uniforms, NW_SITE, NW_FIELD, NW_U, airU, mirrorUniforms, wetU, { nwPlaneY: NW_PLANE });
    s.uniforms.nwP = { value: P };
    if (pkd) s.uniforms.nwK = { value: K };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 nwUV;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nnwUV=uv;');
    const wg = baseKind === 'ground' || baseKind === 'lane' || baseKind === 'road' ? wetGround : '';
    const pd = baseKind === 'pkplaster' || baseKind === 'pksheet' || baseKind === 'board' ? paintDamageGLSL : '';
    const microFade = baseKind === 'road' || baseKind === 'lane'
      ? 'float nwNv=abs(dot(nonPerturbedNormal,normalize(vViewPosition)));normal=normalize(mix(nonPerturbedNormal,microNormal(-vViewPosition,normal,vec2(dFdx(nwHt),dFdy(nwHt))),(nwV>.5?(1.-smoothstep(.82,1.,nwFilm))*smoothstep(.015,.16,nwNv):(1.-nwFilm)*smoothstep(.10,.45,nwNv))));'
      : 'normal=normalize(mix(nonPerturbedNormal,microNormal(-vViewPosition,normal,vec2(dFdx(nwHt),dFdy(nwHt))),(1.-nwFilm)*smoothstep(.10,.45,abs(dot(nonPerturbedNormal,normalize(vViewPosition))))));';
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float pierMirrors,nwPlaneY; uniform sampler2D seaReflection,nwField; uniform mat4 seaMatrix; uniform vec2 wetFx;\n' + field + wg + pd + (nwOn('weathering') ? decl : decl.replace('vec3 nwWeather(', 'vec3 nwWeather(vec2 a,float b,float c,vec3 d){return vec3(0.);}\nvec3 nwWeatherFull(')) + pkd)
      .replace('#include <map_fragment>', '#include <map_fragment>\nvec2 nwWaterSlope=vec2(0.);' + pre + bodies[kind])
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=nwRough;')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + (bodies[kind].includes('nwWaterSlope=')
        ? 'normal=normalize((viewMatrix*vec4(normalize(vec3(-nwWaterSlope.x,1.,-nwWaterSlope.y)),0.)).xyz);'
        : !nwOn('micro') ? '' : microFade))
      .replace('#include <packing>', '#include <packing>\n' + scattering)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>' + (bodies[kind].includes('nwEmit') ? '\ntotalEmissiveRadiance+=nwEmit;' : ''))
      .replace('#include <lights_fragment_begin>', '#include <lights_fragment_begin>\n' + (wg ? SUN_STREAK : ''))
      .replace('#include <opaque_fragment>', BOUNCE + (WET.has(kind) || WET.has(baseKind) ? PLANAR : 'float nwPl=0.;\n') + '#include <opaque_fragment>')
      .replace('#include <fog_fragment>', baseKind === 'hill' ? 'gl_FragColor.rgb=mix(gl_FragColor.rgb,fogColor*mix(vec3(1.),vec3(.86,.90,.95),nwV*.35),nwP.x*clamp(1.0-vWPosAO.y*.0016,.40,.92)*(1.-nwGlint));' // nwGlint: the hill body's canopy shade
        : (mat.userData.giHooked ? FAR_FOG : '#include <fog_fragment>') + '\ngl_FragColor.rgb+=saltAir(normalize(vWPosAO-cameraPosition),length(vViewPosition))+nwGlint*mix(vec3(1.,.82,.6),vec3(1.,.96,.88),nwV);');
    if (WET_SURF_KINDS.has(kind)) {
      wetSurfaceHook(s, { open: '(1.-step(-40.,nwS.g)*smoothstep(1.5,2.5,nwS.g-nwPos.y))', height: 'nwAbove', gate: 'nwV>.5' });
      if (WET_COPING_KINDS.has(kind)) s.fragmentShader = s.fragmentShader.replace('#include <lights_physical_fragment>', RAIN_COPING);
    }
  });
  mat.name = 'Nam Wai ' + kind;
  mat.userData.scP = P.toArray();
  return mat;
}

const cache = new Map();
// kind: a key of `bodies`; rgb: sRGB colour; p: [x, y, z, w] parameters of that body (see namwai_surface.js).
export function nwMat(kind, rgb = [0.5, 0.5, 0.5], p = [0, 0, 1, 0], o = {}) {
  const key = kind + rgb.join() + p.join() + (o.key || '') + (o.k ? 'k' : '');
  if (cache.has(key)) return cache.get(key);
  const m = finish(new THREE.MeshStandardMaterial({
    color: new THREE.Color().setRGB(rgb[0], rgb[1], rgb[2], THREE.SRGBColorSpace), roughness: 0.8, metalness: 0, ...o.std,
  }), kind, new THREE.Vector4(p[0], p[1], p[2], p[3]), o.k ? 1 : 0);
  Object.assign(m.userData, o.userData);
  if (kind === 'ground' || kind === 'lane' || kind === 'road') m.userData.film = puddles(kind, p[0], p[3]);
  cache.set(key, m);
  return m;
}

const seedOf = (rgb) => (rgb[0] * 7.3 + rgb[1] * 3.1 + rgb[2] * 5.7) % 1;
export const nwPlaster = (rgb, flake = 0.7) => nwMat('plaster', rgb, [flake, 0, 1, seedOf(rgb)]);
export const nwTile = (rgb, w = 0.1, h = 0.1) => nwMat('tile', rgb, [w, h, 1, seedOf(rgb)]);
export const nwBrick = (rgb) => nwMat('brick', rgb, [0, 0, 1, seedOf(rgb)]);
export const nwConc = (rgb, dirt = 1) => nwReal(nwMat('conc', rgb, [0, 0, dirt, seedOf(rgb)]), 'conc');
export const nwRoof = (rgb) => nwMat('roof', rgb, [0, 0, 1, seedOf(rgb)]);
const noWx = (m) => { setWetClass(m, 0, 0); return m; };
export const nwGround = () => nwReal(noWx(nwMat('ground', [0.5, 0.5, 0.5], [0, 0, 1, 0], { key: 'nw' })), 'ground');
export const nwLane = (width) => nwReal(noWx(nwMat('lane', [0.5, 0.5, 0.5], [width / 2, 0, 1, width])), 'lane');
export const nwRoad = (width) => noWx(nwMat('road', [0.5, 0.5, 0.5], [width / 2, 0, 1, width]));
// amp: wave height factor; shallow 0..1 (muddy tidal water against deep water)
// weirZ, flow: a stream running towards -z with a weir at weirZ (flow 1: the stream, 2: the fall over the weir)
export const nwWater = (amp = 1, shallow = 0, weirZ = 0, flow = 0) => nwMat('water', [0.1, 0.1, 0.1], [weirZ, amp, shallow, flow], {
  std: { roughness: 0.08 }, userData: { noShadow: true, waterSurface: true, noAOMesh: true },
});
// Surroundings: the terrain beyond the play area (vertex-coloured; waterY: the tide level, wet mud just above it)
// and the far ridges across the bay (haze 0..1: how far the ridge has faded into the air).
const FAR = { giHooked: true, noAOMesh: true };
export const nwFar = (waterY) => nwMat('far', [1, 1, 1], [waterY, 0, 1, 0], { std: { vertexColors: true }, userData: FAR });
export const nwFarRoad = (hw) => noWx(nwMat('road', [0.3, 0.3, 0.3], [hw, 0, 1, 0], { key: 'far', userData: FAR }));
export const nwHill = (haze, dist) => nwMat('hill', [0.115, 0.195, 0.072], [haze, dist, 1, 0], { userData: { ...FAR, noShadow: true } });
// A moored boat's hull (wood 1: planked) riding in water at waterY.
export const nwHull = (rgb, wood, waterY) => nwMat('hull', rgb, [waterY, wood, 1, seedOf(rgb)], { userData: FAR });
// The village blocks beyond the play area: the house finishes, kept out of the play area's light volume.
export const nwFarWall = (kind, c) => nwFarOf(kind, c.map((v) => v * 0.62));
const nwFarOf = (kind, rgb) => nwMat(kind, rgb, kind === 'tile' ? [0.2, 0.1, 1, seedOf(rgb)] : [kind === 'plaster' ? 0.7 : 0, 0, 1, seedOf(rgb)], { key: 'far', userData: FAR });


// Packed bodies for the far-scenery finishes (packNamwaiFar below).
for (const k of ['roof', 'plaster', 'tile', 'brick', 'hull', 'hill']) {
  if (bodies[k]) bodies[k + '_p'] = bodies[k].replace(/\broughness\b/g, 'vRough');
}
// Merge the map's far-scenery finishes of one body into one vertex-indexed material. These batches are all
// noAOMesh (outside the play area): they are skipped by the GI bake, the AO pass and the planar mirror, so the
// merge changes draw calls only. Source finishes keep their own uniforms on the packed material.
const _packedFar = new Map();
function nwFarPacked(kind, flags, wetK, list) {
  const key = kind + '|' + flags + '|' + wetK;
  if (_packedFar.has(key)) return _packedFar.get(key);
  const m = nwMat(kind + '_p', [1, 1, 1], [0, 0, 1, 0], { std: { roughness: 1, metalness: 0 }, userData: { giHooked: flags.includes('gh'), noAOMesh: true, noShadow: flags.includes('ns') } });
  const wk = wetK.split(',').map(Number);
  if (wk[0] !== 1 || wk[1] !== 1) setWetClass(m, wk[0], wk[1]);
  const N = list.length;
  const cols = list.map((x) => new THREE.Vector3(x.color.r, x.color.g, x.color.b));
  const nwps = list.map((x) => new THREE.Vector4(...x.userData.scP));
  const roughs = list.map((x) => x.roughness);
  const base = m.onBeforeCompile;
  m.onBeforeCompile = (s) => {
    base(s);
    Object.assign(s.uniforms, { uCol: { value: cols }, uNwP: { value: nwps }, uRough: { value: roughs } });
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aMat;\nvarying float vMat;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMat = aMat;');
    const decl = `uniform vec3 uCol[${N}]; uniform vec4 uNwP[${N}]; uniform float uRough[${N}]; varying float vMat;`;
    s.fragmentShader = s.fragmentShader
      .replace('uniform vec4 nwSiteXf,nwP;', 'uniform vec4 nwSiteXf;')
      .replace(/\bnwP\b/g, 'uNwP[pIdx]')
      .replace('#include <common>', '#include <common>\n' + decl)
      .replace('#include <map_fragment>', '#include <map_fragment>\nint pIdx=int(vMat + 0.5); float vRough=uRough[pIdx]; diffuseColor.rgb *= uCol[pIdx];')
      .replace('float nwRough=roughness', 'float nwRough=vRough');
  };
  _packedFar.set(key, m);
  return m;
}
const _attr = (n, data) => new THREE.Float32BufferAttribute(data, n);
const _filled = (n, size, value) => { const a = new Float32Array(n * size); for (let i = 0; i < size; i++) a[i] = value[i]; for (let i = size; i < a.length; i += size) for (let k = 0; k < size; k++) a[i + k] = value[k]; return _attr(size, a); };
export function packNamwaiFar(b) {
  _packedFar.clear();
  const kinds = new Set(['roof', 'plaster', 'tile', 'brick', 'hull', 'hill']);
  const entries = [...b.batches.entries()], groups = new Map(), owner = new Map();
  for (const [mat, geos] of entries) {
    const name = mat.name || '', kind = name.startsWith('Nam Wai ') ? name.slice(8) : '';
    if (!kinds.has(kind) || !mat.userData.scP || !mat.userData.noAOMesh || mat.transparent || mat.alphaTest ||
        mat.map || mat.normalMap || mat.vertexColors || mat.side !== THREE.FrontSide || mat.metalness !== 0 ||
        mat.userData.beforeDraw || Array.isArray(mat)) continue;
    const u = mat.userData, flags = (u.noShadow ? 'ns' : '') + (u.giHooked ? 'gh' : '');
    const k = u.wxK ? u.wxK.value.toArray().map((v) => v.toFixed(2)).join(',') : '1,1,0';
    const gk = kind + '|' + flags + '|' + k;
    let g = groups.get(gk);
    if (!g) groups.set(gk, g = { kind, flags, wetK: k, mats: [], slices: [] });
    g.mats.push(mat); g.slices.push({ geos, col: [mat.color.r, mat.color.g, mat.color.b] });
    owner.set(mat, g);
  }
  for (const g of groups.values()) if (g.mats.length < 2) for (const m of g.mats) owner.delete(m);
  const geomOf = new Map();
  for (const g of groups.values()) {
    if (g.mats.length < 2) continue;
    const m = nwFarPacked(g.kind, g.flags, g.wetK, g.mats), all = [];
    for (let i = 0; i < g.mats.length; i++) {
      for (const geo of g.slices[i].geos) {
        const n = geo.attributes.position.count;
        geo.setAttribute('aMat', _filled(n, 1, [i]));
        all.push(geo);
      }
    }
    geomOf.set(g, { m, all });
  }
  const out = new Map();
  for (const [mat, geos] of entries) {
    const g = owner.get(mat);
    if (!g) { out.set(mat, geos); continue; }
    const rec = geomOf.get(g);
    if (!rec) { out.set(mat, geos); continue; }
    if (!out.has(rec.m)) out.set(rec.m, rec.all);
  }
  b.batches = out;
}
