// Per-placement damage state for real batched vehicles (preserves shared mirror-twin vertices).
import * as THREE from 'three';
import { CORNERS, PANE_KEYS } from './vehicle_real_geometry.js';
import { REAL_VEHICLE as CFG } from './vehicle_real_config.js';
import { CAST_INSET } from './vehicle_batch.js';
import { DX_GLASS_FS } from './vehicle_dx.js';

const S = 8, W = 256;
const DECL = `uniform highp sampler2D realDamage;vec4 realState(int p){int a=int(getIndirectIndex(gl_DrawID))*${S}+p;return texelFetch(realDamage,ivec2(a%${W},a/${W}),0);}`;
const WHEELS = 'if(realPart>0.5){float d=realState(0)[int(realPart+0.5)-1];if(d>=0.0)transformed.y=max(0.0,realRestY-d);}';
const GLASS = 'vRealId=int(realPart+0.5);vRealHit=vRealId>0?realState(vRealId):vec4(0.0);';
const VARY = 'flat varying vec4 vRealHit;flat varying int vRealId;';
const BREAK = `if(vRealHit.w<0.0)discard;if(vRealHit.w>0.0)vCraze=max(vCraze,vRealHit.w>1.5?1.0:exp(-${CFG.crackFalloff.toFixed(1)}*distance(vRealHit.xyz,vDxLoc)));`;
const EXACT_DX = DX_GLASS_FS.replace('if (dxBit(dw))', 'if(vRealId>0){const int b[7]=int[7](0,0,1,2,5,3,6);dw=b[vRealId];if(vRealId>=5){if(vDx.y<-90.0)dw-=1;else if(vDxLoc.x<vDx.z)dw+=1;}}if (dxBit(dw))');

function hook(s, tex, glass, active) {
  // (in every variant, read or not: three keeps the uniforms of a material's last compile for all of its programs)
  s.uniforms.realDamage = { value: tex };
  if (!active && !glass) return;
  let d = 'attribute float realPart;', v = 'vRealId=int(realPart+0.5);', vy = 'flat varying int vRealId;', dx = EXACT_DX;
  if (active) {
    d += '\n' + DECL + (glass ? '' : '\nattribute float realRestY;');
    v = glass ? GLASS : WHEELS;
    if (glass) { vy = VARY; dx += BREAK; }
  }
  s.vertexShader = s.vertexShader.replace('#include <batching_pars_vertex>', '#include <batching_pars_vertex>\n' + d + (glass ? '\n' + vy : '')).replace('#include <begin_vertex>', '#include <begin_vertex>\n' + v);
  if (glass) s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + vy).replace(DX_GLASS_FS, dx);
}

function batchState(mesh, glass) {
  const g = mesh.geometry, n = g.attributes.position.count, rows = Math.ceil(mesh.maxInstanceCount * S / W);
  const data = new Float32Array(W * rows * 4);
  for (let i = 0; i < mesh.maxInstanceCount; i++) data.fill(-1, i * S * 4, i * S * 4 + 4);
  const tex = new THREE.DataTexture(data, W, rows, THREE.RGBAFormat, THREE.FloatType);
  const ids = new THREE.Uint8BufferAttribute(new Uint8Array(n), 1);
  g.setAttribute('realPart', ids);
  const rest = glass ? null : new THREE.Float32BufferAttribute(new Float32Array(n), 1);
  if (rest) g.setAttribute('realRestY', rest);
  const base = mesh.material, mat = base.clone(), c = base.onBeforeCompile.bind(base), k = base.customProgramCacheKey.bind(base);
  let active = false, depth;
  mat.onBeforeCompile = (s, r) => { c(s, r); hook(s, tex, glass, active); };
  mat.customProgramCacheKey = () => k() + (active ? '|real-damage' : glass ? '|real-pane-id' : '');
  mesh.material = mat;
  let warming = null;
  const set = (on) => {
    if (active === on) return;
    active = on; mat.needsUpdate = true;
    if (glass) return;
    if (on && !depth) {
      depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
      depth.onBeforeCompile = s => hook(s, tex, false, true);
      depth.customProgramCacheKey = () => 'real-tyre-depth';
    }
    if (on) mesh.customDepthMaterial = depth; else delete mesh.customDepthMaterial;
  };
  const state = { ids, rest, tex, glass,
    activate() { warming = null; set(true); },
    // The damaged variant is a program of its own (and the tyres' shadow another): the first cracked pane or flat
    // tyre of a match linked them in play (388 and 157 ms measured on Central). warm(true) shows the batch in
    // that variant for the frame the destruction materials are drawn in behind the loading veil, warm(false)
    // puts it back; the programs stay with the material, so the real first damage finds them made.
    warm(on) {
      if (on && !active) { warming = { visible: mesh.visible, culled: mesh.frustumCulled }; mesh.visible = true; mesh.frustumCulled = false; set(true); }
      else if (!on && warming) { mesh.visible = warming.visible; mesh.frustumCulled = warming.culled; warming = null; set(false); }
    } };
  states.add(state);
  g.addEventListener('dispose', () => { states.delete(state); tex.dispose(); mat.dispose(); depth?.dispose(); });
  return state;
}

