// Stage `mats`: every distinct world material on a sphere and an upright 1 m panel, one row of up to six per
// class (metal, concrete, wood, plaster, glass, ground, fabric, foliage, decal, other), rows laid out as islands
// 8 m apart so a row's close-up camera never looks through another row. Labels: name, source file, class, PBR.
import * as THREE from 'three';
import { boxGeo } from './geo.js';
import { addGround, matchAttributes } from './lookdev_world.js';
import { harvestMaterials } from './lookdev_harvest.js';
import { frameDistance, toWorld, litYaw } from './lookdev_cam.js';

const L = Object.freeze({ perRow: 4, dx: 1.45, rowGap: 10, colGap: 13, rowsPerCol: 4, sphereR: 0.3, panel: 1, vfov: 40, aspect: 16 / 9 });

function rowsOf(list) {
  const rows = [];
  let cur = null;
  for (const e of list) {
    if (!cur || cur.cls !== e.cls || cur.items.length >= L.perRow) { cur = { cls: e.cls, items: [] }; rows.push(cur); }
    cur.items.push(e);
  }
  const cols = Math.ceil(rows.length / L.rowsPerCol);
  return rows.map((r, i) => {
    const c = Math.floor(i / L.rowsPerCol), k = i % L.rowsPerCol, n = Math.min(L.rowsPerCol, rows.length - c * L.rowsPerCol);
    return { ...r, x: (c - (cols - 1) / 2) * L.colGap, z: ((n - 1) / 2 - k) * L.rowGap, id: r.cls + '-' + (rows.slice(0, i).filter((q) => q.cls === r.cls).length + 1) };
  });
}

function sphereGeo(r) {
  const g = new THREE.SphereGeometry(r, 48, 32), uv = g.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 2 * Math.PI * r, uv.getY(i) * Math.PI * r); // metres, like boxGeo
  return g;
}

// one cell at local x of a row (origin, yaw): panel behind, sphere in front; decals lie flat
function placeCell(b, e, row, lx) {
  const put = (g, p) => { const w = toWorld(row.origin, row.yaw, p); g.rotateY(row.yaw); g.translate(w[0], w[1], w[2]); b.add(e.mat, matchAttributes(g, e.attrs)); };
  if (e.cls === 'decal') { put(boxGeo(L.panel, 0.004, L.panel), [lx, 0.012, 0]); return; }
  put(boxGeo(L.panel, L.panel, 0.04), [lx, 0.52, -0.25]);
  put(sphereGeo(L.sphereR), [lx, L.sphereR + 0.02, 0.35]);
}
const cellX = (row, i) => (i - (row.items.length - 1) / 2) * L.dx;

export const stage = {
  name: 'mats',
  world(ctx, b) {
    const { list, skipped } = harvestMaterials(ctx.game, ctx.mapKey);
    const yaw = litYaw(ctx.game.lighting.sunDir.toArray());
    ctx.mats = { list, skipped, yaw, rows: rowsOf(list).map((r) => ({ ...r, origin: [r.x, 0, r.z], yaw })) };
    addGround(b);
    for (const row of ctx.mats.rows) row.items.forEach((e, i) => placeCell(b, e, row, cellX(row, i)));
  },
  setup(ctx) {
    for (const row of ctx.mats.rows) {
      row.items.forEach((e, i) => {
        const m = e.mat;
        const pbr = m.roughness !== undefined ? `r${(+m.roughness).toFixed(2)} m${(+m.metalness).toFixed(2)}` : m.type;
        const maps = (m.map ? 'C' : '') + (m.normalMap ? 'N' : '') + (m.roughnessMap ? 'R' : '');
        ctx.ui.label(e.name + (e.placeholder ? ' (not loaded on ' + ctx.mapKey + ')' : ''), `${e.source} ${pbr} ${maps || 'no maps'}`, toWorld(row.origin, row.yaw, [cellX(row, i), e.cls === 'decal' ? 0.3 : 1.18, -0.25]), 9);
      });
    }
  },
  cams(ctx) {
    const rows = ctx.mats.rows, yaw = ctx.mats.yaw;
    const xs = rows.map((r) => r.x), zs = rows.map((r) => r.z);
    const span = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs)) + 8;
    const over = { id: 'overview', pos: toWorld([0, 0, 0], yaw, [0, span * 0.55, span * 0.75]), look: [0, 0, 0], fov: 50, labels: false, note: 'every row from above' };
    const dist = frameDistance(L.perRow * L.dx, 1.3, L.vfov, L.aspect, 1.0);
    const per = rows.map((r) => {
      const flat = r.cls === 'decal';
      return { id: r.id, pos: toWorld(r.origin, r.yaw, [0, flat ? 3.4 : 1.15, flat ? 2.8 : dist]), look: toWorld(r.origin, r.yaw, [0, flat ? 0 : 0.52, flat ? -0.4 : 0]), fov: L.vfov, note: r.cls };
    });
    // the first row again against the light: sun-facing reflections and rim
    const r0 = rows[0], against = { id: 'against-light', pos: toWorld(r0.origin, r0.yaw, [0, 1.15, -dist]), look: toWorld(r0.origin, r0.yaw, [0, 0.52, 0]), fov: L.vfov, labels: false, note: r0.cls + ', from behind the row' };
    return [over, ...per, against];
  },
  info: (ctx) => ({ materials: ctx.mats.list.length, rows: ctx.mats.rows.length, skippedTypes: ctx.mats.skipped,
    byClass: ctx.mats.list.reduce((a, e) => ({ ...a, [e.cls]: (a[e.cls] || 0) + 1 }), {}),
    list: ctx.mats.list.map((e) => ({ name: e.name, source: e.source, cls: e.cls, type: e.mat.type,
      color: e.mat.color ? e.mat.color.getHexString() : null, roughness: e.mat.roughness, metalness: e.mat.metalness,
      map: !!e.mat.map, placeholder: e.placeholder, normalMap: !!e.mat.normalMap, roughnessMap: !!e.mat.roughnessMap })) }),
  list: (ctx) => ctx.mats.list.map((e) => e.name),
};
