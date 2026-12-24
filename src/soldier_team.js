// Team identity for the soldier, worn the way real units mark themselves: a cloth band on both upper arms, a
// band round the helmet and a recognition panel between the shoulder blades, all in the team colour, over the
// camouflage. The helmet band and shoulder patches use the same bind-space paint weight as the sleeves. Beyond
// 18 m the shader uses the colour on every vertex to identify the whole figure.
// Plus a name-tag anchor above the head. The markers are extra skinned strips in the
// soldier's own merged mesh (soldier_atlas.js), so a team soldier is still ONE draw call with the shared
// material; each team has one cached geometry variant. TEAMS.palette picks blue/red or the
// colour-blind-safe blue/orange.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { TEAMS } from './soldier_config.js';
import { atlasUV, kitAttribute } from './soldier_atlas.js';
import { lookGeometry } from './soldier_look.js';

const SEG = 24;
const teamGeos = new Map(); // source geometry uuid + team -> geometry with bands and tint

// The asset's bind space: z up, the soldier's back towards +y.
const BIND_UP = new THREE.Vector3(0, 0, 1), BIND_BACK = new THREE.Vector3(0, 1, 0);

function jointPos(skel, i) {
  return new THREE.Vector3().setFromMatrixPosition(skel.boneInverses[i].clone().invert());
}

// Max radial extent per angle of the points in a slab across axis (bind space), as SEG radii.
function crossSection(points, centre, axis, half) {
  const u = new THREE.Vector3(1, 0, 0);
  if (Math.abs(u.dot(axis)) > 0.9) u.set(0, 0, 1);
  u.addScaledVector(axis, -u.dot(axis)).normalize();
  const v = new THREE.Vector3().crossVectors(axis, u);
  const r = new Float32Array(SEG), d = new THREE.Vector3();
  for (const p of points) {
    d.subVectors(p, centre);
    if (Math.abs(d.dot(axis)) > half) continue;
    const a = Math.atan2(d.dot(v), d.dot(u));
    const k = ((Math.round((a / (Math.PI * 2)) * SEG) % SEG) + SEG) % SEG;
    r[k] = Math.max(r[k], Math.hypot(d.dot(u), d.dot(v)));
  }
  let mean = 0, n = 0;
  for (const x of r) if (x > 0) { mean += x; n++; }
  mean = n ? mean / n : 0.06;
  for (let k = 0; k < SEG; k++) if (r[k] <= 0) r[k] = mean;
  return { u, v, r };
}

// A band (ring strip) of the given width around a cross-section, pushed out by pad; skinned to bone.
// from / to (segment indices, optional): only that arc of the ring (a panel).
function band(cs, centre, axis, width, pad, bone, out, from = 0, to = SEG) {
  const base = out.pos.length / 3, uv = atlasUV('white', 0.5, 0.5, new THREE.Vector2());
  for (let k = from; k <= to; k++) {
    const a = (k / SEG) * Math.PI * 2, rr = cs.r[((k % SEG) + SEG) % SEG] + pad;
    const x = Math.cos(a) * rr, y = Math.sin(a) * rr;
    for (const s of [-0.5, 0.5]) {
      const p = new THREE.Vector3().copy(centre).addScaledVector(cs.u, x).addScaledVector(cs.v, y).addScaledVector(axis, s * width);
      out.pos.push(p.x, p.y, p.z);
      const n = new THREE.Vector3().addScaledVector(cs.u, Math.cos(a)).addScaledVector(cs.v, Math.sin(a));
      out.nor.push(n.x, n.y, n.z);
      out.si.push(bone, 0, 0, 0); out.sw.push(1, 0, 0, 0); out.uv.push(uv.x, uv.y);
    }
  }
  for (let k = 0; k < to - from; k++) {
    const i = base + k * 2;
    out.idx.push(i, i + 2, i + 1, i + 1, i + 2, i + 3);
  }
}

