// The first-person weapon's rectangle on screen: what src/render_passes.js ViewmodelPass clears,
// draws and resolves. The union of one rectangle per box (src/viewmodel_rect_math.js cornersToNdc: the box cut at the
// near plane, projected and clipped to the screen):
//   rigid meshes   the geometry's bounding box (recomputed when its positions change: the sling)
//   skinned meshes per bone that moves any vertex, the bone-space box of every vertex it moves (measured once in the
//                  bind pose, grown by RENDER.vmRect.skinPad), placed by the bone. A skinned vertex is a weighted mean of
//                  its bones' rigid copies of it, each inside its bone's box; near a joint those copies lie close
//                  together, and the pad covers the rest (checked pixel for pixel against the whole-target pass on
//                  every weapon: tools/weaponpass-shots.mjs --ab, tools/weaponpass-diff.py --ab)
//   sprites        the view-aligned box of a sphere around the sprite quad (sprites face the camera)
// Anything else visible (a custom shader, points, lines: the weather's full-screen lens quad) makes it the whole target.
import * as THREE from 'three';
import { RENDER } from './config_render.js';
import { growPixelBox } from './viewmodel_rect_math.js';

const _v = new THREE.Vector3(), _m = new THREE.Matrix4(), _t = new THREE.Matrix4(), _b = new THREE.Matrix4();
const corners = new Float64Array(24), _box = new Float64Array(6);
// the frame's running pixel box [x0, y0, x1, y1] and what it is measured against: nothing here allocates per frame
const _acc = new Float64Array(4);
const _F = { e: null, near: 0, w: 0, h: 0, pad: 0, full: false };
const grow = (c) => growPixelBox(_acc, c, _F.e, _F.near, _F.w, _F.h, _F.pad);
const setBox = (x0, y0, z0, x1, y1, z1) => { _box[0] = x0; _box[1] = y0; _box[2] = z0; _box[3] = x1; _box[4] = y1; _box[5] = z1; return _box; };
const boxVersion = new WeakMap(); // geometry -> position version its bounding box was computed at
const boneBoxes = new WeakMap();  // skinned mesh -> Float32Array, per bone [x0, y0, z0, x1, y1, z1] in bone space
export const FULL = 'full';

const builtIn = (m) => m && (m.isMeshStandardMaterial || m.isMeshBasicMaterial || m.isMeshLambertMaterial || m.isMeshPhongMaterial ||
  m.isSpriteMaterial || m.isMeshMatcapMaterial || m.isMeshToonMaterial);

function boundingBoxOf(geo) {
  const pos = geo.attributes.position;
  if (!pos) return null;
  if (!geo.boundingBox || boxVersion.get(geo) !== pos.version) {
    geo.computeBoundingBox();
    boxVersion.set(geo, pos.version);
  }
  return geo.boundingBox;
}

// the 8 corners of the local box b (6 floats from offset k) under matrix m (local -> view), as cornersToNdc wants them
function viewCorners(m, b, k = 0) {
  for (let c = 0; c < 8; c++) {
    _v.set(b[k + (c & 1 ? 3 : 0)], b[k + 1 + (c & 2 ? 3 : 0)], b[k + 2 + (c & 4 ? 3 : 0)]).applyMatrix4(m);
    corners[c * 3] = _v.x; corners[c * 3 + 1] = _v.y; corners[c * 3 + 2] = _v.z;
  }
  return corners;
}

