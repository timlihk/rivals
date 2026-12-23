// Leaves of the shared vegetation (src/namwai_flora.js): where a leaf card stands, and what a scanned leaf set adds to
// its shading. The scans are optional packs (tools/flora-bake.py, src/real_maps.js `leaves`); without them the painted
// cut-outs stay on the same cards.
import * as THREE from 'three';
import { norm } from './flora_math.js';

export const SPRAY = Object.freeze({
  share: 0.62,   // length of a spray against the old crown card it replaces
  min: 0.3,      // m, shortest spray
  count: 2.1,    // sprays per old card: 0.62^2 * 2.1 = 0.8 of the old leaf area, so there is less overdraw
  up: 0.3,       // how far shoots turn up toward the light
  stray: 0.95,   // how far they stray from pointing straight out of the crown
  twist: 0.16,   // the outer corners lie this far off the card's plane, so a card never shows as a flat sheet
  sway: 0.55,    // the foot of a spray moves this share of its tip
});

// How a scanned set is shaded: tilt = strength of the leaf normals, test = cut-out threshold (the scans cover less of
// a card than the painted blobs, and coarse mips would lose the crown), waxy = roughness of the leaf's face.
export const LEAF_SCAN = Object.freeze({ tilt: 0.9, test: 0.3, waxy: 0.6, cover: 0.22 });

// One spray: a card standing with its lower edge on the twig and its v axis along `out`.
// -> { P: four corners (lower pair first), len }
export function sprayCard(rnd, centre, d, len) {
  const out = norm([d[0] + (rnd() - 0.5) * SPRAY.stray, d[1] * 0.7 + SPRAY.up + (rnd() - 0.5) * SPRAY.stray, d[2] + (rnd() - 0.5) * SPRAY.stray]);
  const r = norm([rnd() - 0.5, rnd() - 0.5, rnd() - 0.5]);
  const u = norm([out[1] * r[2] - out[2] * r[1], out[2] * r[0] - out[0] * r[2], out[0] * r[1] - out[1] * r[0]]);
  const n = [out[1] * u[2] - out[2] * u[1], out[2] * u[0] - out[0] * u[2], out[0] * u[1] - out[1] * u[0]];
  const at = (su, sv, k) => [0, 1, 2].map((i) => centre[i] + u[i] * su * len * 0.5 + out[i] * sv * len * 0.5 + n[i] * k * len);
  const w = (rnd() - 0.5) * 2 * SPRAY.twist;
  return [at(-1, -1, 0), at(1, -1, 0), at(1, 1, w), at(-1, 1, -w)];
}

const neutral = () => { const t = new THREE.DataTexture(new Uint8Array([188, 188, 255, 255]), 1, 1); t.needsUpdate = true; return t; };
let NEUTRAL;
// nwLeafN: the leaf normals; nwLeafK: x strength (0 = painted set), y texture size in texels, z coverage kept per mip
export const leafUniforms = () => ({ nwLeafN: { value: (NEUTRAL ||= neutral()) }, nwLeafK: { value: new THREE.Vector4(0, 1, 0, 0) } });

export const LEAF_DECL = 'uniform sampler2D nwLeafN; uniform vec4 nwLeafK;';
// before the alpha test: minified scans keep their coverage (box-filtered mips thin a crown out with distance)
export const LEAF_ALPHA = `if(nwLeafK.z>0.){vec2 lt=vMapUv*nwLeafK.y,lx=dFdx(lt),ly=dFdy(lt);
diffuseColor.a*=1.+max(0.,.5*log2(max(max(dot(lx,lx),dot(ly,ly)),1e-6)))*nwLeafK.z;}`;
// after the crown's own normal is set: each leaf tilts it by its scan. nwThrough: 1 on a leaf, 0 on wood.
export const LEAF_NORMAL = `float nwThrough=1.,nwGloss=1.;
if(nwLeafK.x>0.){
vec3 ln=texture2D(nwLeafN,vMapUv).xyz; nwThrough=ln.z; ln.xy=ln.xy*2.-1.;
vec3 q0=dFdx(vViewPosition),q1=dFdy(vViewPosition); vec2 s0=dFdx(vMapUv),s1=dFdy(vMapUv);
vec3 gn=normalize(cross(q0,q1)),a0=cross(gn,q0),a1=cross(q1,gn);
vec3 lt=a1*s0.x+a0*s1.x,lb=a1*s0.y+a0*s1.y; float dt=max(dot(lt,lt),dot(lb,lb));
if(dt>0.) normal=normalize(normal-(lt*ln.x+lb*ln.y)*inversesqrt(dt)*nwLeafK.x);
}`;

// Every leaf material in use, by set ('village', 'fine') and kind, with the clones the maps make of them.
const users = [];
export function trackLeaf(m, set, kind, uniforms) {
  const painted = m.map, test = m.alphaTest, rough = m.roughness;
  const add = (mat) => users.push({ mat, set, kind, uniforms, painted, test, rough });
  add(m);
  const clone = m.clone;
  m.clone = function () { const c = clone.call(this); add(c); return c; };
  return m;
}

// Swaps one set to a scanned leaf set ({ broad, broadn, shrub, shrubn, grass }) or back to the painted one (null).
export function setFloraLeaves(set, maps) {
  for (const u of users) {
    if (u.set !== set) continue;
    const col = maps?.[u.kind], nor = maps?.[u.kind + 'n'], grass = u.kind === 'grass';
    u.mat.map = col || u.painted;
    u.mat.alphaTest = col ? LEAF_SCAN.test : u.test;
    u.mat.roughness = col && !grass ? LEAF_SCAN.waxy : u.rough; // grass is told apart by its roughness of 1
    u.uniforms.nwLeafN.value = nor || (NEUTRAL ||= neutral());
    u.uniforms.nwLeafK.value.set(nor ? LEAF_SCAN.tilt : 0, col ? col.image.height : 1, col ? LEAF_SCAN.cover : 0, 0);
  }
}