// The cross-section's radii smoothed a little, so a band does not follow every fold of the cloth. cap (optional):
// no radius above cap x the median one, so a stray pocket or the armpit does not make the band stand off.
function smooth(cs, cap = 0) {
  const r = cs.r, o = new Float32Array(SEG), lim = cap ? Float32Array.from(r).sort()[SEG >> 1] * cap : Infinity;
  for (let k = 0; k < SEG; k++) o[k] = Math.min(lim, Math.max(r[k], (r[(k + SEG - 1) % SEG] + r[k] * 2 + r[(k + 1) % SEG]) / 4));
  cs.r = o;
  return cs;
}

// Vertex indices used by one source material's triangles of the merged geometry.
function vertsOf(g, name) {
  const r = g.userData.ranges[name], set = new Set();
  if (!r) return set;
  for (let i = r[0]; i < r[0] + r[1]; i++) set.add(g.index.getX(i));
  return set;
}

// Bind-space positions of the vertices (from the set) whose summed weight on bone index b exceeds w
// (b < 0 with w < 0: all of them).
function pointsOn(mesh, verts, b, w) {
  const g = mesh.geometry, pos = g.attributes.position, si = g.attributes.skinIndex, sw = g.attributes.skinWeight, out = [];
  for (const i of verts) {
    let s = 0;
    for (let n = 0; n < 4 && b >= 0; n++) if (si.getComponent(i, n) === b) s += sw.getComponent(i, n);
    if (s > w) out.push(new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(mesh.bindMatrix));
  }
  return out;
}

// Recognition panel across the upper back: an arc of a band round the chest, centred on the spine.
function backPanel(body, out) {
  const g0 = body.geometry, sk = body.skeleton, P = TEAMS.panel, bi = sk.bones.findIndex((b) => b.name === P.bone);
  if (bi < 0) return;
  const verts = new Set([...vertsOf(g0, 'sm002_body'), ...vertsOf(g0, 'sm002_equipment')]);
  const pts = pointsOn(body, verts, -1, -1); // every vertex: the panel lies on whatever is outermost on the back
  if (pts.length < 8) return;
  const up = BIND_UP, c = jointPos(sk, bi).addScaledVector(BIND_UP, P.up);
  const cs = smooth(crossSection(pts, c, up, P.height * 0.6));
  const back = BIND_BACK, a = Math.atan2(back.dot(cs.v), back.dot(cs.u));
  const mid = Math.round((a / (Math.PI * 2)) * SEG), half = Math.max(1, Math.round((P.arc / (Math.PI * 2)) * SEG * 0.5));
  band(cs, c, up, P.height, P.pad, bi, out, mid - half, mid + half);
}

// The bands move with the cloth under them: every band vertex takes the skin weights of the nearest vertex of
// the soldier (bind space; identity bind matrix or not, both are in the same space once transformed).
function clothSkin(body, out) {
  const g = body.geometry, pos = g.attributes.position, si = g.attributes.skinIndex, sw = g.attributes.skinWeight;
  const n = pos.count, P = new Float32Array(n * 3), v = new THREE.Vector3();
  for (let i = 0; i < n; i++) v.fromBufferAttribute(pos, i).applyMatrix4(body.bindMatrix).toArray(P, i * 3);
  for (let k = 0; k < out.pos.length / 3; k++) {
    const x = out.pos[k * 3], y = out.pos[k * 3 + 1], z = out.pos[k * 3 + 2];
    let best = -1, bd = Infinity;
    for (let i = 0; i < n; i++) {
      const dx = P[i * 3] - x, dy = P[i * 3 + 1] - y, dz = P[i * 3 + 2] - z, d = dx * dx + dy * dy + dz * dz;
      if (d < bd) { bd = d; best = i; }
    }
    for (let c = 0; c < 4; c++) { out.si[k * 4 + c] = si.getComponent(best, c); out.sw[k * 4 + c] = sw.getComponent(best, c); }
  }
}

