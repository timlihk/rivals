import test from 'node:test';
import assert from 'node:assert/strict';
import {
  boxCenter,
  isLampDef,
  matchLampSlot,
  flickerGain,
  townLampSlots,
  schoolGridIndex,
  LampDark,
} from '../src/lamp_dark.js';
import { PIER_LAMPS, lampU, setPierLamp, resetPierLamps } from '../src/pier_light.js';
import { TOWN_LAMP_U, setTownLamp, resetTownLamps } from '../src/town_history.js';
import { SC_LAMP_U, SC_LIGHT_GLSL, setSchoolIndoorLamp, setSchoolOutLamp, setSchoolCanopyLamp, resetSchoolLamps } from '../src/school_light.js';
import { PEAK_LAMP_U, PEAK_LAMP_SLOTS, PEAK_INDOOR_GLSL, setPeakLamp, resetPeakLamps } from '../src/peak_indoor.js';
import { NightLights } from '../src/weather_lights.js';
import { WX_UNIFORMS } from '../src/weather_surface.js';
import { HK_DEAD_U, addHkDeadLamp, resetHkDeadLamps } from '../src/hk_surface.js';
import { NW_DEAD_POOL_U, addNamwaiDeadPool, resetNamwaiDeadPools } from '../src/namwai_materials.js';

test('isLampDef matches lampFit and lamp glassware, ignores bottles', () => {
  assert.equal(isLampDef({ kind: 'lampFit', box: { minX: 0, minY: 0, minZ: 0, maxX: 1, maxY: 1, maxZ: 1 } }), true);
  assert.equal(isLampDef({ kind: 'glassware', mat: { name: 'lamp glass', emissiveIntensity: 3.2 } }), true);
  assert.equal(isLampDef({ kind: 'glassware', mat: { name: 'bottle glass', emissiveIntensity: 0 } }), false);
  assert.equal(isLampDef({ kind: 'glass', mat: { name: 'window glass', emissiveIntensity: 0 } }), false);
  assert.equal(isLampDef({ kind: 'crate' }), false);
});

test('townLampSlots matches street lanterns, alleys, and shop bracket lamps', () => {
  const slots = townLampSlots();
  assert.equal(slots.length, 34);
  // Street lantern at (-36, 6.25, 5.5) -> row 0, idx 1
  const idx = matchLampSlot(-36, 6.25, 5.5, slots, 1.6);
  assert.equal(idx, 1);
  // Alley lamp at (53, 2.75, 44.55) -> idx 17
  const alleyIdx = matchLampSlot(53, 2.81, 44.55, slots, 1.6);
  assert.equal(alleyIdx, 17);
  // Far unrelated point -> -1
  assert.equal(matchLampSlot(0, 0, 0, slots, 1.6), -1);
});

test('flickerGain sputters briefly then settles strictly to 0', () => {
  assert.equal(flickerGain(0.5, 0.14, 1), 0);
  const v0 = flickerGain(0.01, 0.14, 7);
  assert.ok(v0 >= 0 && v0 <= 1);
  assert.equal(flickerGain(0.14, 0.14, 7), 0);
});

test('pier lamps switch off individually and restore on reset', () => {
  resetPierLamps();
  assert.equal(lampU.pierLamps.value[1].w, PIER_LAMPS[1][3]);
  setPierLamp(1, 0);
  assert.equal(lampU.pierLamps.value[1].w, 0);
  assert.equal(lampU.pierLamps.value[0].w, PIER_LAMPS[0][3]);
  resetPierLamps();
  assert.equal(lampU.pierLamps.value[1].w, PIER_LAMPS[1][3]);
});

test('town lamp uniform turns off per lamp and restores on reset', () => {
  resetTownLamps();
  assert.equal(TOWN_LAMP_U.townLampOn.value[1], 1);
  setTownLamp(1, 0);
  assert.equal(TOWN_LAMP_U.townLampOn.value[1], 0);
  assert.equal(TOWN_LAMP_U.townLampOn.value[0], 1);
  resetTownLamps();
  assert.equal(TOWN_LAMP_U.townLampOn.value[1], 1);
});

test('school indoor/canopy grid texture and outdoor array turn off and restore on reset', () => {
  resetSchoolLamps();
  const [gx, gz] = schoolGridIndex(-33.6, -24.0, 3.2);
  const off = (gz * 64 + gx) * 4;
  assert.equal(SC_LAMP_U.scLampTex.value.image.data[off], 255);
  setSchoolIndoorLamp(-33.6, 11.35, -24.0, 0);
  assert.equal(SC_LAMP_U.scLampTex.value.image.data[off], 0);
  setSchoolCanopyLamp(2, 2, 0);
  const [cgx, cgz] = schoolGridIndex(2, 2, 4.0);
  assert.equal(SC_LAMP_U.scLampTex.value.image.data[(cgz * 64 + cgx) * 4 + 2], 0);
  setSchoolOutLamp(3, 0);
  assert.equal(SC_LAMP_U.scOutOn.value[3], 0);
  resetSchoolLamps();
  assert.equal(SC_LAMP_U.scLampTex.value.image.data[off], 255);
  assert.equal(SC_LAMP_U.scOutOn.value[3], 1);
});

