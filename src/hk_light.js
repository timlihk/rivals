// Low-resolution irradiance from street lamps and the four arcade elevations.
// Bake once. Pavement materials interpolate the result with one trilinear lookup at night.
import * as THREE from 'three';
import { HK_BOUNDS as B, HK_FURNITURE, HK_PRINCES as P } from './hk_config.js';

const NX = 80, NY = 4, NZ = 56, HEIGHT = 8;
const DX = (B.maxX-B.minX)/NX, DZ = (B.maxZ-B.minZ)/NZ;
let volume;
const materials = new WeakMap();
const deadStreet = new Set();

function buildSources() {
  const sources = [];
  HK_FURNITURE.lamps.forEach(([x, z, dx, dz, h = 8.5], idx) => {
    if (!deadStreet.has(idx)) sources.push([x + dx * 1.6, z + dz * 1.6, h, 10]);
  });
  const [x0, z0, x1, z1] = P.tower;
  for (let z = z0 + 2; z < z1; z += 5) sources.push([x0 - .8, z, 3.2, 5], [x1 + .8, z, 3.2, 5]);
  for (let x = x0 + 2; x < x1; x += 5) sources.push([x, z0 - .8, 3.2, 5], [x, z1 + .8, 3.2, 5]);
  return sources;
}

function fillVolume(data) {
  data.fill(0);
  for (const [x, z, h, r] of buildSources()) {
    const ix = (x - B.minX) / DX - .5, iz = (z - B.minZ) / DZ - .5;
    for (let k = Math.max(0, Math.floor(iz - r / DZ)); k < Math.min(NZ, iz + r / DZ + 1); k++) {
      for (let i = Math.max(0, Math.floor(ix - r / DX)); i < Math.min(NX, ix + r / DX + 1); i++) {
        const planar = ((i - ix) * DX) ** 2 + ((k - iz) * DZ) ** 2;
        for (let j = 0; j < NY; j++) {
          const delta = h - (j + .5) * HEIGHT / NY;
          const falloff = Math.max(0, 1 - (planar + delta * delta * .32) / (r * r));
          const idx = (k * NY + j) * NX + i;
          data[idx] = Math.min(255, data[idx] + Math.round(170 * falloff * falloff));
        }
      }
    }
  }
}

function irradiance() {
  if (volume) return volume;
  const data = new Uint8Array(NX * NY * NZ);
  fillVolume(data);
  volume = new THREE.Data3DTexture(data, NX, NY, NZ);
  volume.format = THREE.RedFormat;
  volume.minFilter = volume.magFilter = THREE.LinearFilter;
  volume.needsUpdate = true;
  return volume;
}

export function setHkStreetLamp(x, z, on, radius = 2.4) {
  let best = -1, bestD2 = radius * radius;
  HK_FURNITURE.lamps.forEach(([lx, lz, dx, dz], idx) => {
    const hx = lx + dx * 1.6, hz = lz + dz * 1.6;
    const d2 = (hx - x) ** 2 + (hz - z) ** 2;
    if (d2 < bestD2) { bestD2 = d2; best = idx; }
  });
  if (best < 0) return false;
  if (on) deadStreet.delete(best); else deadStreet.add(best);
  if (volume) { fillVolume(volume.image.data); volume.needsUpdate = true; }
  return true;
}

export function resetHkLight() {
  if (!deadStreet.size) return;
  deadStreet.clear();
  if (volume) { fillVolume(volume.image.data); volume.needsUpdate = true; }
}

export function warmIrradiance() { return irradiance(); }

// the street lamps' light at night on a world material's shader (the pavements here; the damage materials, src/struct_light.js)
export function lampLight(shader) {
  shader.uniforms.hkLight={value:irradiance()};
  shader.fragmentShader=shader.fragmentShader.replace('#include <common>',
    '#include <common>\nuniform highp sampler3D hkLight;')
    .replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
        vec3 hkUV=(vWPosAO-vec3(${B.minX.toFixed(2)},0.,${B.minZ.toFixed(2)}))/vec3(${(NX*DX).toFixed(2)},${HEIGHT.toFixed(1)},${(NZ*DZ).toFixed(2)});
        if (wxFillCol.r>0. && all(greaterThan(hkUV.xz,vec2(0.))) && all(lessThan(hkUV.xz,vec2(1.))))
          totalEmissiveRadiance+=diffuseColor.rgb*vec3(1.4,.83,.43)*texture(hkLight,hkUV).r;`);
}

export function litPavement(source) {
  if (materials.has(source)) return materials.get(source);
  const mat=source.clone();
  if (source && source.userData && source.userData.giHooked) mat.userData.giHooked = true;
  mat.userData.hkLight = irradiance();
  mat.onBeforeCompile=shader => {
    source.onBeforeCompile(shader);
    lampLight(shader);
  };
  mat.customProgramCacheKey=()=>source.customProgramCacheKey()+'-central-pavement';
  materials.set(source,mat);
  return mat;
}
