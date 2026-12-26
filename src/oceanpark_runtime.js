// Per-frame side of the Headland Park look (created by main.js loadMap for this map only): feeds the sun
// shafts (the Harbour Pier haze march, src/pier_air.js, with this map's step budget) and draws the lagoon's
// planar reflection (src/oceanpark_mirror.js).
import { airU } from './pier_air.js';
import { parkEffects } from './oceanpark_fx.js';
import { parkU } from './oceanpark_uniforms.js';
import { lagoonMirror } from './oceanpark_mirror.js';
import { applyParkTier } from './oceanpark_tier.js';
import { withAO } from './materials.js';
import { parkNoise } from './oceanpark_noise.js';
import { parkLawnAt } from './oceanpark_terrain.js';
import { turfMaskData, bindTurfMask, createTurfBlades } from './turf.js';
import { OP_TURF } from './oceanpark_config.js';
import { OP_PLAY } from '../assets/maps/hk_oceanpark/oceanpark_data.js';

// The lawns' turf: the mask of where turf is, how worn and how high (every tier: the lawn shader reads it), and
// the blade tufts round the camera (OP_TURF.blades tiers only, one draw).
function parkTurf(game) {
  bindTurfMask(turfMaskData({ bounds: OP_PLAY, turfAt: parkLawnAt, solids: game.physics.solids, paths: OP_TURF.paths }));
  const blades = createTurfBlades({ noise: parkNoise(), tint: OP_TURF.tint, hook: withAO });
  blades.mesh.visible = false;
  game.world.add(blades.mesh);
  return {
    update() {
      blades.mesh.visible = OP_TURF.blades.includes(game.qualityLevel);
      if (blades.mesh.visible) blades.update(game.camera, parkU.opTime.value);
    },
    dispose() { blades.mesh.removeFromParent(); blades.dispose(); bindTurfMask(null); },
  };
}

export function parkRuntime(game) {
  const mirror = lagoonMirror(game), turf = parkTurf(game);
  let tier = null;
  const tiered = () => { if (game.qualityLevel !== tier) { tier = game.qualityLevel; applyParkTier(game.world, tier); } };
  tiered();
  return {
    mirror,
    get reflectsActors() {
      return (parkEffects(game.qualityLevel).mirror || 0) > 0;
    },
    warm(nearby = []) {
      const fx = parkEffects(game.qualityLevel);
      mirror.warm(fx.mirror, nearby);
    },
    update(nearby = []) {
      tiered();
      const fx = parkEffects(game.qualityLevel), sun = game.lighting.sun, shadow = sun.shadow;
      airU.pierSteps.value = fx.shafts;
      airU.pierMist.value = shadow.map && fx.shafts ? game.weather.p.sun * parkU.opShaftK.value : 0;
      airU.pierDepth.value = shadow.map?.texture || null;
      airU.pierToShadow.value.copy(shadow.matrix);
      airU.pierSun.value.copy(game.lighting.sunDir);
      airU.pierShaft.value = fx.shafts > 0 ? 0.85 : 0;
      airU.pierDust.value = game.weather.shelter || 0;
      parkU.opSun.value.copy(game.lighting.sunDir);
      parkU.opSunCol.value.copy(sun.color).multiplyScalar(sun.intensity);
      parkU.opDetail.value = fx.detail;
      parkU.opFine.value = fx.fine;
      parkU.opCaustics.value = fx.caustics;
      parkU.opWind.value = fx.wind;
      mirror.update(fx.mirror, nearby, fx.mirrorEvery || 1);
      turf.update();
    },
    restore() { mirror.release(); },
    dispose() {
      mirror.dispose();
      turf.dispose();
      airU.pierMist.value = 0;
      airU.pierShaft.value = 0;
      airU.pierDust.value = 0;
    },
  };
}
