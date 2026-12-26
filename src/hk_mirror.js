// The street in the wet road: one planar reflection of the whole scene about the carriageway (y = 0), drawn
// small with the game's own materials, so façades, shop light, trams and soldiers all appear in it. The
// near plane of the mirrored camera is sheared onto the road (oblique clipping), which removes everything
// below it without a clip-plane shader variant. Road, paving and paint read it with a blur that follows
// their roughness. Budget: src/hk_tiers.js (mirrorWidth 0 switches it off and frees the target).
import * as THREE from 'three';
import { centralEffects } from './hk_tiers.js';
import { centralUniforms as U } from './hk_materials.js';
import { airU } from './pier_air.js';
import { soldierMirrors } from './soldier_mirror.js';
import { createRedrawPhase } from './redraw_phase.js';

const PLANE_Y = 0.03; // m: just above the road, so the undersides of kerbs and boxes standing on it are clipped
const bias = new THREE.Matrix4().set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1);
const GROUND_Y = [0, 0.35]; // road level and the raised paving/kerb band that samples the same reflection
const MARGIN_U = 0.03, MARGIN_V = 0.10; // shader bend + blur taps + raised-surface lookup offset
const MIN_FOOTPRINT = 4; // px² in the mirror target: below this the reflecting surface is not sampled visibly

