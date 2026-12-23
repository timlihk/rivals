// Grounding for small props: one soft dark patch on the floor under each small solid, so a barrel or a crate
// standing in shade (where the sun's shadow map says nothing) no longer looks as if it floats. Built from the
// map's collision boxes after the world is merged: one instanced quad per prop, one draw call, multiply blend,
// no textures, no depth write. It is the only contact shading on the presets without screen-space AO (tablet,
// low, medium); with AO on it runs at reduced strength.
import * as THREE from 'three';
import { SURFACE } from './config_surface.js';
import { QUALITY } from './config_render.js';

const C = SURFACE.contact;
const U = { cbK: { value: 1 } };

// Which boxes get a patch, and where. Pure: colliders in, [{ x, z, y, hx, hz, pad, clip: [x0, z0, x1, z1] }] out.
// A box qualifies when it is prop-sized and stands on the y = 0 ground or on top of another box; the patch is
// clipped to that support so it never hangs over a platform edge.
export function blobList(colliders, cfg = C) {
  const out = [];
  for (const c of colliders) {
    if (out.length >= cfg.max) break;
    if (c.stair || c.dynamic) continue;
    const w = c.maxX - c.minX, d = c.maxZ - c.minZ, h = c.maxY - c.minY;
    const lo = Math.min(w, d), hi = Math.max(w, d);
    if (hi > cfg.maxSide || lo < cfg.minSide || h < cfg.minHeight || (lo < cfg.thin && hi > cfg.thinLong)) continue;
    const x = (c.minX + c.maxX) / 2, z = (c.minZ + c.maxZ) / 2;
    let y = null, clip = null;
    for (const s of colliders) {
      if (s === c || s.stair) continue;
      const gap = s.maxY - c.minY;
      if (gap < -cfg.reach[0] || gap > cfg.reach[1] || s.maxY > c.maxY - cfg.minHeight) continue;
      if (x < s.minX || x > s.maxX || z < s.minZ || z > s.maxZ) continue;
      if (y === null || s.maxY > y) { y = s.maxY; clip = [s.minX, s.minZ, s.maxX, s.maxZ]; }
    }
    if (y === null) {
      if (c.minY < -cfg.reach[1] || c.minY > cfg.reach[0]) continue;
      y = 0; clip = [-1e5, -1e5, 1e5, 1e5];
    }
    const pad = Math.min(cfg.pad[1], cfg.pad[0] + lo * cfg.padK);
    out.push({ x, z, y, hx: w / 2, hz: d / 2, pad, clip, col: c });
  }
  return out;
}

const VS = `
attribute vec4 cbBox; attribute vec4 cbClip; attribute vec2 cbY;
varying vec2 vP; varying vec4 vBox; varying float vPad, vFar;
void main() {
  vec2 p = cbBox.xy + position.xz * (cbBox.zw + cbY.y);
  p = clamp(p, cbClip.xy, cbClip.zw);
  vP = p; vBox = cbBox; vPad = cbY.y;
  vec4 mv = viewMatrix * vec4(p.x, cbY.x + ${C.lift.toFixed(4)}, p.y, 1.0);
  vFar = 1.0 - smoothstep(${C.fade[0].toFixed(1)}, ${C.fade[1].toFixed(1)}, -mv.z);
  gl_Position = projectionMatrix * mv;
}`;
const FS = `
uniform float cbK;
varying vec2 vP; varying vec4 vBox; varying float vPad, vFar;
void main() {
  float d = length(max(abs(vP - vBox.xy) - vBox.zw, 0.0));
  float wide = 1.0 - smoothstep(0.0, vPad, d);
  float a = (${C.core.toFixed(3)} * (1.0 - smoothstep(0.0, ${C.coreW.toFixed(3)}, d)) + ${C.wide.toFixed(3)} * wide * wide) * cbK * vFar;
  gl_FragColor = vec4(vec3(1.0 - a), 1.0);
}`;

let material = null;
function blobMaterial() {
  if (material) return material;
  material = new THREE.ShaderMaterial({
    name: 'Contact patches', uniforms: U, vertexShader: VS, fragmentShader: FS,
    blending: THREE.MultiplyBlending, transparent: true, depthWrite: false, toneMapped: false, fog: false,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
  material.userData.noAO = true;
  return material;
}

// The mesh for a built map, or null when nothing qualifies.
export function contactBlobs(colliders) {
  const list = blobList(colliders);
  if (!list.length) return null;
  const quad = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = quad.index;
  geo.setAttribute('position', quad.attributes.position);
  const box = new Float32Array(list.length * 4), clip = new Float32Array(list.length * 4), yp = new Float32Array(list.length * 2);
  list.forEach((b, i) => {
    box.set([b.x, b.z, b.hx, b.hz], i * 4); clip.set(b.clip, i * 4); yp.set([b.y, b.pad], i * 2);
  });
  geo.setAttribute('cbBox', new THREE.InstancedBufferAttribute(box, 4));
  geo.setAttribute('cbClip', new THREE.InstancedBufferAttribute(clip, 4));
  geo.setAttribute('cbY', new THREE.InstancedBufferAttribute(yp, 2));
  geo.instanceCount = list.length;
  const mesh = new THREE.Mesh(geo, blobMaterial());
  mesh.name = 'Contact patches';
  mesh.frustumCulled = false; mesh.castShadow = false; mesh.receiveShadow = false;
  mesh.matrixAutoUpdate = false; mesh.renderOrder = -5;
  mesh.userData.noAO = true;
  mesh.userData.blobOf = new Map(list.map((b, i) => [b.col, i])); // collider -> patch (a broken prop hides its own: src/destruct_shadow.js)
  return mesh;
}

// Full strength where the preset has no screen-space AO, reduced where it has.
export const blobStrength = (quality) => ((QUALITY[quality] || {}).ao ? C.withAO : 1);
export function setBlobQuality(quality) {
  const k = blobStrength(quality);
  if (U.cbK.value !== k) U.cbK.value = k;
}
