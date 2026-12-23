// The view scene has no world positions. Evaluate one L0 probe at the world camera and
// feed Three's existing ambientLightColor uniform, shared by every lit material in the pass.
import * as THREE from 'three';
import { sampleVolume } from './gi_math.js';
import { WX_UNIFORMS } from './weather_surface.js';
import { MUZZLE_LIGHT } from './muzzle_light.js';
import { VM_PROBE, VM_FILL } from './viewmodel_config.js';
import { INTERIOR_LIGHT } from './config_lighting.js';

export function smoothViewProbe(value, target, dt, reset = false) {
  value.lerp(target, reset ? 1 : -Math.expm1(-dt / VM_PROBE.seconds));
}

// The same active lamp positions, radii and smooth attenuation as the world's night shader.
// L0 averages the diffuse lobe over surface orientations. No lamp search or extra light loop on GPU.
function lampIrradiance(eye) {
  const U = WX_UNIFORMS;
  let sum = 0;
  for (let i = 0; i < U.wxLampN.value; i++) {
    const l = U.wxLamp.value[i], dx = l.x - eye.x, dy = l.y - eye.y, dz = l.z - eye.z;
    const a = Math.max(0, 1 - (dx * dx + dy * dy + dz * dz) / (l.w * l.w));
    sum += a * a * (3 - 2 * a);
  }
  return sum * VM_PROBE.lampMean * Math.PI;
}

// How much the view model is in shade: 1 at the shade sun factor (main.js vmSunK), 0 in full sun.
export function shadeOf(sunK) {
  return Math.min(1, Math.max(0, (1 - sunK) / (1 - VM_FILL.shadeSunK)));
}

// Smooth 0..1 openness factor for indoor viewmodel sky-dome attenuation.
function vmOpen(vis) {
  const lo = INTERIOR_LIGHT.vmIndoorVisLo, hi = INTERIOR_LIGHT.vmIndoorVisHi;
  const u = Math.min(1, Math.max(0, (vis - lo) / Math.max(1e-4, hi - lo)));
  return u * u * (3 - 2 * u);
}

// The least view-scene environment intensity in shade at this exposure (0 in sun).
// Inside closed rooms (low baked sky visibility `vis`), clamp the cool blue sky-dome PMREM floor down
// so metallic weapons do not pick up an outdoor blue cast indoors.
export function envFloor(sunK, exposure, vis = 1) {
  const base = shadeOf(sunK) * VM_FILL.env / Math.max(VM_FILL.minExposure, exposure);
  const open = vmOpen(vis);
  return base * (INTERIOR_LIGHT.vmIndoorEnvScale + (1 - INTERIOR_LIGHT.vmIndoorEnvScale) * open);
}

export class ViewmodelLight {
  constructor() {
    this.ambient = new THREE.AmbientLight(0x000000);
    this.value = new THREE.Vector4();
    this.target = new THREE.Vector4();
    this.fresh = true;
  }

  reset(game) {
    if (!this.ambient.parent) game.vmScene.add(this.ambient);
    this.ambient.color.setRGB(0, 0, 0);
    game.vmHemi.position.fromArray(VM_PROBE.fillDirection);
    this.fresh = true;
  }

  frame(game, gi, U, cfg, eyeVis, dt) {
    const eye = game.camera.position, hemi = game.vmHemi, t = this.target;
    const baked = gi.mode > 0, vis = baked ? eyeVis : 1;
    const blocked = (1 - vis) * hemi.intensity;
    const wall = U.giAmb.value, sky = hemi.color, sun = U.giSun.value;
    const lamp = WX_UNIFORMS.wxLampCol.value, lamps = lampIrradiance(eye);
    t.set(blocked * wall.r * sky.r + lamps * lamp.r,
      blocked * wall.g * sky.g + lamps * lamp.g,
      blocked * wall.b * sky.b + lamps * lamp.b, vis);
    if (baked) {
      // Volume B's RGB is linear one-bounce radiance (L0). Three applies 1/pi to ambient irradiance.
      const b = gi.data[1], k = Math.PI / cfg.bounceEnc;
      t.x += sampleVolume(gi.grid, b, eye.x, eye.y, eye.z, 0) * k * sun.r;
      t.y += sampleVolume(gi.grid, b, eye.x, eye.y, eye.z, 1) * k * sun.g;
      t.z += sampleVolume(gi.grid, b, eye.x, eye.y, eye.z, 2) * k * sun.b;
    }
    const v = this.value;
    smoothViewProbe(v, t, dt, this.fresh);
    this.fresh = false;
    this.ambient.color.setRGB(v.x, v.y, v.z);
    const muzzle = game.arsenal?.muzzleFlash?.light;
    if (muzzle && !muzzle.visible && muzzle.intensity > 0) {
      const k = muzzle.intensity * MUZZLE_LIGHT.ambientScale;
      this.ambient.color.setRGB(v.x + muzzle.color.r * k, v.y + muzzle.color.g * k, v.z + muzzle.color.b * k);
    }
    // A broad camera-space fill keeps bevels and glove folds readable. The PMREM keeps
    // a reflection of the surrounding room even when the probe sees no open sky.
    hemi.intensity *= v.w + (1 - v.w) * VM_PROBE.fill;
    game.vmScene.environmentIntensity *= v.w + (1 - v.w) * cfg.blockedVis;
    // minimum fill in shade: the view environment never drops below a floor set by the exposure (VM_FILL),
    // attenuated indoors so blue sky PMREM does not tint the weapon inside warm rooms; local room tint compensates.
    if (game.renderer && game.vmSunK !== undefined) {
      const vs = game.vmScene;
      const outdoorFloor = envFloor(game.vmSunK, game.renderer.toneMappingExposure, 1);
      const indoorFloor = envFloor(game.vmSunK, game.renderer.toneMappingExposure, v.w);
      vs.environmentIntensity = Math.max(vs.environmentIntensity, indoorFloor);
      const lostSky = Math.max(0, outdoorFloor - indoorFloor);
      if (lostSky > 1e-4) {
        const w = INTERIOR_LIGHT.vmIndoorWarmTint, k = lostSky * INTERIOR_LIGHT.vmIndoorWarmBoost;
        const r = Math.max(wall.r, w[0] * 0.25), g = Math.max(wall.g, w[1] * 0.25), b = Math.max(wall.b, w[2] * 0.25);
        const lum = Math.max(0.05, 0.2126 * r + 0.7152 * g + 0.0722 * b);
        const cur = this.ambient.color;
        cur.setRGB(cur.r + (r / lum) * k, cur.g + (g / lum) * k, cur.b + (b / lum) * k);
      }
    }
  }
}