export function centralMirror(game) {
  const camera = new THREE.PerspectiveCamera(), up = new THREE.Vector3(0, 1, 0), target = new THREE.Vector3();
  const plane = new THREE.Plane(), clip = new THREE.Vector4(), q = new THREE.Vector4(), at = new THREE.Vector3(0, PLANE_Y, 0);
  let rt = null, rtMips = false, redraws = 0; // redraws: road mirror renders so far
  // Footprint of the reflecting ground on the main screen, mapped into the mirror target, and the frustum of
  // the sampled mirror rays used to cull scenery that cannot appear inside it.
  const groundVp = new THREE.Matrix4(), groundFrustum = new THREE.Frustum(), cullVp = new THREE.Matrix4(), cullCrop = new THREE.Matrix4(), cullFrustum = new THREE.Frustum();
  const mirrorM = new THREE.Matrix4(), v4 = new THREE.Vector4(), box = new THREE.Box3(), boxes = new WeakMap();
  const poly = [], clipped = [];
  // its turn among the frames: never in a frame that also redraws the sun's shadow map (src/redraw_phase.js)
  const phase = createRedrawPhase();
  let footprint = { x: 0, y: 0, w: 0, h: 0, ok: false };
  const hidden = [];
  function clipPoly(y, bounds, planes) {
    poly.length = 0;
    poly.push([bounds.minX, bounds.minZ], [bounds.maxX, bounds.minZ], [bounds.maxX, bounds.maxZ], [bounds.minX, bounds.maxZ]);
    for (let p = 0; p < planes.length && poly.length; p++) {
      const pl = planes[p], nx = pl.normal.x, ny = pl.normal.y, nz = pl.normal.z, d = pl.constant;
      clipped.length = 0;
      for (let i = 0; i < poly.length; i++) {
        const a = poly[i], b = poly[(i + 1) % poly.length];
        const va = nx * a[0] + ny * y + nz * a[1] + d, vb = nx * b[0] + ny * y + nz * b[1] + d;
        if (va >= 0) clipped.push(a);
        if ((va >= 0) !== (vb >= 0)) { const t = va / (va - vb); clipped.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
      }
      poly.length = 0;
      for (const v of clipped) poly.push(v);
    }
    return poly;
  }
  function groundFootprint(main, m, bounds, width, height) {
    groundVp.multiplyMatrices(main.projectionMatrix, main.matrixWorldInverse);
    groundFrustum.setFromProjectionMatrix(groundVp);
    let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity, any = false;
    for (const y of GROUND_Y) {
      const verts = clipPoly(y, bounds, groundFrustum.planes);
      for (const [x, z] of verts) {
        v4.set(x, 0.06 - y, z, 1).applyMatrix4(m);
        if (v4.w <= 1e-4) continue;
        const u = v4.x / v4.w, v = v4.y / v4.w;
        if (u < minU) minU = u; if (u > maxU) maxU = u;
        if (v < minV) minV = v; if (v > maxV) maxV = v;
        any = true;
      }
    }
    if (!any) return false;
    minU = Math.max(0, minU - MARGIN_U); maxU = Math.min(1, maxU + MARGIN_U);
    minV = Math.max(0, minV - MARGIN_V); maxV = Math.min(1, maxV + MARGIN_V);
    let x0 = Math.floor(minU * width), x1 = Math.ceil(maxU * width), y0 = Math.floor(minV * height), y1 = Math.ceil(maxV * height);
    x0 = Math.max(0, Math.min(width - 1, x0)); x1 = Math.max(x0 + 1, Math.min(width, x1));
    y0 = Math.max(0, Math.min(height - 1, y0)); y1 = Math.max(y0 + 1, Math.min(height, y1));
    const w = x1 - x0, h = y1 - y0;
    if (w * h < MIN_FOOTPRINT) return false;
    footprint.x = x0; footprint.y = y0; footprint.w = w; footprint.h = h; footprint.ok = true;
    return true;
  }
  function staticChain(o) {
    for (let p = o; p && p !== game.scene; p = p.parent) {
      if (p === game.world) continue;
      if (p.matrixAutoUpdate !== false) return false;
    }
    return true;
  }
  function worldBox(o) {
    let b = boxes.get(o);
    if (!b) {
      const geo = o.geometry;
      if (!geo) return null;
      if (!geo.boundingBox) geo.computeBoundingBox();
      if (!geo.boundingBox) return null;
      b = geo.boundingBox.clone().applyMatrix4(o.matrixWorld);
      boxes.set(o, b);
    }
    return b;
  }
  function hide(o) { hidden.push(o); o.visible = false; }
  // Soldiers are in the picture above, but a figure a few pixels wide is lost in the blur a rough wet road
  // asks for. So they are drawn once more, sharp, from the shared posed pool (src/soldier_mirror.js) into a
  // small target of their own that the ground lays over the blurred street.
  const people = new THREE.Scene(), tone = { direct: { value: new THREE.Color() }, ambient: { value: new THREE.Color() }, sun: { value: game.lighting.sunDir }, surfaceY: { value: PLANE_Y } };
  let soldiers = null, actors = null;
  const none = new THREE.DataTexture(new Uint8Array(4), 1, 1); none.needsUpdate = true; // nobody near: a clear texel
  const api = {
    enabled: true,
    get reflectsActors() { return api.enabled && centralEffects(game.qualityLevel).mirrorWidth > 0; },
    get redraws() { return redraws; },
    update(nearby = [], force = false) {
      const g = game, c = g.camera, r = g.renderer, fx = centralEffects(g.qualityLevel);
      const on = api.enabled && fx.mirrorWidth > 0;
      if (!on) { api.release(); return; }
      const wantMips = !!fx.mirrorMips;
      if (rt && rtMips !== wantMips) { rt.dispose(); rt = null; }
      if (!force && !phase.due(rt ? fx.mirrorEvery : 1, !!g.post?.shadowDue)) return;
      const width = Math.min(fx.mirrorWidth, Math.max(192, Math.round(r.domElement.width * .45)));
      const height = Math.max(1, Math.round(width / c.aspect));
      camera.position.copy(c.position); camera.position.y = -c.position.y;
      c.getWorldDirection(target).reflect(up).add(camera.position);
      camera.up.set(0, 1, 0).applyQuaternion(c.quaternion).reflect(up);
      camera.lookAt(target); camera.updateMatrixWorld();
      camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
      camera.projectionMatrix.copy(c.projectionMatrix);
      camera.layers.mask = c.layers.mask;
      mirrorM.copy(bias).multiply(camera.projectionMatrix).multiply(camera.matrixWorldInverse);
      // oblique near plane on the road (Lengyel), as three's Reflector does
      plane.setFromNormalAndCoplanarPoint(up, at).applyMatrix4(camera.matrixWorldInverse);
      clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
      const e = camera.projectionMatrix.elements;
      q.set((Math.sign(clip.x) + e[8]) / e[0], (Math.sign(clip.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]);
      clip.multiplyScalar(2 / clip.dot(q));
      e[2] = clip.x; e[6] = clip.y; e[10] = clip.z + 1; e[14] = clip.w;
      const bounds = g.map && g.map.bounds || { minX: -400, maxX: 400, minZ: -400, maxZ: 400 };
      if (!groundFootprint(c, mirrorM, bounds, width, height)) { U.hkMirrorOn.value = 0; return; }
      if (!rt) {
        rtMips = wantMips;
        rt = new THREE.WebGLRenderTarget(width, height, { type: THREE.HalfFloatType, generateMipmaps: wantMips, minFilter: wantMips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter });
      }
      rt.setSize(width, height);
      redraws++;
      U.hkMirrorM.value.copy(mirrorM);
      const previous = r.getRenderTarget(), mist = airU.pierMist.value, auto = r.shadowMap.autoUpdate;
      U.hkMirrorOn.value = 0; U.hkMirror.value = null; airU.pierMist.value = 0; // no feedback, no shafts from below ground
      r.shadowMap.autoUpdate = false;
      // Cull against the sampled part of the mirror: only the pixels inside the ground footprint + margin are
      // ever read by the road shader, and the wet road never shows depth-dependent micro detail at this size.
      const fw = footprint.w, fh = footprint.h;
      cullCrop.set(width / fw, 0, 0, (width - 2 * footprint.x - fw) / fw, 0, height / fh, 0, (height - 2 * footprint.y - fh) / fh, 0, 0, 1, 0, 0, 0, 0, 1);
      cullVp.multiplyMatrices(cullCrop, camera.projectionMatrix).multiply(camera.matrixWorldInverse);
      cullFrustum.setFromProjectionMatrix(cullVp);
      hidden.length = 0;
      try {
        g.scene.traverse((o) => {
          if (!o.isMesh && !o.isSkinnedMesh && !o.isInstancedMesh && !o.isBatchedMesh) return;
          const mat = o.material, u = o.userData;
          if (u.noMirror || u.prepassOf || (mat && !Array.isArray(mat) && mat.userData && mat.userData.noMirror)) {
            if (o.visible) hide(o);
            return;
          }
          if (mat && !Array.isArray(mat) && mat.transparent) { if (o.visible) hide(o); return; }
          if (!o.visible || o.frustumCulled === false || o.isSkinnedMesh || o.isInstancedMesh || o.isBatchedMesh) return;
          if (o.matrixAutoUpdate !== false || !staticChain(o)) return;
          const b = worldBox(o);
          if (b && !cullFrustum.intersectsBox(b)) hide(o);
        });
        rt.scissorTest = false;
        r.setRenderTarget(rt); r.clear();
        rt.scissor.set(footprint.x, footprint.y, footprint.w, footprint.h); rt.scissorTest = true;
        r.render(g.scene, camera);
        U.hkActors.value = none;
        if (nearby.length) {
          soldiers ||= soldierMirrors(people, tone, c.position);
          soldiers.update(nearby);
          actors ||= new THREE.WebGLRenderTarget(width, height);
          actors.setSize(width, height);
          tone.direct.value.copy(g.lighting.sun.color).multiplyScalar(g.lighting.sun.intensity * .29);
          tone.ambient.value.copy(g.scene.fog.color).multiplyScalar(.51);
          const alpha = r.getClearAlpha(); r.setClearAlpha(0);
          actors.scissorTest = false;
          r.setRenderTarget(actors); r.clear();
          actors.scissor.set(footprint.x, footprint.y, footprint.w, footprint.h); actors.scissorTest = true;
          r.render(people, camera);
          r.setClearAlpha(alpha);
          U.hkActors.value = actors.texture;
        }
      } finally {
        for (let i = 0; i < hidden.length; i++) hidden[i].visible = true;
        hidden.length = 0;
      }
      r.setRenderTarget(previous);
      r.shadowMap.autoUpdate = auto;
      airU.pierMist.value = mist; U.hkMirror.value = rt.texture; U.hkMirrorOn.value = 1;
    },
    warm(nearby = []) {
      const fx = centralEffects(game.qualityLevel);
      if (!api.enabled || !(fx.mirrorWidth > 0) || !game.renderer) return;
      const keepRedraws = redraws;
      try { api.update(nearby, true); } finally { redraws = keepRedraws; } // forced: the cadence is not touched
    },
    release() { if (rt) rt.dispose(); if (actors) actors.dispose(); rt = actors = null; U.hkActors.value = null; U.hkMirror.value = null; U.hkMirrorOn.value = 0; },
    dispose() { api.release(); soldiers?.dispose(); none.dispose(); },
  };
  return api;
}
