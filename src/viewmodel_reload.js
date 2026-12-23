// First-person magazine reload presentation synchronized with WeaponState.magStage.
// Pure logic (no THREE / DOM, zero per-frame allocations).
import { clamp } from './config.js';
import { HANDLING as H } from './config_handling.js';
import { FP_RELOAD } from './viewmodel_config.js';

const smooth = (t) => t * t * (3 - 2 * t);
const seg = (a, b, x) => smooth(clamp((x - a) / (b - a), 0, 1));

export function createReloadVis() {
  return {
    off: 0,
    handK: 0,
    visible: true,
    startStage: 'seated',
    pendingStartStage: null,
    wasReloading: false,
    weaponId: null,
  };
}

export function resetReloadVisMap(map) {
  if (!map) return;
  for (const k of Object.keys(map)) {
    const v = map[k];
    v.off = 0; v.handK = 0; v.visible = true;
    v.startStage = 'seated'; v.pendingStartStage = null;
    v.wasReloading = false; v.weaponId = null;
  }
}

export function markReloadStart(map, id, magStage) {
  if (!map || !id) return;
  const v = map[id] || (map[id] = createReloadVis());
  v.pendingStartStage = magStage || 'seated';
}

export function stepReloadVisual(vis, st, dt) {
  const safeDt = dt > 0 && Number.isFinite(dt) ? dt : 0;
  const step = safeDt > 0 ? safeDt / FP_RELOAD.handReturn : 1;

  if (vis.weaponId !== st.id) {
    vis.weaponId = st.id;
    vis.wasReloading = false;
    if (!st.reloading && st.magStage === 'out') {
      vis.off = 1;
      vis.visible = false;
      vis.handK = 0;
    } else {
      vis.off = 0;
      vis.visible = true;
      vis.handK = 0;
    }
  }

  if (st.reloading) {
    if (!vis.wasReloading) {
      if (vis.pendingStartStage) {
        vis.startStage = vis.pendingStartStage;
        vis.pendingStartStage = null;
      } else if (st.magStage === 'unchambered') {
        vis.startStage = 'unchambered';
      } else if (st.magStage === 'out' && (!vis.visible || vis.off > 0.5)) {
        vis.startStage = 'out';
      } else {
        vis.startStage = 'seated';
      }
      vis.wasReloading = true;
    }

    const f = clamp(st.reloadDur > 0 ? st.reloadT / st.reloadDur : 0, 0, 1);
    if (vis.startStage === 'unchambered') {
      vis.off = 0;
      vis.visible = true;
      vis.handK = Math.max(0, vis.handK - step);
    } else if (vis.startStage === 'out') {
      if (f < FP_RELOAD.resumeInsert) {
        vis.off = 1;
        vis.visible = false;
        const targetK = seg(H.magOut, FP_RELOAD.resumeInsert, f);
        vis.handK = Math.max(vis.handK, targetK);
      } else if (f < H.magIn) {
        vis.off = 1 - seg(FP_RELOAD.resumeInsert, H.magIn, f);
        vis.visible = true;
        vis.handK = 1;
      } else {
        vis.off = 0;
        vis.visible = true;
        vis.handK = 1 - seg(H.magIn, FP_RELOAD.handEnd, f);
      }
    } else {
      if (f < H.magOut) {
        vis.off = 0;
        vis.visible = true;
        vis.handK = seg(0, H.magOut, f);
      } else if (f < FP_RELOAD.withdrawEnd) {
        vis.off = seg(H.magOut, FP_RELOAD.withdrawEnd, f);
        vis.visible = vis.off < FP_RELOAD.hideOff;
        vis.handK = 1;
      } else if (f < FP_RELOAD.insertStart) {
        vis.off = 1;
        vis.visible = false;
        vis.handK = 1;
      } else if (f < H.magIn) {
        vis.off = 1 - seg(FP_RELOAD.insertStart, H.magIn, f);
        vis.visible = true;
        vis.handK = 1;
      } else {
        vis.off = 0;
        vis.visible = true;
        vis.handK = 1 - seg(H.magIn, FP_RELOAD.handEnd, f);
      }
    }
    return vis;
  }

  vis.wasReloading = false;
  vis.pendingStartStage = null;
  if (st.magStage === 'out') {
    if (vis.visible) {
      vis.off = Math.min(1, vis.off + step);
      vis.visible = vis.off < FP_RELOAD.hideOff;
    } else {
      vis.off = 1;
    }
    vis.handK = Math.max(0, vis.handK - step);
  } else {
    vis.off = 0;
    vis.visible = true;
    vis.handK = Math.max(0, vis.handK - step);
  }
  return vis;
}