test('peak indoor lamps darken per lamp and scale room fill proportionally', () => {
  resetPeakLamps();
  assert.ok(PEAK_LAMP_SLOTS.length > 20);
  const room0Count = PEAK_LAMP_SLOTS.filter((s) => s.room === 0).length;
  for (let i = 0; i < room0Count; i++) setPeakLamp(i, 0);
  assert.equal(PEAK_LAMP_U.pkLampOn.value[0], 0);
  assert.ok(PEAK_LAMP_U.pkRoomFill.value[0] < 0.3 && PEAK_LAMP_U.pkRoomFill.value[0] > 0.05);
  assert.equal(PEAK_LAMP_U.pkRoomFill.value[1], 1);
  resetPeakLamps();
  assert.equal(PEAK_LAMP_U.pkLampOn.value[0], 1);
  assert.equal(PEAK_LAMP_U.pkRoomFill.value[0], 1);
});

test('NightLights skips broken lamps in wxLamp upload and restores on resetBroken', () => {
  const nl = new NightLights();
  nl.lamps = [
    { x: 10, y: 7, z: 0, h: 7, r: 12, broken: false },
    { x: 25, y: 7, z: 0, h: 7, r: 12, broken: false },
  ];
  const nightP = { night: { lamp: [1, 0.8, 0.5], fill: [0.1, 0.1, 0.1], fillR: 8, rim: [0, 0, 0], solAmb: [0, 0, 0] } };
  nl.update(0.3, { x: 10, y: 1.6, z: 0 }, nightP, 1);
  assert.equal(WX_UNIFORMS.wxLampN.value, 2);
  assert.equal(nl.setLampBroken(10, 7.2, 0, true, 2.2), true);
  nl.update(0.016, { x: 10, y: 1.6, z: 0 }, nightP, 1);
  assert.equal(WX_UNIFORMS.wxLampN.value, 1);
  assert.equal(WX_UNIFORMS.wxLamp.value[0].x, 25);
  nl.resetBroken();
  nl.update(0.016, { x: 10, y: 1.6, z: 0 }, nightP, 1);
  assert.equal(WX_UNIFORMS.wxLampN.value, 2);
});

test('hkcentral and namwai dead lamp lists record breaks and clear on reset', () => {
  resetHkDeadLamps();
  assert.equal(HK_DEAD_U.hkDeadN.value, 0);
  addHkDeadLamp(-30, 4.2, -10, 3.2);
  assert.equal(HK_DEAD_U.hkDeadN.value, 1);
  resetHkDeadLamps();
  assert.equal(HK_DEAD_U.hkDeadN.value, 0);

  resetNamwaiDeadPools();
  assert.equal(NW_DEAD_POOL_U.nwDeadPoolN.value, 0);
  addNamwaiDeadPool(12, -8, 4.0);
  assert.equal(NW_DEAD_POOL_U.nwDeadPoolN.value, 1);
  resetNamwaiDeadPools();
  assert.equal(NW_DEAD_POOL_U.nwDeadPoolN.value, 0);
});

test('LampDark links defs onMap, extinguishes onBreak (silent & live), flickers to 0, resets cleanly', () => {
  const nl = new NightLights();
  nl.lamps = [{ x: -36, y: 6.25, z: 5.5, h: 6.25, r: 12, broken: false }];
  const game = { mapKey: 'town', weather: { lights: nl }, fx: null };
  const ld = new LampDark(game);
  const defs = [
    { kind: 'lampFit', box: { minX: -36.2, minY: 6.0, minZ: 5.3, maxX: -35.8, maxY: 6.5, maxZ: 5.7 } },
    { kind: 'crate', box: { minX: 0, minY: 0, minZ: 0, maxX: 1, maxY: 1, maxZ: 1 } },
  ];
  ld.onMap(defs);
  assert.equal(TOWN_LAMP_U.townLampOn.value[1], 1);
  // Silent break (e.g., late-joiner snapshot) goes straight to 0
  ld.onBreak(0, defs[0], true);
  assert.equal(TOWN_LAMP_U.townLampOn.value[1], 0);
  assert.equal(nl.lamps[0].broken, true);
  // Reset restores everything
  ld.reset();
  assert.equal(TOWN_LAMP_U.townLampOn.value[1], 1);
  assert.equal(nl.lamps[0].broken, false);
  // Live break flickers then settles strictly to 0
  ld.onBreak(0, defs[0], false);
  ld.tick(0.08);
  ld.tick(0.08);
  assert.equal(TOWN_LAMP_U.townLampOn.value[1], 0);
  assert.equal(ld.flicker.length, 0);
  ld.reset();
});

test('generated GLSL for Peak tram and School lamps has no double-minus syntax error and tapers smoothly', () => {
  assert.ok(!PEAK_INDOOR_GLSL.includes('--'), 'PEAK_INDOOR_GLSL must not emit p.z--17.00 syntax error');
  assert.ok(SC_LIGHT_GLSL.includes('smoothstep(3.2,1.8,abs(L.x))'), 'scLampIn tapers taps at the 3.2 m cell edge');
});
