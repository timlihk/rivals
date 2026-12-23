// What a broken prop leaves in the shading beyond its own triangles, and how it goes with the prop.
//   sun shadow   A whole-map batch casts through grid chunks that share its vertex buffer but have index
//                buffers of their own (src/render_shadow.js installShadowCull). Breaking a prop collapses its
//                range of the batch's index buffer (src/destruct.js), which the chunks never see, so its
//                shadow stayed on the ground. The prop's vertices are collapsed too: every index buffer that
//                draws them (the colour mesh, its shadow chunks) loses the triangles with no extra pass.
//   contact patch The soft dark patch under each small solid (src/contact_blobs.js) is shrunk to nothing
//                while its collider is broken.
// Both happen once per break / reset (no per-frame cost); a reset puts back exactly what was there.

// collapse (on = false) or restore the vertices that the index values `idx` (the range's own, as built)
// point at; store[key] keeps their original positions
export function collapseVerts(geo, idx, on, store, key) {
  const pos = geo && geo.attributes && geo.attributes.position;
  if (!pos || !idx || !idx.length) return;
  let rec = store[key];
  if (!rec) {
    const ids = Uint32Array.from(new Set(idx)), xyz = new Float32Array(ids.length * 3), a = pos.array;
    for (let j = 0; j < ids.length; j++) { const v = ids[j] * 3; xyz[j * 3] = a[v]; xyz[j * 3 + 1] = a[v + 1]; xyz[j * 3 + 2] = a[v + 2]; }
    rec = store[key] = { ids, xyz };
  }
  const a = pos.array, { ids, xyz } = rec;
  let lo = Infinity, hi = -1;
  for (let j = 0; j < ids.length; j++) {
    const v = ids[j] * 3, s = on ? j * 3 : 0;
    a[v] = xyz[s]; a[v + 1] = xyz[s + 1]; a[v + 2] = xyz[s + 2];
    if (v < lo) lo = v;
    if (v + 3 > hi) hi = v + 3;
  }
  pos.addUpdateRange(lo, hi - lo);
  pos.needsUpdate = true;
}

// the contact-patch mesh of a built world (src/contact_blobs.js), or null
export function findBlobs(world) {
  let mesh = null;
  if (world && world.traverse) world.traverse((o) => { if (!mesh && o.userData && o.userData.blobOf) mesh = o; });
  return mesh;
}
// shrink (on = false) or restore the contact patch of collider c
export function showBlob(mesh, c, on) {
  if (!mesh) return;
  const k = mesh.userData.blobOf.get(c);
  if (k === undefined) return;
  const box = mesh.geometry.attributes.cbBox, yp = mesh.geometry.attributes.cbY, saved = mesh.userData.blobSaved || (mesh.userData.blobSaved = new Map());
  if (!saved.has(k)) saved.set(k, [box.array[k * 4 + 2], box.array[k * 4 + 3], yp.array[k * 2 + 1]]);
  const [hx, hz, pad] = on ? saved.get(k) : [0, 0, 0];
  box.array[k * 4 + 2] = hx; box.array[k * 4 + 3] = hz; yp.array[k * 2 + 1] = pad;
  box.addUpdateRange(k * 4, 4); yp.addUpdateRange(k * 2, 2);
  box.needsUpdate = true; yp.needsUpdate = true;
}

// The shading of a breakable prop def (its colliders, its triangle ranges) shown or hidden. Called by
// src/destruct.js where it collapses / restores the prop's own triangles.
export class PropShade {
  constructor() { this.blobs = null; }
  onMap(world) { this.blobs = findBlobs(world); }
  prop(def, on, mesh) {
    for (const c of def.cols || [def.collider]) showBlob(this.blobs, c, on);
    const store = def.shade || (def.shade = {});
    // a crate's range of its twin batch (def.range, src/destruct_registry.js prop)
    if (mesh && def.range && def.range[2] && def.saved) collapseVerts(mesh.geometry, def.saved, on, store, 'r');
    // a light / heavy prop's ranges of the shared batches (def.merged, def.extra)
    const ms = [def.merged, ...(def.extra || [])];
    ms.forEach((m, k) => {
      if (!m || !m.geo || !m.indexed) return;
      const idx = k === 0 ? def.saved : def.savedExtra && def.savedExtra[k - 1];
      if (idx) collapseVerts(m.geo, idx, on, store, 'm' + k);
    });
  }
}