// every damage state of the vehicles now built (src/destruct.js shows them in the warm frame)
const states = new Set();
export function warmRealDamage(on) { for (const st of states) st.warm(!!on); }

const paneId = (m, k) => { const id = typeof k === 'number' ? k : m.meta.ids.glass[k] ?? PANE_KEYS.indexOf(k); return m.panes.has(id) ? id : -1; };

export function damageHandle(model, vr) {
  const px = new Float32Array(S * 4), binds = [];
  px.fill(-1, 0, 4);
  let dg = false, dt = false;
  const write = (st, id) => { st.activate(); st.tex.image.data.set(px, id * S * 4); st.tex.needsUpdate = true; };
  const up = (g) => { if (g) dg = true; else dt = true; for (const b of binds) if (b.state.glass === g) write(b.state, b.id); };
  const handle = {
    hidePane(k) { const id = paneId(model, k); if (id < 0) return false; px[id * 4 + 3] = -1; up(true); return true; },
    crackPane(k, pt) {
      const id = paneId(model, k);
      if (id < 0 || px[id * 4 + 3] < 0) return false;
      const p = pt && 'x' in Object(pt) ? [pt.x, pt.y, pt.z] : pt;
      if (p && (p.length !== 3 || !Array.from(p).every(Number.isFinite))) return false;
      px.set(p ? [...p, 1] : [0, 0, 0, 2], id * 4); up(true); return true;
    },
    setTyreFlat(w, amt) {
      const k = typeof w === 'string' ? CORNERS.indexOf(w.replace(/^wheel_/, '')) : w;
      if (!Number.isInteger(k) || k < 0 || k > 3 || !Number.isFinite(amt) || k === vr.blocks) return false;
      px[k] = Math.max(0, Math.min(1, amt)) * model.spec.tyre.r * CFG.flatRadiusFraction; up(false); return true;
    },
  };
  for (const p of vr.broken || []) { const id = paneId(model, p); if (id >= 0) px[id * 4 + 3] = -1; }
  return { handle, bind(state, id) { binds.push({ state, id }); if (state.glass ? dg : dt) write(state, id); } };
}

const builders = new WeakMap();
export function bindAfterBuild(builder, matrix, model, damage, materials) {
  let pending = builders.get(builder);
  if (!pending) {
    builders.set(builder, pending = new Map());
    const build = builder.build;
    builder.build = function () {
      const group = build.call(this), states = new Map();
      for (const v of group.userData.vehicles) {
        const rec = pending.get(v.matrix);
        if (!rec) continue;
        Object.assign(v, rec.damage.handle); v.realSpec = rec.model.spec;
        for (const { mesh, id, slot } of v.ids) {
          let st = states.get(mesh);
          if (!st) {
            const glass = mesh.material === rec.materials.glass;
            if (!glass && mesh.material !== rec.materials.trim) continue;
            states.set(mesh, st = batchState(mesh, glass));
          }
          const lv = rec.model.levels[slot === 'near' ? 'near' : 'far'], tags = st.glass ? lv.window.ids : lv.trim.ids;
          const start = mesh.getGeometryRangeAt(mesh.getGeometryIdAt(id)).vertexStart;
          st.ids.array.set(tags, start);
          if (st.rest) {
            const { position, normal } = lv.trim.geo.attributes;
            for (let i = 0; i < tags.length; i++) if (tags[i]) st.rest.setX(start + i, position.getY(i) - (slot === 'shadow' ? CAST_INSET * normal.getY(i) : 0));
          }
          rec.damage.bind(st, id);
        }
      }
      return group;
    };
  }
  pending.set(matrix, { model, damage, materials });
}