// per bone of a skinned mesh: the bone-space box of every bind-pose vertex it carries weight of (empty: +-Infinity)
function boneBoxesOf(o) {
  let out = boneBoxes.get(o);
  if (out) return out;
  const g = o.geometry, pos = g.attributes.position, si = g.attributes.skinIndex, sw = g.attributes.skinWeight;
  const inv = o.skeleton.boneInverses, pad = RENDER.vmRect.skinPad, p = new THREE.Vector3(), q = new THREE.Vector3();
  out = new Float32Array(inv.length * 6);
  for (let i = 0; i < inv.length; i++) out.set([Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity], i * 6);
  for (let v = 0; v < pos.count; v++) {
    p.fromBufferAttribute(pos, v).applyMatrix4(o.bindMatrix);
    for (let k = 0; k < 4; k++) {
      const i = si.getComponent(v, k);
      if (sw.getComponent(v, k) <= 0 || !inv[i]) continue;
      q.copy(p).applyMatrix4(inv[i]);
      const j = i * 6;
      out[j] = Math.min(out[j], q.x - pad); out[j + 1] = Math.min(out[j + 1], q.y - pad); out[j + 2] = Math.min(out[j + 2], q.z - pad);
      out[j + 3] = Math.max(out[j + 3], q.x + pad); out[j + 4] = Math.max(out[j + 4], q.y + pad); out[j + 5] = Math.max(out[j + 5], q.z + pad);
    }
  }
  boneBoxes.set(o, out);
  return out;
}

// each of these joins the object's rectangle into the frame's box; false: the object needs the whole target
function skinnedRect(o, view) {
  const g = o.geometry;
  if (!g.attributes.skinIndex || !g.attributes.skinWeight || g.morphAttributes.position) return false;
  const bb = boneBoxesOf(o), bones = o.skeleton.bones;
  _t.multiplyMatrices(view, o.matrixWorld).multiply(o.bindMatrixInverse); // view from the skinned (bind) space
  for (let i = 0; i < bones.length; i++) {
    if (!(bb[i * 6 + 3] >= bb[i * 6]) || !bones[i]) continue;
    grow(viewCorners(_b.multiplyMatrices(_t, bones[i].matrixWorld), bb, i * 6));
  }
  return true;
}

function objectRect(o, view) {
  if (o.isSkinnedMesh) return skinnedRect(o, view);
  if (o.isSprite) {
    // a unit quad scaled by the world matrix; 1.5 covers it for any sprite.center in [0, 1]
    const r = o.matrixWorld.getMaxScaleOnAxis() * 1.5;
    _v.setFromMatrixPosition(o.matrixWorld).applyMatrix4(view);
    grow(viewCorners(_b.identity(), setBox(_v.x - r, _v.y - r, _v.z - r, _v.x + r, _v.y + r, _v.z + r)));
    return true;
  }
  const bb = boundingBoxOf(o.geometry);
  if (!bb || bb.isEmpty()) return false;
  grow(viewCorners(_b.multiplyMatrices(view, o.matrixWorld), setBox(bb.min.x, bb.min.y, bb.min.z, bb.max.x, bb.max.y, bb.max.z)));
  return true;
}

function visit(o) {
  if (_F.full || !(o.isMesh || o.isSprite || o.isPoints || o.isLine)) return;
  if (o.isPoints || o.isLine || !builtIn(o.material) || !objectRect(o, _m)) _F.full = true;
}

// [x, y, w, h] in pixels of a w x h target, FULL for the whole target, or null when nothing is drawn.
// Call before the scene is rendered: it brings the scene's world matrices up to date itself.
export function weaponRect(scene, camera, w, h) {
  const C = RENDER.vmRect;
  if (scene.matrixWorldAutoUpdate) scene.updateMatrixWorld();
  if (camera.parent === null && camera.matrixWorldAutoUpdate) camera.updateMatrixWorld();
  _m.copy(camera.matrixWorld).invert();
  _F.e = camera.projectionMatrix.elements; _F.near = camera.near; _F.w = w; _F.h = h; _F.pad = C.pad; _F.full = false;
  _acc[0] = _acc[1] = Infinity; _acc[2] = _acc[3] = -Infinity;
  scene.traverseVisible(visit);
  if (_F.full) return FULL;
  if (!(_acc[2] > _acc[0])) return null;
  const rw = _acc[2] - _acc[0], rh = _acc[3] - _acc[1];
  if (rw * rh > C.maxShare * w * h) return FULL;
  return [_acc[0], _acc[1], rw, rh];
}
