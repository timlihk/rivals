// Per-frame side of the Headland Park look (created by main.js loadMap for this map only): feeds the sun
// shafts (the Harbour Pier haze march, src/pier_air.js, with this map's step budget) and draws the lagoon's
// planar reflection (src/oceanpark_mirror.js).
import { airU } from './pier_air.js';
import { parkEffects } from './oceanpark_fx.js';
import { parkU } from './oceanpark_uniforms.js';
import { lagoonMirror } from './oceanpark_mirror.js';
import { applyParkTier } from './oceanpark_tier.js';

export function parkRuntime(game) {
  const mirror = lagoonMirror(game);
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
    },
    restore() { mirror.release(); },
    dispose() {
      mirror.dispose();
      airU.pierMist.value = 0;
      airU.pierShaft.value = 0;
      airU.pierDust.value = 0;
    },
  };
}
