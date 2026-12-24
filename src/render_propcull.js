// Distance cull of small static world props on the touch presets (tablet / low): a prop whose radius is
// RENDER.shadow.propMin..propMax m is hidden from the colour and shadow passes beyond `maxDist` m.
//
// Only static world props are candidates: meshes under the map's world group (geo.js WorldBuilder plus
// the streamed prop models), not skinned, instanced, points, lines or sprites. Soldiers, weapons, fx,
// pickups and ragdolls live outside the world group and are never touched.
//
// Hiding moves the mesh to a layer no camera renders (RENDER.shadow.propLayer) instead of clearing
// `visible`, so game code that shows or hides a prop (destructibles) is never overridden. The local
// bounding-sphere centre is copied at scan time; a prop whose geometry is replaced or disposed, or that
// (or an ancestor) leaves the world, is shown again and dropped from the list. No allocation per frame.
//
// The scene pass's clutter (materials flagged `sceneProp`, merged by square: src/scene_props.js) is culled the same
// way on every preset that draws it, at its own distance (RENDER.scene.cull), with a band in which a hidden square
// stays hidden so it does not flicker at the line.
import { RENDER } from './config_render.js';

const SH = RENDER.shadow, SC = RENDER.scene;

// a square of scene clutter (not a mesh that spans the map: one distance would be wrong for it)
function sceneMesh(o) {
  const m = o.material;
  if (!o.isMesh || !m || Array.isArray(m) || !m.userData.sceneProp || !(m.userData.cell > 0) || !o.geometry?.attributes?.position) return false;
  if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
  return o.geometry.boundingSphere.radius < SC.maxRadius;
}

function candidate(o) {
  if (!o.isMesh || o.isSkinnedMesh || o.isInstancedMesh || o.userData.shadowChunk || o.userData.noPropCull) return false;
  const g = o.geometry;
  if (!g || !g.attributes || !g.attributes.position) return false;
  if (!g.boundingSphere) g.computeBoundingSphere();
  const r = g.boundingSphere ? g.boundingSphere.radius : 0;
  return r > SH.propMin && r < SH.propMax;
}

export function createPropCull() {
  const list = []; // { o, geo, x, y, z, mask, hidden }
  const disposed = new WeakSet();
  const onDispose = (e) => disposed.add(e.target);
  let root = null, scanned = false, hiddenCount = 0;

  const show = (rec) => { if (rec.hidden) { rec.o.layers.mask = rec.mask; rec.hidden = false; hiddenCount--; } };
  const clear = () => { for (const rec of list) show(rec); list.length = 0; hiddenCount = 0; };
  const scan = (r) => {
    clear();
    root = r; scanned = true;
    if (!r) return;
    r.traverse((o) => {
      const sc = sceneMesh(o);
      if (!sc && !candidate(o)) return;
      const geo = o.geometry, c = geo.boundingSphere.center;
      geo.addEventListener('dispose', onDispose);
      list.push({ o, geo, x: c.x, y: c.y, z: c.z, mask: o.layers.mask, hidden: false, scene: sc });
    });
  };
  const inWorld = (o) => {
    let p = o.parent;
    while (p && p !== root) p = p.parent;
    return p === root;
  };
  const drop = (i) => {
    show(list[i]);
    list[i] = list[list.length - 1];
    list.pop();
  };

  return {
    invalidate() { scanned = false; },
    get count() { return list.length; },
    get hidden() { return hiddenCount; },
    // camera: the main camera; maxDist 0 shows every small prop; worldRoot: the map's world group (or null);
    // sceneDist: the same for the scene clutter (0 shows it all)
    update(camera, maxDist, worldRoot, sceneDist = 0) {
      if (!scanned || worldRoot !== root) scan(worldRoot || null);
      if (!(maxDist > 0) && !(sceneDist > 0)) { if (hiddenCount) for (const rec of list) show(rec); return; }
      const px = camera.position.x, pz = camera.position.z, lim = maxDist * maxDist, slim = sceneDist * sceneDist, back = SC.back * SC.back;
      for (let i = list.length - 1; i >= 0; i--) {
        const rec = list[i], o = rec.o;
        if (o.geometry !== rec.geo || disposed.has(rec.geo) || !inWorld(o)) { drop(i); continue; }
        const e = o.matrixWorld.elements;
        const x = e[0] * rec.x + e[4] * rec.y + e[8] * rec.z + e[12];
        const z = e[2] * rec.x + e[6] * rec.y + e[10] * rec.z + e[14];
        const d2 = (x - px) * (x - px) + (z - pz) * (z - pz);
        const far = rec.scene ? slim > 0 && d2 > (rec.hidden ? slim * back : slim) : lim > 0 && d2 > lim;
        if (far === rec.hidden) continue;
        if (far) { rec.mask = o.layers.mask; o.layers.set(SH.propLayer); rec.hidden = true; hiddenCount++; } else show(rec);
      }
    },
  };
}
