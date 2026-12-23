// Per-part surfaces for an untextured source model (tools/weapon-asset-prep.mjs, prep.json "surfaces"): instead of a
// baked colour atlas, each source mesh gets a named surface class (park, anod, polymer, lens, ...), one plain glTF
// material per class whose factors serve the third-person model, and the first-person view replaces each class by
// the game's procedural gun material (src/config_service.js SERVICE_SURFACE, src/weapon_service_model.js).
// bakeAO writes per-vertex ambient occlusion (src/weapon_ao.js, the same bake the procedural guns get) into the
// custom attribute _AO, which the view model turns into the gun shader's gun data (gd.z).
import { voxelize, bakeSoup, sphereDirs, AO } from '../src/weapon_ao.js';

// surfaces: { class: { re: nodeNameRegex, color: [r, g, b] linear, rough, metal } }
export function assignSurfaces(doc, nodes, surfaces) {
  const classes = Object.entries(surfaces).map(([name, s]) => ({
    name, re: new RegExp(s.re),
    mat: doc.createMaterial(name).setBaseColorFactor([...s.color, 1]).setRoughnessFactor(s.rough).setMetallicFactor(s.metal),
  }));
  for (const n of nodes) {
    const hit = classes.find((c) => c.re.test(n.getName()));
    if (!hit) throw new Error(`surfaces: no class for node ${n.getName()}`);
    for (const p of n.getMesh().listPrimitives()) {
      p.setMaterial(hit.mat);
      for (const k of p.listSemantics()) if (/^TEXCOORD/.test(k)) p.setAttribute(k, null);
    }
  }
}

function vertexArray(acc) {
  const n = acc.getCount(), out = new Float32Array(n * 3), v = [0, 0, 0];
  for (let i = 0; i < n; i++) { acc.getElement(i, v); out[i * 3] = v[0]; out[i * 3 + 1] = v[1]; out[i * 3 + 2] = v[2]; }
  return out;
}
function soup(p) {
  const P = p.getAttribute('POSITION'), I = p.getIndices(), n = I ? I.getCount() : P.getCount();
  const out = new Float32Array(n * 3), v = [0, 0, 0];
  for (let i = 0; i < n; i++) { P.getElement(I ? I.getScalar(i) : i, v); out.set(v, i * 3); }
  return out;
}

// Gun space, every part at rest (the node transforms are baked by then). Transparent classes neither occlude
// nor get AO.
export function bakeAO(doc, clear = ['lens']) {
  const prims = [];
  for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) {
    if (!clear.includes(p.getMaterial()?.getName()) && p.getAttribute('NORMAL')) prims.push(p);
  }
  const V = voxelize(prims.map(soup), AO.cell), dirs = sphereDirs(AO.dirs);
  let sum = 0, n = 0;
  for (const p of prims) {
    const ao = bakeSoup(V, vertexArray(p.getAttribute('POSITION')), vertexArray(p.getAttribute('NORMAL')), dirs);
    const q = Uint8Array.from(ao, (a) => Math.round(a * 255)); // 8 bits: AO is a smooth 0..1 term
    p.setAttribute('_AO', doc.createAccessor().setType('SCALAR').setArray(q).setNormalized(true));
    for (const a of ao) { sum += a; n++; }
  }
  console.log(`ao: ${n} vertices, mean ${(sum / Math.max(1, n)).toFixed(3)}`);
}