function bandGeometry(body) {
  const g0 = body.geometry;
  const out = { pos: [], nor: [], si: [], sw: [], uv: [], idx: [] };
  backPanel(body, out);
  clothSkin(body, out);
  // bind space -> geometry space. Not body.bindMatrixInverse: three.js keeps that equal to the inverse WORLD
  // matrix of an attached skinned mesh, so it is only the bind inverse before the soldier is first placed.
  const inv = new THREE.Matrix4().copy(body.bindMatrix).invert(), n3 = new THREE.Matrix3().getNormalMatrix(inv);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(out.pos, 3).applyMatrix4(inv));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(out.nor, 3).applyNormalMatrix(n3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(out.uv, 2));
  const si0 = g0.attributes.skinIndex, sw0 = g0.attributes.skinWeight;
  g.setAttribute('skinIndex', new THREE.BufferAttribute(new si0.array.constructor(out.si), 4, si0.normalized));
  const W = sw0.array.constructor, wk = sw0.normalized ? (W === Uint8Array ? 255 : 65535) : 1;
  g.setAttribute('skinWeight', new THREE.BufferAttribute(new W(out.sw.map((x) => x * wk)), 4, sw0.normalized));
  g.setAttribute('kit', kitAttribute('band', g.attributes.position));
  g.setAttribute('part', new THREE.Uint8BufferAttribute(new Uint8Array((out.pos.length / 3) * 4), 4, true));
  g.setAttribute('team', new THREE.Float32BufferAttribute(new Float32Array((out.pos.length / 3) * 4), 4));
  g.setAttribute('look', new THREE.Uint8BufferAttribute(new Uint8Array((out.pos.length / 3) * 4), 4, true));
  g.setIndex(out.idx);
  return g;
}

// Linear team colour for a team name in the configured palette.
export function teamColor(team, out = new THREE.Color()) {
  const c = TEAMS.palettes[TEAMS.palette][team];
  return out.setRGB(c[0], c[1], c[2], THREE.SRGBColorSpace);
}

// Arm bands are dyed into the sleeve itself (they then move with every fold): per vertex of the uniform near
// the upper arm, a paint weight that crosses 0.5 exactly at the band's edge and varies linearly around it, so
// the shader can cut a crisp edge inside the triangles.
function paintArms(body, tm) {
  const g = body.geometry, sk = body.skeleton, pos = g.attributes.position, p = new THREE.Vector3(), d = new THREE.Vector3();
  const verts = vertsOf(g, 'sm002_body'), half = TEAMS.armWidth / 2, si = g.attributes.skinIndex, sw = g.attributes.skinWeight;
  const torso = new Set(TEAMS.torso.map((n) => sk.bones.findIndex((b) => b.name === n)));
  for (const [upper, fore] of TEAMS.arms) {
    const ua = sk.bones.findIndex((x) => x.name === upper), a = jointPos(sk, ua), b = jointPos(sk, sk.bones.findIndex((x) => x.name === fore));
    const axis = new THREE.Vector3().subVectors(b, a), len = axis.length(), at = len * TEAMS.armAt;
    axis.multiplyScalar(1 / len);
    for (const i of verts) {
      let own = 0;
      for (let n = 0; n < 4; n++) if (torso.has(si.getComponent(i, n))) own += sw.getComponent(i, n);
      if (own > TEAMS.torsoMax) continue;
      d.subVectors(p.fromBufferAttribute(pos, i).applyMatrix4(body.bindMatrix), a);
      const t = d.dot(axis);
      if (d.addScaledVector(axis, -t).length() > TEAMS.armReach) continue;
      // A second wrap below the elbow stays visible when the rifle covers the upper sleeves.
      const edge = Math.max(half-Math.abs(t-at), TEAMS.forearmWidth/2-Math.abs(t-len*TEAMS.forearmAt));
      const w = .5 + edge/TEAMS.armSoft;
      if (w > 0) tm.setW(i, Math.min(1, w));
    }
  }
}

