// Collects the static world's drawn triangles for the skin (src/damage_skin.js) when a map loads: every plain
// mesh under the world group, in world space, with a finish code per triangle from its material (the
// material's impactFinish when it has one, else its name), glass and screens marked as such. Breakable props
// (their twin batches), instanced, skinned, sprite and line objects are left out: marks go on the building.
import { skinFrom, FINISH_CODE, OPAQUE, GLASS, COAT, CLAD_RENDER, CLAD_STONE } from './damage_skin.js';
import { claddingUniforms } from './hk_cladding.js';

const SKIP = -3; // left out of the skin: thin dressing (cloth, flags, leaves) that neither carries a mark nor hides one
import { DAMAGE } from './config_damage.js';

const NAMES = [
  [/glass|glazing|pane|window|screen|mirror|water|neon|lamp|light/i, GLASS],
  [/sky|cloud|leaf|foliage|grass blade|vine|cloth|linen|canvas|flag|awning|rope|wire|cable/i, SKIP],
  [/tile|terrazzo|mosaic/i, FINISH_CODE.tile],
  [/brick/i, FINISH_CODE.brick],
  [/plaster|render|stucco|wash|paint/i, FINISH_CODE.plaster],
  [/steel|metal|iron|alum|corrug|container|zinc|tin|chrome|rail/i, FINISH_CODE.metal],
  [/wood|timber|joinery|plank|board|shutter|door/i, FINISH_CODE.wood],
  [/grass|lawn|turf/i, FINISH_CODE.grass],
  [/dirt|soil|earth|mud|sand|gravel/i, FINISH_CODE.dirt],
  [/concrete|cement|stone|granite|marble|pav|asphalt|road|cobble|kerb|curb|slab|ground|floor|deck|wall|plinth/i, FINISH_CODE.concrete],
];
// the finish code of a material (cached on it)
export function finishOf(mat) {
  if (!mat) return GLASS;
  const ud = mat.userData || {};
  if (ud.dmgFinish !== undefined) return ud.dmgFinish;
  let code;
  if (ud.seeThroughPane || mat.transmission > 0 || (mat.transparent && mat.opacity < 0.98)) code = GLASS;
  else if (mat.alphaTest > 0) code = SKIP; // cut-out leaves, fences, cloth: thin, never a surface or a cover
  else if (ud.impactFinish && FINISH_CODE[ud.impactFinish] !== undefined) code = FINISH_CODE[ud.impactFinish];
  else if (ud.impactFinish === 'glass') code = GLASS;
  else if (ud.damageFinish === 'coat') code = COAT; // painted sheet: metal on a wall, the collider's class on a floor
  else code = (NAMES.find(([re]) => re.test(mat.name || '')) || [null, OPAQUE])[1];
  if (code === OPAQUE && mat.metalness >= DAMAGE.skin.metalAt) code = FINISH_CODE.metal; // an unnamed steel panel
  Object.defineProperty(ud, 'dmgFinish', { value: code, enumerable: false, configurable: true });
  return code;
}

const plain = (o) => o.isMesh && !o.isInstancedMesh && !o.isSkinnedMesh && o.geometry && o.geometry.attributes.position
  && !(o.material && !Array.isArray(o.material) && o.material.userData && o.material.userData.dxTwin);

