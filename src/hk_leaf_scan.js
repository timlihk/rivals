// Central's scanned leaves: the optional pack 'real-hkcentral-<tier>-leaves' (tools/flora-bake.py, a spray of
// photo-scanned leaves on a drawn twig and its normals) on the map's own leaf cards (src/hk_foliage.js). Until
// the pack arrives, under ?real=0, on low and in the single-file build the leaves stay the ones the card shader
// cuts out of noise (src/hk_surface.js leafCard). Uniforms are shared by every leaf-card material and its copies.
import * as THREE from 'three';

export const HK_LEAF = Object.freeze({
  keys: Object.freeze(['broad', 'broadn']),
  test: 0.3,                       // cut-out threshold on the scan's alpha
  cover: 0.22,                     // coverage kept per mip level (box-filtered mips thin a crown with distance)
  tilt: 0.85,                      // strength of the scanned leaf normals on the crown's rounded normal
  ref: [0.0185, 0.0549, 0.0109],   // linear colour of the ordinary street tree's card (src/hk_trees.js LEAF.unknown): the bake's mean
  waxy: 0.56,                      // roughness of a leaf's face (the painted cards: 0.62 to 0.82)
});

let blank = null;
const neutral = () => { if (!blank) { blank = new THREE.DataTexture(new Uint8Array([188, 188, 255, 255]), 1, 1); blank.needsUpdate = true; } return blank; };
// hkLeafK: x 1 = scanned set shown, y texture height in texels, z coverage kept per mip, w normal strength
export const leafScanU = { hkLeafC: { value: null }, hkLeafN: { value: null }, hkLeafK: { value: new THREE.Vector4(0, 1, 0, 0) } };

// The loader's hook (src/real_hooks.js): the scanned set ({ broad, broadn }) or null for the drawn leaves.
export function setCentralLeaves(maps) {
  const col = maps?.broad || null, nor = maps?.broadn || null;
  leafScanU.hkLeafC.value = col || neutral();
  leafScanU.hkLeafN.value = nor || neutral();
  leafScanU.hkLeafK.value.set(col ? 1 : 0, col ? col.image.height : 1, col ? HK_LEAF.cover : 0, nor ? HK_LEAF.tilt : 0);
}
export const leafScanUniforms = () => { if (!leafScanU.hkLeafC.value) setCentralLeaves(null); return leafScanU; };
export const centralLeavesShown = () => leafScanU.hkLeafK.value.x > 0.5;

export const LEAF_SCAN_VS = ['#include <common>\nvarying vec2 vHkUv;', '#include <begin_vertex>\nvHkUv=uv;'];
export const LEAF_SCAN_DECL = 'uniform sampler2D hkLeafC,hkLeafN; uniform vec4 hkLeafK; varying vec2 vHkUv;\n';
// In the card body, in place of the noise cut-out: sets `a` (leaf colour), leaves hkLn for the normal stage.
// Returns from the scan branch with the same names the drawn branch sets (lf: 1 inside a leaf, cl / cl2 tone fields).
const f = (v) => v.toFixed(4);
export const LEAF_SCAN_CUT = `
  vec4 hkLt=texture2D(hkLeafC,vHkUv); vec2 hkLu=vHkUv*hkLeafK.y, hkLx=dFdx(hkLu), hkLy=dFdy(hkLu);
  float hkLa=hkLt.a*(1.+max(0.,.5*log2(max(max(dot(hkLx,hkLx),dot(hkLy,hkLy)),1e-6)))*hkLeafK.z);
  if(hkLa<${HK_LEAF.test.toFixed(2)}) discard;
  hkLn=texture2D(hkLeafN,vHkUv);
  a=hkLt.rgb*diffuseColor.rgb/vec3(${HK_LEAF.ref.map(f).join(',')})*mix(.78,1.16,cl);`;
// After the crown's own normal is set: each leaf tilts it by its scan (the frame comes from the card's uv).
export const LEAF_SCAN_NORMAL = `
if(hkLeafK.w>0.&&hkLeafK.x>.5){
  vec2 hkT=hkLn.xy*2.-1.;
  vec3 q0=dFdx(vViewPosition),q1=dFdy(vViewPosition); vec2 s0=dFdx(vHkUv),s1=dFdy(vHkUv);
  vec3 gn2=normalize(cross(q0,q1)),a0=cross(gn2,q0),a1=cross(q1,gn2);
  vec3 lt2=a1*s0.x+a0*s1.x,lb2=a1*s0.y+a0*s1.y; float dt2=max(dot(lt2,lt2),dot(lb2,lb2));
  if(dt2>0.) normal=normalize(normal-(lt2*hkT.x+lb2*hkT.y)*inversesqrt(dt2)*hkLeafK.w);
}`;
