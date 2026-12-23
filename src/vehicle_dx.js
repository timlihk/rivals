// Per-instance damage of the batched vehicles (src/vehicle_batch.js): a small float texture per batch
// (glass, trim, paint) holding, for every BatchedMesh instance, (bits, split01, split12, char): which windows are
// shattered and which lamps are shot out (bit layout in src/destruct_vehicle.js) and the x boundaries
// between the side windows, and how charred a wrecked car is (src/destruct_wreck.js). The vehicle shaders (src/vehicle_paint.js) read it with the instance index,
// so breaking a window is one texel write: no geometry or program changes.
import * as THREE from 'three';

const W = 256; // texels per row
const NO_SPLIT = -99; // "this car has no side window here" (the shader compares against it)
function blank() {
  const t = new THREE.DataTexture(new Float32Array([0, -99, -99, 0]), 1, 1, THREE.RGBAFormat, THREE.FloatType);
  t.needsUpdate = true;
  return t;
}
export const VDX = { glass: { value: blank() }, trim: { value: blank() }, paint: { value: blank() } };

export function makeDxTexture(mesh, kind) {
  const n = Math.max(1, mesh.maxInstanceCount), rows = Math.ceil(n / W), data = new Float32Array(W * rows * 4);
  for (let i = 0; i < W * rows; i++) { data[i * 4 + 1] = -99; data[i * 4 + 2] = -99; }
  const tex = new THREE.DataTexture(data, W, rows, THREE.RGBAFormat, THREE.FloatType);
  tex.minFilter = tex.magFilter = THREE.NearestFilter;
  tex.needsUpdate = true;
  const old = VDX[kind].value;
  VDX[kind].value = tex;
  mesh.userData.dxTex = tex;
  if (old && old.image.width > 1) old.dispose(); // the previous map's
}

export function setInstanceDx(mesh, id, bits, s0 = NO_SPLIT, s1 = NO_SPLIT, char = 0) {
  const tex = mesh && mesh.userData && mesh.userData.dxTex;
  if (!tex || !Number.isInteger(id) || id < 0) return;
  const d = tex.image.data, o = id * 4;
  if (o + 3 >= d.length) return; // a stale instance id from an older batch: ignore it, never grow the map
  // NaN bits or a NaN window split would be written straight into the texel the shader reads as an int
  const b = bits | 0, a0 = Number.isFinite(s0) ? s0 : NO_SPLIT, a1 = Number.isFinite(s1) ? s1 : NO_SPLIT;
  const ch = Number.isFinite(char) ? Math.max(0, Math.min(1, char)) : 0;
  if (d[o] === b && d[o + 1] === a0 && d[o + 2] === a1 && d[o + 3] === ch) return;
  d[o] = b; d[o + 1] = a0; d[o + 2] = a1; d[o + 3] = ch;
  tex.needsUpdate = true;
}

// Vertex side: the instance's texel, local position and normal (vehicle space) for the fragment hooks.
// (three defines USE_BATCHING for the vertex stage only, so the fragment side tests vDx.x instead)
export const DX_VS_DECL = 'uniform highp sampler2D vdxTex; flat varying vec4 vDx; varying vec3 vDxLoc; varying vec3 vDxN;';
export const DX_VS = [
  'vDx = vec4(0.0, -99.0, -99.0, 0.0); vDxLoc = position; vDxN = normal;',
  '#ifdef USE_BATCHING',
  '{ int di = int(getIndirectIndex(gl_DrawID)); int dw = textureSize(vdxTex, 0).x; vDx = texelFetch(vdxTex, ivec2(di % dw, di / dw), 0); }',
  '#endif',
].join('\n');
export const DX_FS_DECL = 'flat varying vec4 vDx; varying vec3 vDxLoc; varying vec3 vDxN;\nbool dxBit(int b) { return ((int(vDx.x + 0.5) >> b) & 1) == 1; }';
// glass: a lamp lens (aux.z > 0.5) of a shot-out lamp, or a shattered window, is not drawn; a hit window
// (bit + CRAZE) turns into a web of fractures (the glass shader's crazing, vCraze)
export const CRAZE = 10;
export const DX_GLASS_FS = [
  'if (vDx.x > 0.5) {',
  '  if (vAux.z > 0.5) { if (dxBit(vDxLoc.x > 0.0 ? 8 : 9)) discard; }',
  '  else { vec3 dn = normalize(vDxN); int dk = vDxLoc.x > vDx.y ? 0 : vDxLoc.x > vDx.z ? 1 : 2;',
  '    int dw = dn.x > 0.35 ? 0 : dn.x < -0.35 ? 1 : (dn.z > 0.0 ? 5 : 2) + dk;',
  '    if (dxBit(dw)) discard;',
  '    if (dxBit(dw + ' + CRAZE + ')) vCraze = max(vCraze, 0.85); }',
  '}',
].join('\n');
// trim: the bulbs and reflectors of a shot-out lamp go dark
export const DX_TRIM_FS = 'bool dxOut = vDx.x > 0.5 && vAux.z > 0.0 && dxBit(vDxLoc.x > 0.0 ? 8 : 9);';
// a wrecked car (vDx.w > 0): the paint burnt to a dull, nearly black film with no clear coat left, the trim
// dark too (src/vehicle_paint.js paint and trim hooks)
export const DX_CHAR_PAINT_FS = 'if (vDx.w > 0.0) { diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.032, 0.028, 0.026) * (0.7 + 0.6 * vhNoise(vWPosAO * 9.0)), vDx.w); roughnessFactor = mix(roughnessFactor, 0.92, vDx.w); metalnessFactor *= 1.0 - vDx.w; vCoat *= 1.0 - vDx.w; }';
export const DX_CHAR_TRIM_FS = 'if (vDx.w > 0.0) { diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.03, 0.028, 0.026), vDx.w * 0.85); roughnessFactor = mix(roughnessFactor, 0.9, vDx.w); }';
