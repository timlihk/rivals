// Flags on poles along a map's boundary walls (visual only: no colliders, outside the playable bounds, so
// the pinned gameplay geometry is untouched). The cloth moves in its vertex shader with the weather wind
// (src/weather_wind.js flagHook): every vertex sits at its pole top and carries aFlag = (u, v, len, h).
import * as THREE from 'three';
import { WIND } from './config_world.js';
import { flagHook, flagDepth } from './weather_wind.js';

import { addWindProps } from './props_wind_fabric.js';

let mats = null;
function materials() {
  if (mats) return mats;
  const cloth = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide });
  cloth.onBeforeCompile = flagHook;
  cloth.customProgramCacheKey = () => 'wxflag';
  cloth.userData.windDepth = flagDepth();
  cloth.userData.noAOMesh = true;
  cloth.userData.noCull = true;
  const pole = new THREE.MeshStandardMaterial({ color: 0x9a9da0, metalness: 0.7, roughness: 0.35 });
  mats = { cloth, pole };
  return mats;
}

function clothGeo(x, y, z, F, col) {
  const nu = F.segU + 1, nv = F.segV + 1, n = nu * nv;
  const pos = new Float32Array(n * 3), flag = new Float32Array(n * 4), nor = new Float32Array(n * 3), c = new Float32Array(n * 3), idx = [];
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const k = j * nu + i;
    pos.set([x, y, z], k * 3); flag.set([i / F.segU, j / F.segV, F.w, F.h], k * 4); nor.set([0, 0, 1], k * 3);
    const shade = 0.9 + 0.1 * (j % 2);
    c.set([col[0] * shade, col[1] * shade, col[2] * shade], k * 3);
    if (i < F.segU && j < F.segV) idx.push(k, k + nu, k + 1, k + 1, k + nu, k + nu + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  g.setAttribute('aFlag', new THREE.BufferAttribute(flag, 4));
  g.setIndex(idx);
  return g;
}

// the highest wall top within 1.5 m of (x, z), or 0
function wallTop(cols, x, z) {
  let top = 0;
  for (const c of cols) if (x > c.minX - 1.5 && x < c.maxX + 1.5 && z > c.minZ - 1.5 && z < c.maxZ + 1.5 && c.maxY < 40 && c.maxY > top && c.minY < 0.5) top = c.maxY;
  return top;
}

export function addFlags(b, mapKey, bounds) {
  const count = WIND.flags[mapKey] || 0, F = WIND.flag;
  if (!count || !bounds) return;
  addWindProps(b, mapKey);
  const { cloth, pole } = materials();
  const W = bounds.maxX - bounds.minX, D = bounds.maxZ - bounds.minZ, per = 2 * (W + D);
  for (let k = 0; k < count; k++) {
    // spread along the perimeter, starting a third of the way along the first side
    let s = ((k + 0.33) / count) * per, x, z;
    if (s < W) { x = bounds.minX + s; z = bounds.minZ - F.out; } else if ((s -= W) < D) { x = bounds.maxX + F.out; z = bounds.minZ + s; }
    else if ((s -= D) < W) { x = bounds.maxX - s; z = bounds.maxZ + F.out; } else { s -= W; x = bounds.minX - F.out; z = bounds.maxZ - s; }
    const wall = wallTop(b.colliders, x, z);
    if (wall < F.minWall) continue;
    const top = wall + F.rise;
    b.add(pole, new THREE.CylinderGeometry(F.pole, F.pole * 1.2, top, 6).translate(x, top / 2, z));
    b.add(cloth, clothGeo(x, top - 0.05, z, F, WIND.flagColors[k % WIND.flagColors.length]));
  }
}
