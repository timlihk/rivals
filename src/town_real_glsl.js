// REALTOWN shader hooks: Old Town's procedural plates (src/town_surface.js finish) take their scan at the point the
// plate is read. The plate's colour, roughness (its alpha) and relief normal are faded to the scan's by the shared
// fade pk<key>_on (src/peak_real_state.js); everything the program draws after the plate (wash, history, joints,
// peeling and the brick behind it, stains, lamps, rain, damage marks) is untouched and lies on top of the scan.
// The scan's normal and height are handed to the normal stage in trN / trK / trH. The sampling library
// (pk<key>At / Hex / Tri, calibration to the configured mean) is the shared one, src/peak_real_glsl.js.
import * as THREE from 'three';
import { realDecl, realSample, realTriplanar } from './peak_real_glsl.js';
import { BRICK } from './town_history.js';
import { PLATE_SCAN, PLATE_MIX, BRICK_SCAN, HOLE_BRICK, BARK_TINT, TOWN_SURFACES } from './town_real_config.js';

const f = (v) => (Number.isInteger(v) ? v.toFixed(1) : String(+v.toFixed(5)));
const v2 = (a) => `vec2(${f(a[0])},${f(a[1])})`;
const v3 = (a) => `vec3(${a.map(f).join(',')})`;
const PAVING = new Set(['setts', 'flags']);
const LUM = 'vec3(.2126,.7152,.0722)';

// The scanned surfaces one plate's program samples (its own, the bared brick under render, the bark in the timber).
export function scanKeys(key) {
  const own = PLATE_SCAN[key];
  if (!own) return [];
  if (key === 'limewash') return [own, 'tbrick'];
  if (key === 'timber') return [own, 'tbark'];
  return [own];
}

// The linear colour the bark tint is written into the batch's vertex colours as (src/town_tint.js paintGeometry).
const barkLinear = () => { const c = new THREE.Color(BARK_TINT); return [c.r, c.g, c.b]; };

const BRICK_UV = `
// one scanned brick, joint centre to joint centre, for a procedural brick: cell (its column and course), loc 0..1
float trHash(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
vec2 trBrickUv(vec2 cell,vec2 loc){
  float kb=floor(trHash(cell+61.)*${f(BRICK_SCAN.courses)}), j=floor(trHash(cell+67.)*${f(BRICK_SCAN.bricks)});
  float u0=mod(kb,2.)<.5?${f(BRICK_SCAN.u0[0])}:${f(BRICK_SCAN.u0[1])};
  return vec2(u0+(j+loc.x)/${f(BRICK_SCAN.bricks)},${f(BRICK_SCAN.v0)}+(kb+loc.y)/${f(BRICK_SCAN.courses)});
}
const vec2 trBrickG=vec2(${f(1 / BRICK_SCAN.bricks)},${f(1 / BRICK_SCAN.courses)});`;

// Declarations ahead of main(): the shared library for the program's scans, the hand-over to the normal stage and,
// by plate, the brick window, the paving height and the bark sampler.
export function townRealDecl(key, size) {
  const keys = scanKeys(key);
  if (!keys.length) return '';
  const own = keys[0], s = TOWN_SURFACES[own];
  let out = keys.map((k) => '#define PK_REAL_' + k + '\n').join('') + realDecl(keys) + keys.map(realSample).join('') +
    '\nvec3 trN=vec3(0.,0.,1.); float trK=0., trH=.5;\n';
  if (key === 'brick' || key === 'limewash') out += BRICK_UV;
  if (PAVING.has(key)) {
    out += `
// the paving relief walk reads the scan's height where the scan is in (u: plate tile units)
float trPavH(vec2 u,vec2 dx,vec2 dy){
  float h=textureGrad(normalMap,u,dx,dy).b;
  if(${PLATE_MIX[key]?.keep ? 'false' : `pk${own}_on>0.`}){ const float S=${f(size / s.tile)}; h=mix(h,textureGrad(pk${own}_o,u*S,dx*S,dy*S).b,pk${own}_on); }
  return h; }`;
  }
  if (key === 'timber') out += realTriplanar('tbark') + `\nvec3 trBarkN=vec3(0.,1.,0.); float trBarkK=0.;\nconst vec3 trBarkTint=${v3(barkLinear())};`;
  return out;
}

// Where on the scan this fragment reads: trU (scan tile units) and its screen gradients.
function scanUv(key, k, size) {
  if (PAVING.has(key)) return `vec2 trU=tUv*${f(size)}*pk${k}T, trGx=tDx*${f(size)}*pk${k}T, trGy=tDy*${f(size)}*pk${k}T;`;
  if (key !== 'brick') return `vec2 trU=vMapUv*${f(size)}*pk${k}T, trGx=dFdx(trU), trGy=dFdy(trU);`;
  // the brick bond of the plate and of the high tiers' joints (src/town_history.js brickHistory)
  return `vec2 trB=vMapUv*${v2([BRICK.cols, BRICK.rows])}, trGx=dFdx(trB)*trBrickG, trGy=dFdy(trB)*trBrickG;
    float trRow=floor(trB.y), trId=mod(trRow,${f(BRICK.rows)}), trX=trB.x+trId*.5+wxHash(vec2(trId,19.))*.48, trCol=floor(trX);
    vec2 trU=trBrickUv(vec2(mod(trCol,${f(BRICK.cols)}),trId),vec2(trX-trCol,trB.y-trRow));`;
}