// every axis-facing triangle of the plain meshes under root, in world space: visit(x0..z2, code)
function eachFacing(meshes, visit) {
  const p = new Float32Array(9), hk = new Float32Array(4), minA = DAMAGE.skin.minArea * 2;
  for (const o of meshes) {
    const g = o.geometry, P = g.attributes.position, I = g.index, m = o.matrixWorld.elements, total = I ? I.count : P.count;
    const groups = g.groups && g.groups.length ? g.groups : [{ start: 0, count: total, materialIndex: 0 }];
    for (const gr of groups) {
      const mat = Array.isArray(o.material) ? o.material[gr.materialIndex] : o.material, HK = g.attributes.hk;
      // a wall of Central's cladding program: openings decided per point (src/damage_cladding.js)
      const code = HK && mat && !mat.transparent ? (/school/i.test(mat.name || '') ? CLAD_RENDER : CLAD_STONE) : finishOf(mat);
      const end = Math.min(gr.start + gr.count, total);
      for (let i = gr.start; i + 2 < end; i += 3) {
        for (let v = 0; v < 3; v++) {
          const k = I ? I.getX(i + v) : i + v, x = P.getX(k), y = P.getY(k), z = P.getZ(k), q = v * 3;
          p[q] = m[0] * x + m[4] * y + m[8] * z + m[12];
          p[q + 1] = m[1] * x + m[5] * y + m[9] * z + m[13];
          p[q + 2] = m[2] * x + m[6] * y + m[10] * z + m[14];
        }
        const ax = p[3] - p[0], ay = p[4] - p[1], az = p[5] - p[2], bx = p[6] - p[0], by = p[7] - p[1], bz = p[8] - p[2];
        const nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx, l = Math.hypot(nx, ny, nz);
        if (l < minA || Math.max(Math.abs(nx), Math.abs(ny), Math.abs(nz)) < 0.9 * l) continue;
        if (HK) { const k = I ? I.getX(i) : i; hk[0] = HK.getX(k); hk[1] = HK.getY(k); hk[2] = HK.getZ(k); hk[3] = HK.getW(k); }
        if (code !== SKIP) visit(p, code, HK ? hk : null);
      }
    }
  }
}

// the six faces of a box as triangles (a destructible pane or glass object: drawn in its own twin batch)
function boxFaces(b, visit, code) {
  const x = [b.minX, b.maxX], y = [b.minY, b.maxY], z = [b.minZ, b.maxZ], p = new Float32Array(9);
  const quad = (a, c, d, e) => { for (const t of [[a, c, d], [a, d, e]]) { t.forEach((v, i) => p.set(v, i * 3)); visit(p, code); } };
  quad([x[1], y[0], z[0]], [x[1], y[1], z[0]], [x[1], y[1], z[1]], [x[1], y[0], z[1]]);
  quad([x[0], y[0], z[0]], [x[0], y[0], z[1]], [x[0], y[1], z[1]], [x[0], y[1], z[0]]);
  quad([x[0], y[1], z[0]], [x[0], y[1], z[1]], [x[1], y[1], z[1]], [x[1], y[1], z[0]]);
  quad([x[0], y[0], z[0]], [x[1], y[0], z[0]], [x[1], y[0], z[1]], [x[0], y[0], z[1]]);
  quad([x[0], y[0], z[1]], [x[1], y[0], z[1]], [x[1], y[1], z[1]], [x[0], y[1], z[1]]);
  quad([x[0], y[0], z[0]], [x[0], y[1], z[0]], [x[1], y[1], z[0]], [x[1], y[0], z[0]]);
}

// root: the world group; glass: boxes of the destructible glass (panes, glassware, screens), which are drawn in
// twin batches left out above. Returns the skin, or null when there is nothing to index.
export function buildSkin(root, glass = []) {
  if (!root || typeof root.traverse !== 'function') return null; // a stub world (tests) has nothing drawn
  root.updateMatrixWorld(true);
  const meshes = [];
  root.traverse((o) => { if (plain(o)) meshes.push(o); });
  let n = 12 * glass.length;
  eachFacing(meshes, () => { n++; });
  n = Math.min(n, DAMAGE.skin.maxTris);
  const pos = new Float32Array(n * 9), meta = new Int16Array(n), info = new Float32Array(n * 4);
  let t = 0;
  const put = (p, code, hk = null) => { if (t < n) { pos.set(p, t * 9); if (hk) info.set(hk, t * 4); meta[t++] = code; } };
  eachFacing(meshes, put);
  for (const b of glass) boxFaces(b, put, GLASS);
  return t ? skinFrom(pos.subarray(0, t * 9), meta.subarray(0, t), DAMAGE.skin.cell, info.subarray(0, t * 4), claddingUniforms.hkKit.value) : null;
}
