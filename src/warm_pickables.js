// First use of a weapon picked mid-match. The loadout is warmed behind the loading veil (src/match_prep.js); every
// other view model has its programs compiled there too, but a program's first real draw still waits for the
// driver (33 to 100 ms in the frame that first shows a sniper, a crossbow or a QBU-203).
// So each remaining weapon is drawn once off-screen where a long frame is not seen: behind the veil
// for at most PICKABLE_VEIL_MS (the few first uses that cannot be cut into slices), then a slice a frame
// through the start countdown for whatever is left or changes (a high-detail swap), and again while the respawn
// card is up, the picked weapon first. The countdown is as long as before, and what is not done by "go" is
// left for the first respawn card.
import * as THREE from 'three';
import { warmSlice, warmLoose, WARM } from './viewmodel_warm.js';
import { SERVICE_IDS, REAL_BUILTIN, realAsset, realBase, serviceViewDetail } from './config_service.js';
import { serviceSource } from './weapon_service_source.js';
import { serviceView, builtinModel } from './weapon_service_model.js';
import { shadowFlags } from './viewmodel_hd.js';
import { isCombatLive, isCountdownActive } from './countdown_prep.js';
import { FAST_DEPLOY } from './config_prep.js';

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
// a runner whose countdown has not begun this long after the match was prepared gives up (the match was left)
const NO_COUNTDOWN_MS = 30000;
// longest the loading veil is held for the first draws of the weapons outside the loadout
export const PICKABLE_VEIL_MS = 800;

// True once the countdown that follows a match preparation has ended: play is live, or the countdown was seen
// and is gone (back in the menu, a round cut short), or it never started.
export function countdownOver(game, clock = now) {
  const t0 = clock();
  let seen = false;
  return () => {
    if (isCountdownActive(game)) { seen = true; return false; }
    return seen || isCombatLive(game) || clock() - t0 > NO_COUNTDOWN_MS;
  };
}

// The countdown's runner, in the shape src/viewmodel_hd.js steps every frame (step, done, stats, flushAsync).
// slice(budgetMs) -> true while there is more to warm; live() -> combat has started.
// over() -> the countdown this runner belongs to has ended (or never came).
export function createPickableWarm(game, slice = (ms) => warmSlice(game.arsenal, ms), over = countdownOver(game)) {
  const live = over;
  let done = false;
  const stats = { startedAt: Math.round(now()), doneAt: 0, slices: 0, workMs: 0, maxSliceMs: 0, completedBeforeLive: false, pickables: true };
  const end = (complete) => { done = true; stats.doneAt = Math.round(now()); stats.completedBeforeLive = complete; return true; };
  return {
    // over as soon as play starts or the match is left, stepped or not: the menu's own warm-up timers
    // (src/viewmodel_warm.js, src/viewmodel_hd.js) stand still while a countdown runner is unfinished
    get done() { if (!done && live()) end(false); return done; },
    get stats() { return stats; },
    step() {
      if (this.done) return true; // never in live play: the respawn card takes the rest
      const t0 = now(), more = slice(FAST_DEPLOY.warmSliceMs), ms = now() - t0;
      stats.slices++;
      stats.workMs = +(stats.workMs + ms).toFixed(2);
      if (ms > stats.maxSliceMs) stats.maxSliceMs = +ms.toFixed(2);
      return more ? false : end(true);
    },
    // a countdown that is skipped or cut short: nothing is owed before the first frame
    async flushAsync() { if (!done) end(false); return true; },
  };
}

// Two runners as one: a's work first (the deferred loadout prep of ?fastdeploy), then b's.
export function chainPrep(a, b) {
  return {
    get done() { return a.done && b.done; },
    get stats() { return a.done ? { ...a.stats, pickables: b.stats } : a.stats; },
    step() { return a.done ? b.step() : (a.step(), false); },
    async flushAsync(capMs) { await a.flushAsync(capMs); return b.flushAsync(capMs); },
  };
}

let realBusy = false;
const DEAD_REAL_MS = 250;

// Per frame while the local player is dead (the respawn card): a slice of the same queue, the weapon the next
// life starts with first.
export function warmWhileDead(game) {
  const a = game && game.arsenal;
  if (!a || !game.renderer) return false;
  if (!realBusy) { // pack models the veil's cap left over: a short batch at a time, one batch running
    realBusy = true;
    warmRealViews(game, DEAD_REAL_MS).catch(() => 0).then(() => { realBusy = false; });
  }
  return warmSlice(a, WARM.sliceMs, typeof game._tdmNextWeapon === 'function' ? game._tdmNextWeapon() : null);
}

// Pack weapons (src/weapon_service_model.js): a real model replaces the procedural one the first time its weapon
// is in the hands, which in a match is the frame after a switch or a respawn. Its model is decoded, its materials
// are compiled and it is drawn then, and that first draw holds the frame (the 67 to 100 ms of a first sniper or
// QBU-203 in a pack build). Here every such model is decoded and drawn once, off-screen, before play: a view of
// it is built the way the install builds it (same materials: they are shared per model and per surface class;
// same geometry: the view's meshes are clones of the decoded scene's), shown to the warm-up and dropped.
const realWarmed = new WeakMap(); // decode source -> Set of 'asset/detail' done

export async function warmRealViews(game, capMs = PICKABLE_VEIL_MS) {
  const ars = game && game.arsenal, source = serviceSource();
  if (!source || !ars || !ars.models || !ars.root || !game.renderer || !game.MM) return 0;
  if (!realWarmed.has(source)) realWarmed.set(source, new Set());
  const seen = realWarmed.get(source), lod = serviceViewDetail(game), stopAt = now() + capMs;
  let n = 0;
  for (const id of [...Object.keys(REAL_BUILTIN), ...SERVICE_IDS]) {
    const assetId = realAsset(id), key = assetId + '/' + lod;
    if (seen.has(key) || now() >= stopAt) continue;
    if (ars.models[id] && ars.models[id].serviceId === assetId) { seen.add(key); continue; } // installed: a view model like the others
    let holder = null;
    try {
      const asset = await source(assetId, lod);
      const sibling = builtinModel(ars.models, realBase(id));
      if (!asset || !sibling || now() >= stopAt) continue; // too late for this call: tried again at the next one
      const view = serviceView(asset, sibling, game.MM);
      shadowFlags(view.group); // as the install sets them: receiving a shadow is part of a program's identity
      holder = new THREE.Group();
      holder.add(view.group);
      holder.visible = false;
      ars.root.add(holder);
      if (await warmLoose(ars, holder, Math.max(50, stopAt - now()))) { seen.add(key); n++; }
    } catch { seen.add(key); /* a model that cannot be built is drawn first when it is first held, as before */ }
    finally { if (holder) holder.removeFromParent(); }
  }
  return n;
}