// The plate sample replaced by the scan (inserted before `diffuseColor *= sampledDiffuseColor;`). size: metres the
// plate covers (src/town_surface.js RECIPES, src/town_paving.js PAVING).
export function townRealMap(key, size) {
  const keys = scanKeys(key);
  if (!keys.length) return '';
  const k = keys[0], s = TOWN_SURFACES[k], o = PLATE_MIX[key];
  const pick = o.hex ? `pkRS trS; if(townDetail>.9) trS=pk${k}Hex(trU,trGx,trGy); else trS=pk${k}At(trU,trGx,trGy);` : `pkRS trS=pk${k}At(trU,trGx,trGy);`;
  return `
  {
    ${scanUv(key, k, size)}
    float trOn=pk${k}_on;
    if(trOn>0.){
      ${pick}
      vec3 trM=${v3(s.mean)}, trC=mix(trM,trS.col,${f(o.contrast)});
      ${o.plate ? `trC*=mix(1.,dot(sampledDiffuseColor.rgb,${LUM})/dot(trM,${LUM}),${f(o.plate)});` : ''}
      ${o.ratio ? `trC*=${v3(o.ratio)};` : ''}
      trC*=mix(1.,trS.ao,.35);
      sampledDiffuseColor=vec4(mix(sampledDiffuseColor.rgb,trC,trOn),mix(sampledDiffuseColor.a,trS.rough,trOn${o.rough !== undefined ? '*' + f(o.rough) : ''}));
      trN=trS.nrm; trK=trOn${o.ratio ? '*.6' : ''}; trH=trS.h;
    }
  }${key === 'timber' ? BARK_MAP : ''}`;
}

// The market trees' bark (a colour of the timber batch): the bark scan triplanar on the world position, its normal
// in world space for the normal stage.
const BARK_MAP = `
  #ifdef USE_COLOR
  if(pktbark_on>0. && distance(vColor.rgb,trBarkTint)<.004){
    vec3 trP=vWPosAO, trV=normalize(cameraPosition-trP), trNw=inverseTransformDirection(normalize(vNormal),viewMatrix);
    pkRS trT=pktbarkTri(trP,trNw,dFdx(trP),dFdy(trP),trV);
    sampledDiffuseColor=vec4(mix(sampledDiffuseColor.rgb,trT.col*mix(1.,trT.ao,.4),pktbark_on),mix(sampledDiffuseColor.a,trT.rough,pktbark_on));
    trBarkN=trT.nrm; trBarkK=pktbark_on; trK=0.;
  }
  #endif`;

// Normal stage, right after the plate's normal is read (tangent space, the plate's own frame; paving: z is height).
export function townRealNormal(key) {
  if (!scanKeys(key).length) return '';
  if (PAVING.has(key) && !PLATE_MIX[key]?.keep) return '\n\tmapN.xy=mix(mapN.xy,trN.xy,trK); mapN.z=mix(mapN.z,trH*2.-1.,trK);';
  if (PAVING.has(key)) return '\n\tmapN.xy+=trN.xy*trK;';
  const keep = PLATE_MIX[key]?.keep || 0;
  if (keep > 0) return `\n\tmapN.xy=mapN.xy*mix(1.,${f(keep)},trK)+trN.xy*trK;`;
  return '\n\tmapN.xy=mix(mapN.xy,trN.xy,trK);';
}
// Bark, after the normal maps: the triplanar normal (world space) taken into view space.
export const townRealBarkNormal = `
  if(trBarkK>0.) normal=normalize(mix(normal,normalize(mat3(viewMatrix)*trBarkN),trBarkK));`;

// Brick bared where the render has fallen (in src/town_history.js limewashHistory, ahead of the line that lays the
// clay into the hole): the scanned bricks on that bond, at the bond's clay colour; rubble walls keep their stone.
export const HOLE_ANCHOR = 'diffuseColor.rgb=mix(diffuseColor.rgb,clay,wFall);';
export const townRealHole = `
    #ifdef PK_REAL_tbrick
    if(pktbrick_on>0.){
      vec2 trHb=coatUV*${v2(HOLE_BRICK.bond)}; trHb.x+=floor(trHb.y)*.5;
      vec2 trHc=floor(trHb), trHu=trBrickUv(trHc,trHb-trHc);
      vec2 trHx=dFdx(coatUV)*${v2(HOLE_BRICK.bond)}*trBrickG, trHy=dFdy(coatUV)*${v2(HOLE_BRICK.bond)}*trBrickG;
      vec3 trHs=pktbrickCol(textureGrad(pktbrick_c,trHu,trHx,trHy).rgb);
      clay=mix(clay,trHs*${v3(HOLE_BRICK.clay.map((c, i) => c / TOWN_SURFACES.tbrick.mean[i]))},pktbrick_on*(1.-wRubble));
    }
    #endif
    `;