// Helmet band and shoulder patches: signed distance to the edge in the same interpolated channel as the sleeves.
function paintKit(g, tm) {
  const pos = g.attributes.position, helmet = TEAMS.helmetBand, tab = TEAMS.shoulderTab;
  for (const i of vertsOf(g, 'sm002_helmet')) {
    const edge = helmet.halfWidth - Math.abs(pos.getZ(i)-helmet.height);
    tm.setW(i, THREE.MathUtils.clamp(.5+edge/TEAMS.paintEdge,0,1));
  }
  for (const i of [...vertsOf(g, 'sm002_body'), ...vertsOf(g, 'sm002_equipment')]) {
    const dx = Math.abs(Math.abs(pos.getX(i))-tab.offset), dz = Math.abs(pos.getZ(i)-tab.height);
    const edge = Math.min(tab.halfWidth-dx,tab.halfHeight-dz);
    tm.setW(i, Math.max(tm.getW(i), THREE.MathUtils.clamp(.5+edge/TEAMS.paintEdge,0,1)));
  }
}

// The merged geometry plus the team's markers (cached per team and palette). The uniform itself is untouched;
// every vertex carries the team colour with paint weight 0 (the recognition cloth uses it), the markers weight 1.
function teamGeometry(body, team) {
  const key = body.geometry.uuid + team + TEAMS.palette;
  if (teamGeos.has(key)) return teamGeos.get(key);
  const g0 = body.geometry, base = g0.clone(), c = teamColor(team);
  const tm = base.attributes.team;
  for (let i = 0; i < tm.count; i++) tm.setXYZW(i, c.r, c.g, c.b, 0);
  paintArms({ geometry: base, skeleton: body.skeleton, bindMatrix: body.bindMatrix }, tm);
  paintKit(base, tm);
  const bands = bandGeometry(body), bt = bands.attributes.team;
  for (let i = 0; i < bt.count; i++) bt.setXYZW(i, c.r, c.g, c.b, TEAMS.paint);
  const g = mergeGeometries([base, bands], false);
  if (!g) throw new Error('Soldier model: could not add the team markers');
  g.userData.ranges = g0.userData.ranges;
  teamGeos.set(key, g);
  return g;
}

// Team control for a freshly cloned soldier scene: { anchor, set(team) }. team: 0 | 'blue', 1 | 'red', or
// -1 / null / anything else for no team (the plain opponent). anchor: Object3D above the head (name tag /
// marker), present with or without a team. Returns null if the scene has no merged body mesh.
export const TEAM_IDS = ['blue', 'red'];
export function teamControl(scene) {
  let body = null;
  scene.traverse((o) => { if (o.isSkinnedMesh && o.geometry.userData.ranges) body = o; });
  if (!body) return null;
  const plain = body.geometry;
  const sk = body.skeleton, hi = sk.bones.findIndex((b) => b.name === TEAMS.headBone);
  const anchor = new THREE.Object3D();
  anchor.name = 'tag-anchor';
  // a point tagHeight above the head joint in the bind pose, expressed in the head bone's own frame
  anchor.position.copy(jointPos(sk, hi)).add(new THREE.Vector3(0, TEAMS.tagHeight, 0)).applyMatrix4(sk.boneInverses[hi]);
  sk.bones[hi].add(anchor);
  let worn = plain, kind = 0, face = 0;
  const dress = () => { body.geometry = lookGeometry(worn, kind, face); };
  return {
    anchor,
    set(team) {
      const name = typeof team === 'number' ? TEAM_IDS[team] : team, on = !!TEAMS[name];
      worn = on ? teamGeometry({ geometry: plain, skeleton: sk, bindMatrix: body.bindMatrix }, name) : plain;
      dress();
      return on ? name : null;
    },
    // kind: index in KIT.kinds, face: 0 .. FACE_COUNT - 1 (src/soldier_look.js)
    look(k, f) { if (k !== kind || f !== face) { kind = k; face = f; dress(); } },
  };
}
