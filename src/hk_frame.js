// Per-frame side of Central's look (made by main.js when the map loads, like Pier's mirrors): the sun-shaft
// uniforms that Pier's scattering reads, the road reflection, and the close-detail switch of the tier.
import { centralEffects, centralTune } from './hk_tiers.js';
import { centralMirror } from './hk_mirror.js';
import { centralUniforms, shaftU } from './hk_materials.js';
import { airU } from './pier_air.js';
import { claddingUniforms } from './hk_cladding.js';
import { CENTRAL_SKY } from './hk_sky.js';
import { centralLife } from './hk_life.js';
import { signalStep } from './hk_signals.js';
import { wetSurfaceU } from './wet_surfaces.js';
import { centralTraffic } from './hk_traffic.js';

const MIST = 1.0; // strength of the shafts relative to Pier's rain haze

export function centralStage(game) {
  const mirror = centralMirror(game);
  const life = centralLife(game.scene, centralUniforms.hkTime);
  let extras = null, near = null, far = null, lamps = null, high = null; // meshes a tier may hide, found once
  let traffic = null; // moving vehicles on Chater Road, made once the world's car materials are known
  return {
    mirror, tune: centralTune,
    update(nearby) {
      const fx = centralEffects(game.qualityLevel), shadow = game.lighting.sun.shadow;
      airU.pierSteps.value = fx.mistSteps;
      airU.pierMist.value = shadow.map && fx.mistSteps ? game.weather.p.sun * MIST : 0;
      airU.pierDepth.value = shadow.map?.texture || null;
      airU.pierToShadow.value.copy(shadow.matrix);
      airU.pierSun.value.copy(game.lighting.sunDir);
      airU.pierShaft.value = 0.85;
      airU.pierDust.value = game.weather.shelter || 0;
      shaftU.hkShaft.value = globalThis.__hkShaft ?? 2;
      centralUniforms.hkDetail.value = fx.detail;
      centralUniforms.hkGrain.value = fx.grain;
      centralUniforms.hkMirrorFx.value.set(fx.wetTaps || 1, fx.mirrorMips ? 1 : 0, fx.ripples ? 1 : 0);
      wetSurfaceU.wetSurface.value.set((game.weather.p.wet || 0) * (CENTRAL_SKY.damp || 0.55), fx.ripples || 0);
      claddingUniforms.hkRooms.value = fx.interiors;
      claddingUniforms.hkFarDetail.value = fx.farDetail;
      if (fx.shadowReach !== CENTRAL_SKY.shadow.reach && game.lighting.look === 'hkcentral' && game.lighting.refitShadow) {
        CENTRAL_SKY.shadow.reach = fx.shadowReach; game.lighting.refitShadow();
      }
      if (fx.shadowSize && game.lighting.look === 'hkcentral') game.lighting.setShadowSize(fx.shadowSize); // finer edge for the raking sun
      if (extras === null) { // tier-cut meshes, and the per-cell near dressing with the centre and radius it is cut by
        extras = []; near = []; far = []; lamps = []; high = [];
        let coat = null, pane = null;
        game.scene.traverse((o) => {
          if (o.isMesh && o.material && !coat && o.material.name === 'Central carCoat') coat = o.material;
          if (o.isMesh && o.material && !pane && o.material.name === 'Central carPane') pane = o.material;
          if (o.userData.cellBatch) return; // the normals-only batches select their original visible cells
          const u = o.isMesh && o.material && o.material.userData;
          if (u && (u.hkNear || u.hkFar)) { o.geometry.computeBoundingSphere(); (u.hkFar ? far : near).push(o); } else if (u && u.hkExtra) extras.push(o);
          if (u && u.hkLamp) lamps.push(o.material);
          if (u && u.hkHigh) high.push(o); // close structural detail: high tier only (src/hk_tiers.js)
        });
        if (coat && pane && !traffic) traffic = centralTraffic(game.scene, coat, pane);
      }
      for (const o of extras) o.visible = !!fx.extras;
      for (const o of high) o.visible = !!fx.highDetail;
      for (const m of lamps) m.emissiveIntensity = signalStep(m.userData.hkLamp, globalThis.__hkSignalT ?? centralUniforms.hkTime.value) ? (m.map ? 1.5 : 3.2) : 0.04; // the signal cycle
      const eye = game.camera.position;
      for (const o of near) { const s = o.geometry.boundingSphere; o.visible = (fx.extras || !o.material.userData.hkExtra) && eye.distanceTo(s.center) - s.radius < fx.nearCut * (o.material.userData.hkCut || 1); }
      for (const o of far) { const s = o.geometry.boundingSphere; o.visible = !(eye.distanceTo(s.center) - s.radius < fx.nearCut * (o.material.userData.hkCut || 1)); } // a car's low version, where its near one is cut
      life.update(game.scene.fog);
      life.group.visible = !!fx.life;
      if (traffic) { traffic.group.visible = !!fx.life; if (fx.life) traffic.update(centralUniforms.hkTime.value); }
      mirror.update(nearby);
    },
    restore() { mirror.release(); },
    dispose() { life.dispose(); traffic?.dispose(); mirror.dispose(); airU.pierMist.value = 0; airU.pierShaft.value = 0; airU.pierDust.value = 0; shaftU.hkShaft.value = 0; wetSurfaceU.wetSurface.value.set(0, 0); },
  };
}
