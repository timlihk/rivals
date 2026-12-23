// Cold display resources. Never step the game, spawn an actor, run a gameplay
// effect or keep a temporary change across a yield.
import { seeded } from './mathx.js';
import { soldierSurfaces } from './soldier_surfaces.js';

// Three consumes Math.random for UUIDs. Keep these additional synchronous
// constructors off the game's stream. Never restart it on subsequent loads.
const visualRandom = seeded(0xb10b7a);
export function prepareDrawResources(game) {
  if (!game.scene?.isScene) return [];
  const random = Math.random;
  try {
    Math.random = visualRandom;
    game.updateSoldierSurfaces ||= soldierSurfaces(game);
    game.weather?.prepareRain?.();
    return [...(game.specials?.draw?.prepare?.(game.specials._view) || []), ...(game.streaks?.drawRoots?.() || [])];
  } finally {
    Math.random = random;
  }
}

// The auto benchmark (render_bench.js) can raise qualityLevel after the effects were built, and FX only
// follows it in its own update. Its point-light pool size is part of every lit program (numPointLights:
// 2 on high, 3 on ultra), so warming before that sync compiled each lit material for the wrong count and
// play recompiled them (measured: 9-18 programs, 130-280 ms frames on ultra). Sync before any warm draw.
// A map look can switch shader forms and tier-only meshes in its first frame (School: the room-light form and the
// high-tier prop copies, src/school_fx.js prepare); game._lookTier runs those switches now for the same reason.
export function syncQualityPools(game) {
  const q = game?.qualityLevel;
  if (!q) return false;
  let changed = false;
  if (game.fx?.setQuality && game.fx.quality !== q) { game.fx.setQuality(q); changed = true; }
  if (typeof game._lookTier === 'function' && game._lookTier()) changed = true;
  return changed;
}

// Force the actual layouts through normal, shadow, world and view passes. A
// successful link alone does not create a Metal pipeline. The pass owns its
// ordinary targets and restores the camera and culling state on return.
export function drawVariants(game, roots, soldiers, draw) {
  const saved = [];
  function set(o, key, value) {
    if (!o || o[key] === value) return;
    saved.push([o, key, o[key]]);
    o[key] = value;
  }
  function expose(o) {
    set(o, 'visible', true);
    o?.traverse?.(child => set(child, 'frustumCulled', false));
  }
  try {
    // Loading can span menu RAFs, which clear an empty streak batch while
    // compileAsync polls. Set its count inside the synchronous draw window.
    const streak = game.fx?.streaks?.mesh;
    if (streak?.count === 0) set(streak, 'count', 1);
    for (const bolt of game.gadgets?.arcs?.free || []) expose(bolt.parts[0]?.m);
    // Off-camera surfaces (e.g. the market sail and packed brick) can be
    // linked but never submitted. Keep the real geometry and one example
    // per material rather than drawing the whole unculled arena.
    const surfaces = new Set();
    game.world?.traverseVisible?.(o => {
      if (!o.isMesh || !o.frustumCulled || surfaces.has(o.material)) return;
      surfaces.add(o.material);
      set(o, 'frustumCulled', false);
    });
    // The sun's first live box can be at the opposite end of the map.
    // These static index buffers are otherwise hidden from the colour draw.
    for (const o of game.world?.userData?.passProxies || []) {
      if (o.castShadow) set(o, 'frustumCulled', false);
    }
    for (const root of roots) expose(root);
    for (const { body, guns } of soldiers) {
      expose(body);
      // The catalogue of world guns (match_prep.js makes the groups visible) is drawn wherever its soldier
      // stands: culled or switched to the far model, a gun's materials were first drawn in play, when the
      // first soldier carrying it came near (measured: one 80 ms frame, sniper stock and scope).
      for (const [group] of guns || []) {
        expose(group);
        group.traverse(o => { if (o.isMesh && !o.layers.isEnabled(0)) set(o.layers, 'mask', o.layers.mask | 1); });
      }
    }
    const wx = game.weather;
    expose(wx?.veil?.dome);
    expose(wx?.drips?.mesh);
    expose(wx?.lens?.quad);
    expose(wx?.precip?.drops);
    expose(wx?.precip?.splashes);
    for (const obj of [wx?.drips?.mesh, wx?.precip?.drops, wx?.precip?.splashes]) {
      if (obj?.geometry.instanceCount === 0) set(obj.geometry, 'instanceCount', 1);
    }
    const contact = game.scene?.getObjectByName?.('Boot contacts');
    expose(contact);
    if (contact) set(contact.geometry.drawRange, 'count', contact.geometry.index.count);
    set(game.vmScene, 'visible', true);
    set(game.arsenal?.root, 'visible', true);
    draw();
  } finally {
    for (let i = saved.length - 1; i >= 0; i--) {
      const [o, key, value] = saved[i];
      o[key] = value;
    }
  }
}

// r170 draws shadow casters before setting up this frame's lights. After
// compileAsync or a mirror the previous light counts may differ from those
// in steady play. Follow a world draw immediately with its own shadow pass,
// including the alpha-tested markings even outside the initial sun volume.
export function drawWorldShadow(game, model) {
  const r = game.renderer, shadow = r.shadowMap;
  if (!shadow?.enabled) return;
  const keep = shadow.needsUpdate, culled = [];
  try {
    model?.root?.traverseVisible(o => {
      if (o.castShadow && o.material?.alphaTest > 0 && o.frustumCulled) {
        culled.push(o);
        o.frustumCulled = false;
      }
    });
    shadow.needsUpdate = true;
    r.render(game.scene, game.camera);
  } finally {
    for (const o of culled) o.frustumCulled = true;
    shadow.needsUpdate = keep;
  }
}
