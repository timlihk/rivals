// Decode normalized/interleaved glTF attributes into the kit's indexed float layout.
import * as THREE from 'three';
import { mergeAll, vgeo } from './vehicle_mesh.js';
import { CAR_TYPES } from './vehicle_types.js';
import { REAL_VEHICLE as CFG } from './vehicle_real_config.js';

const { Vector3: V3, Box3: B3, Matrix4: M4, BufferGeometry: BG, BufferAttribute: BA } = THREE;
export const CORNERS = ['FL', 'FR', 'RL', 'RR'];
export const PANE_KEYS = ['lens', 'ws', 'rs', 'side0L', 'side0R', 'side1L', 'side1R'];
export const emptyParts = () => ({ paint: [], trim: [], glass: [], plate: [], tyre: [] });

export function fitBounds(box, [length, width, height]) {
  const s = box.getSize(new V3()), c = box.getCenter(new V3());
  const scale = Math.min(1, length / s.x, height / s.y, width / s.z);
  const matrix = new M4().makeScale(scale, scale, scale).multiply(new M4().makeTranslation(-c.x, -box.min.y, -c.z));
  return { scale, matrix, source: box, bounds: box.clone().applyMatrix4(matrix) };
}

function* decode(mesh, fit, role) {
  const m = new M4().multiplyMatrices(fit.matrix, mesh.matrixWorld), nm = new THREE.Matrix3().getNormalMatrix(m);
  const a = mesh.geometry.attributes, n = a.position.count, plate = role === 'plates';
  const g = new BG(), p = new V3(), v = new V3();
  for (const k of plate ? ['position', 'normal', 'uv'] : ['position', 'normal', 'color', 'aux']) g.setAttribute(k, new BA(new Float32Array(n * (k === 'uv' ? 2 : 3)), k === 'uv' ? 2 : 3));
  const o = g.attributes, ids = new Uint8Array(n), cn = CORNERS.indexOf(role.slice(6));
  for (let i = 0; i < n; i++) {
    p.fromBufferAttribute(a.position, i).applyMatrix4(m); v.fromBufferAttribute(a.normal, i).applyNormalMatrix(nm);
    o.position.setXYZ(i, p.x, p.y, p.z); o.normal.setXYZ(i, v.x, v.y, v.z);
    if (plate) o.uv.setXY(i, a.uv.getX(i), 1 - a.uv.getY(i));
    else if (a.color) {
      o.color.setXYZ(i, a.color.getX(i), a.color.getY(i), a.color.getZ(i));
      o.aux.setXYZ(i, a._aux.getX(i), a._aux.getY(i), a._aux.getZ(i));
      ids[i] = role === 'glass' ? Math.round(a._aux.getW(i) * 8) : cn >= 0 ? cn + 1 : role === 'wheels' ? 1 + (p.x < 0 ? 2 : 0) + (p.z > 0 ? 1 : 0) : 0;
    }
    if ((i + 1) % 512 === 0) yield;
  }
  g.setIndex(Array.from(mesh.geometry.index.array));
  return { g, ids, role };
}

function* recoverPanes(far, near) {
  const tris = [], p = near.g.attributes.position, idx = near.g.index, vAt = (k) => new V3().fromBufferAttribute(p, idx.getX(k));
  for (let i = 0; i < idx.count; i += 3) {
    const id = near.ids[idx.getX(i)];
    if (id) tris.push([new THREE.Triangle(vAt(i), vAt(i + 1), vAt(i + 2)), id]);
  }
  const g = far.g.toNonIndexed(), pos = g.attributes.position, ids = new Uint8Array(pos.count), q = new V3(), v = new V3();
  for (let i = 0; i < pos.count; i += 3) {
    q.set(0, 0, 0);
    for (let j = 0; j < 3; j++) q.add(v.fromBufferAttribute(pos, i + j));
    q.multiplyScalar(1 / 3);
    let best = Infinity, id = 0;
    for (const [tri, tid] of tris) {
      const d = tri.closestPointToPoint(q, v).distanceToSquared(q);
      if (d < best) { best = d; id = tid; }
    }
    ids.fill(id, i, i + 3);
    if (i % 48 === 0) yield;
  }
  g.setIndex(Array.from(ids.keys()));
  return { ...far, g, ids };
}

