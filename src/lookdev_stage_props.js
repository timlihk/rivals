// Stage `props`: every prop builder and prop model (src/lookdev_props_list.js) in rows on the neutral ground, a
// soldier at the left end of each row for scale (1.8 m), a camera per row and a close-up per prop.
import * as THREE from 'three';
import { townMaterials } from './town_surface.js';
import { townBench } from './town_piazza.js';
import { marketStall } from './town_market.js';
import { WorldBuilder } from './geo.js';
import { addGround, addSoldier, updateSoldiers, soldiersReady } from './lookdev_world.js';
import { PROP_ENTRIES } from './lookdev_props_list.js';
import { frameDistance } from './lookdev_cam.js';

const L = Object.freeze({ rowLen: 44, gap: 1.4, rowGap: 11, vfov: 40, aspect: 16 / 9, soldierPad: 2.2 });

// Build into a scratch builder to measure the prop (footprint and height); null when it builds nothing.
function measure(entry, M, D) {
  const wb = new WorldBuilder(), box = new THREE.Box3(), add = wb.add.bind(wb);
  wb.add = (mat, geo) => { geo.computeBoundingBox(); box.union(geo.boundingBox); return add(mat, geo); };
  entry.build(wb, M, 0, 0, D);
  for (const geos of wb.batches.values()) for (const g of geos) g.dispose();
  return box.isEmpty() ? null : box;
}

function layout(items) {
  const rows = [];
  let row = null;
  for (const it of items) {
    const w = it.box.max.x - it.box.min.x;
    if (!row || row.len + w + L.gap > L.rowLen) { row = { items: [], len: 0 }; rows.push(row); }
    row.items.push({ ...it, w, off: row.len });
    row.len += w + L.gap;
  }
  return rows.map((r, i) => {
    const z = ((rows.length - 1) / 2 - i) * L.rowGap, x0 = -r.len / 2;
    return { id: 'row' + i, z, x0, items: r.items.map((it) => ({ ...it, x: x0 + it.off - it.box.min.x, z: z - (it.box.min.z + it.box.max.z) / 2 })) };
  });
}

export const stage = {
  name: 'props',
  world(ctx, b, M, D) {
    addGround(b);
    const items = [], skipped = [];
    const entries = ctx.mapKey === 'town' ? PROP_ENTRIES.map(entry => {
      if (entry.id === 'bench') return {...entry, file:'town_piazza.js',build:(b,m,x,z)=>townBench(b,townMaterials(m),x,z,'x')};
      if (entry.id === 'awning') return {...entry,file:'town_market.js',build:(b,m,x,z)=>marketStall(b,townMaterials(m),x,z,1)};
      return entry;
    }) : PROP_ENTRIES;
    for (const e of entries) {
      if (e.available && !e.available()) { skipped.push(e.id); continue; }
      const box = ctx.safe('measure ' + e.id, () => measure(e, M, D)) || (e.hint && new THREE.Box3(
        new THREE.Vector3(-e.hint[0] / 2, 0, -e.hint[2] / 2), new THREE.Vector3(e.hint[0] / 2, e.hint[1], e.hint[2] / 2)));
      if (box) items.push({ entry: e, box }); else skipped.push(e.id);
    }
    const rows = layout(items);
    for (const r of rows) for (const it of r.items) ctx.safe('build ' + it.entry.id, () => it.entry.build(b, M, it.x, it.z, D));
    ctx.props = { rows, skipped, soldiers: [] };
  },
  setup(ctx) {
    for (const r of ctx.props.rows) {
      ctx.props.soldiers.push(addSoldier(ctx.game, r.x0 - L.soldierPad, r.z, Math.PI));
      for (const it of r.items) {
        const top = it.box.max.y, cx = it.x + (it.box.min.x + it.box.max.x) / 2;
        ctx.ui.label(it.entry.id, it.entry.file, [cx, top + 0.25, r.z], 16);
      }
    }
  },
  ready: (ctx) => soldiersReady(ctx.props.soldiers),
  update(ctx, dt) { updateSoldiers(ctx.props.soldiers, dt); },
  cams(ctx) {
    const rows = ctx.props.rows, out = [];
    const depth = rows.length * L.rowGap;
    out.push({ id: 'overview', pos: [0, depth * 0.9 + 8, depth / 2 + 22], look: [0, 0, 0], fov: 50, labels: false, note: 'every row' });
    for (const r of rows) {
      const d = frameDistance(-r.x0 * 2 + L.soldierPad + 2, 6, L.vfov, L.aspect, 1.05);
      out.push({ id: r.id, pos: [-L.soldierPad / 2, 3.2, r.z + d], look: [-L.soldierPad / 2, 1.4, r.z], fov: L.vfov, labels: false, note: r.items.map((i) => i.entry.id).join(' ') });
    }
    for (const r of rows) for (const it of r.items) {
      const bx = it.box, w = bx.max.x - bx.min.x, h = bx.max.y - bx.min.y, dz = bx.max.z - bx.min.z;
      const cx = it.x + (bx.min.x + bx.max.x) / 2, cy = Math.max(0.6, h * 0.45);
      const d = frameDistance(Math.max(w, dz) + 0.8, h + 0.6, L.vfov, L.aspect, 1.15) + dz / 2;
      out.push({ id: 'item:' + it.entry.id, pos: [cx + d * 0.45, cy + d * 0.3, r.z + d * 0.9], look: [cx, cy * 0.8, r.z], fov: L.vfov, note: it.entry.file });
    }
    return out;
  },
  info: (ctx) => ({ props: ctx.props.rows.reduce((n, r) => n + r.items.length, 0), rows: ctx.props.rows.length, skipped: ctx.props.skipped,
    list: ctx.props.rows.flatMap((r) => r.items.map((it) => ({ id: it.entry.id, file: it.entry.file, size: it.box.getSize(new THREE.Vector3()).toArray().map((v) => +v.toFixed(2)) }))) }),
  list: (ctx) => ctx.props.rows.flatMap((r) => r.items.map((it) => it.entry.id)),
};
