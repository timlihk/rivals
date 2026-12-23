// Opaque static scenery can share the sun's depth material across surface paints.
// Old Town's planar reflections also need the original normals and linear paint tint.
import * as THREE from 'three';
import { combineCells } from './render_cells.js';
import { RENDER } from './config_render.js';
import { bucketTriangles } from './render_shadow.js';

const materials = new Map(), identity = new THREE.Matrix4();

function proxyMaterial(side) {
  if (!materials.has(side)) {
    const m = new THREE.MeshBasicMaterial({ side });
    m.name = 'Static scenery cells';
    m.userData.mirrorTones = true;
    materials.set(side, m);
  }
  return materials.get(side);
}

function eligible(o, town) {
  if (!o.isMesh || !o.visible || !o.castShadow || !o.frustumCulled || o.matrixAutoUpdate ||
      !o.matrix.equals(identity) || o.isBatchedMesh || o.isInstancedMesh || o.isSkinnedMesh ||
      o.customDepthMaterial || o.userData.noAO) return false;
  const m = o.material, g = o.geometry;
  if (!m || Array.isArray(m) || (town && !m.name.startsWith('town/'))) return false;
  const u = m.userData;
  if (u.hkExtra || u.hkNear || u.hkFar || u.dxTwin || u.beforeDraw || u.noMirror ||
      m.transparent || m.alphaTest || m.wireframe || m.displacementMap || m.shadowSide != null ||
      g.drawRange.start !== 0 || g.drawRange.count !== Infinity || !g.attributes.normal) return false;
  if (!g.boundingSphere) g.computeBoundingSphere();
  const radius = g.boundingSphere.radius;
  return radius >= RENDER.shadow.propMax && (town || radius < RENDER.shadow.batchCell * 2);
}

// Indices are local to the source mesh. Copy each referenced vertex once per
// cell, preserving winding and the distinct normals at hard edges.
function append(cell, g, indices, tint, cast = null) {
  const ids = new Map(), p = g.attributes.position, n = g.attributes.normal, from = cell.index.length;
  for (const i of indices) {
    if (!ids.has(i)) {
      ids.set(i, cell.pos.length / 3);
      cell.pos.push(p.getX(i), p.getY(i), p.getZ(i));
      if (tint) {
        cell.normal.push(n.getX(i), n.getY(i), n.getZ(i));
        cell.color.push(tint.r, tint.g, tint.b);
      }
    }
    cell.index.push(ids.get(i));
  }
  if (cast) sunCasters(cell, from, cast);
}

// What the sun's depth pass needs of a cell. three draws the far side of a one-sided material into the shadow
// map, and the sun is a fixed parallel light, so a triangle that faces it is thrown away by the rasteriser every
// time: such triangles are left out of the caster's index (the same depth image, fewer vertices to run). The
// shadow map comes out bit for bit the same. cast: { sun: [x, y, z], side, skip }.
const CASTER = { edge: 1e-4 };
function sunCasters(cell, from, cast) {
  if (cast.skip) return;
  const P = cell.pos, I = cell.index, [sx, sy, sz] = cast.sun;
  for (let k = from; k < I.length; k += 3) {
    const a = I[k] * 3, b = I[k + 1] * 3, c = I[k + 2] * 3;
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2];
    const vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, len = Math.hypot(nx, ny, nz);
    if (!(len > 0)) continue;
    const facing = (nx * sx + ny * sy + nz * sz) / len;
    if (cast.side === THREE.FrontSide && facing > CASTER.edge) continue;
    if (cast.side === THREE.BackSide && facing < -CASTER.edge) continue;
    cell.cast.push(I[k], I[k + 1], I[k + 2]);
  }
}

// A small prop still belongs to the independent distance cull. If its bounds
// overlap a batch of the same material, preserve that batch's sort position too.
function mergeTownCells(world) {
  const bins = new Map();
  for (const o of world.children) {
    if (!o.isMesh) continue;
    if (!bins.has(o.material)) bins.set(o.material,[]);
    bins.get(o.material).push(o);
  }
  for (const group of bins.values()) {
    if (group.length < 2 || !group.some(o=>o.userData.passSource)) continue;
    const rest = group.filter(o=>!o.userData.passSource);
    for (const o of group) if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
    const batch = group.filter(o=>o.userData.passSource &&
      !rest.some(q=>q.geometry.boundingBox.intersectsBox(o.geometry.boundingBox)));
    combineCells(world,batch);
  }
}

// Old Town's sun casters are drawn in coarser cells than the mirror proxies (RENDER.shadow.casterCell):
// the sun's shadow box follows the camera and takes in a hundred of the fine cells at once, each a draw call. A
// coarse cell holds its fine cells' caster faces with its own copy of only the vertices they use.
function casterCellKey(side, cell) {
  const k = RENDER.shadow.casterCell / RENDER.shadow.fountainCell, [x, z] = cell.split(',').map(Number);
  return side + ':' + Math.floor(x / k) + ',' + Math.floor(z / k);
}

function addCasters(groups, key, side, pos, cast) {
  if (!groups.has(key)) groups.set(key, { side, pos: [], index: [] });
  const g = groups.get(key), ids = new Map();
  for (const i of cast) {
    if (!ids.has(i)) { ids.set(i, g.pos.length / 3); g.pos.push(pos[3 * i], pos[3 * i + 1], pos[3 * i + 2]); }
    g.index.push(ids.get(i));
  }
}

function casterMesh({ side, pos, index }) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(index);
  const caster = new THREE.Mesh(geo, proxyMaterial(side));
  Object.assign(caster.userData, { passProxy: true, noPropCull: true, noMirror: true, sunCaster: true });
  caster.matrixAutoUpdate = false;
  caster.visible = false;
  caster.castShadow = true; caster.receiveShadow = false;
  return caster;
}

// sun (Old Town): the fixed direction towards the sun; the proxies then keep the mirror's job and separate meshes
// (coarser cells, casterCellKey) cast the shadows.
export function batchStaticPasses(world, town, sun = null) {
  const groups = new Map(), proxies = [], casters = new Map();
  const cellSize = town ? RENDER.shadow.fountainCell : RENDER.shadow.passCell;
  for (const o of world.children) {
    if (!eligible(o,town)) continue;
    const g = o.geometry, m = o.material;
    for (const [cell,indices] of bucketTriangles(g.attributes.position.array,g.index?.array, cellSize)) {
      const key = m.side + ':' + cell;
      if (!groups.has(key)) groups.set(key, {side:m.side, cell, pos:[], normal:[], color:[], index:[], cast:[]});
      append(groups.get(key), g, indices, town ? m.color : null, sun ? { sun, side: m.side, skip: !!m.userData.noSunCast } : null);
    }
    o.userData.passSource = town;
    o.castShadow = false;
  }
  if (town) mergeTownCells(world);
  for (const {pos, normal, color, index, side, cast, cell} of groups.values()) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    if (town) {
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
    }
    geo.setIndex(index);
    const mesh = new THREE.Mesh(geo,proxyMaterial(side));
    mesh.userData.passProxy = true;
    mesh.userData.noPropCull = true;
    mesh.userData.noMirror = !town;
    mesh.matrixAutoUpdate = false;
    mesh.visible = false;
    mesh.castShadow = !sun;
    world.add(mesh);
    proxies.push(mesh);
    if (sun && cast.length) addCasters(casters, casterCellKey(side, cell), side, pos, cast);
  }
  for (const c of casters.values()) { const mesh = casterMesh(c); world.add(mesh); proxies.push(mesh); }
  world.userData.passProxies = proxies;
}