function join(records) {
  const geo = mergeAll(records.map(r => r.g)), ids = new Uint8Array(geo.attributes.position.count);
  let s = 0;
  for (const r of records) { ids.set(r.ids, s); s += r.ids.length; }
  return { geo, ids };
}

function* shadowHull(rows) {
  const b = new B3(), p = new V3(), [, fy, mh] = CFG.hull;
  for (const { g } of rows) for (let j = 0, pos = g.attributes.position; j < pos.count; j++) b.expandByPoint(p.fromBufferAttribute(pos, j));
  yield;
  const y0 = Math.min(b.max.y - mh, Math.max(b.min.y, fy));
  return vgeo(new THREE.BoxGeometry(Math.max(0.05, b.max.x - b.min.x), Math.max(0.05, b.max.y - y0), Math.max(0.05, b.max.z - b.min.z)).translate((b.min.x + b.max.x) / 2, (y0 + b.max.y) / 2, (b.min.z + b.max.z) / 2), [1, 1, 1]);
}

export function* prepareModel(scene, meta) {
  scene.updateMatrixWorld(true);
  const root = scene.getObjectByProperty('name', 'near')?.parent;
  if (!root || root.userData.name !== 'vehicle') throw new Error(meta.key + ': missing root');
  const fit = fitBounds(new B3().setFromObject(root, true), meta.fit.box), model = { meta, fit, levels: {} };
  for (const lod of ['near', 'far']) {
    const rows = [];
    for (const mesh of root.getObjectByName(lod).children) {
      let row = yield* decode(mesh, fit, mesh.userData.name);
      if (row.role === 'glass' && lod === 'far') row = yield* recoverPanes(row, model.levels.near.window);
      rows.push(row); yield;
    }
    model.levels[lod] = {
      trim: join(rows.filter(r => r.role === 'trim' || r.role.startsWith('wheel'))),
      window: rows.find(r => r.role === 'glass'),
      paint: rows.filter(r => r.role.startsWith('paint')),
      plates: rows.find(r => r.role === 'plates')?.g,
    };
    if (lod === 'far') model.hull = yield* shadowHull(rows.filter(r => r.role !== 'glass'));
  }
  const dims = fit.bounds.getSize(new V3()), src = CAR_TYPES[meta.key] || CAR_TYPES.van, sx = dims.x / src.L;
  const spec = model.spec = { ...src, kind: meta.key, L: dims.x, W: dims.z,
    axles: meta.axles.map(x => x * fit.scale + fit.matrix.elements[12]),
    tyre: { r: meta.tyre.r * fit.scale, w: src.tyre.w * fit.scale },
    shut: { ...src.shut, doors: src.shut.doors.map(x => x * sx) } };
  const { trim, window } = model.levels.near, wb = boundsById(trim.geo.attributes.position, trim.ids);
  model.wheels = Object.fromEntries(CORNERS.map((c, k) => {
    const bounds = wb.get(k + 1);
    return [c, { bounds, center: bounds.getCenter(new V3()), r: bounds.getSize(new V3()).y / 2 }];
  }));
  spec.tyre.w = model.wheels.FL.bounds.max.z - model.wheels.FL.bounds.min.z;
  const boxes = model.panes = boundsById(window.g.attributes.position, window.ids), rg = b => b && [b.min.x, b.max.x];
  spec.glass = { ...src.glass, ws: rg(boxes.get(1)), rs: rg(boxes.get(2)), side: [boxes.get(3), boxes.get(5)].filter(Boolean).map(rg) };
  const sy = dims.y / Math.max(...src.top.map(k => k[1]));
  spec.top = src.top.map(([x, y]) => [x * sx, y * sy]);
  spec.belt = src.belt.map(([x, y]) => [x * sx, y * sy]);
  for (const id of [1, 2]) {
    const pane = boxes.get(id);
    if (!pane) continue;
    const { min, max } = pane, top = spec.top.filter(([x]) => x < min.x || x > max.x);
    top.push([min.x, id === 1 ? max.y : min.y], [max.x, id === 1 ? min.y : max.y]);
    spec.top = top.sort((a, b) => b[0] - a[0]);
  }
  return model;
}

function boundsById(pos, ids) {
  const boxes = new Map(), p = new V3();
  for (let i = 0; i < ids.length; i++) {
    const id = ids[i];
    if (id) (boxes.get(id) || boxes.set(id, new B3()).get(id)).expandByPoint(p.fromBufferAttribute(pos, i));
  }
  return boxes;
}
