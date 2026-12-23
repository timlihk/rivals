import test from 'node:test';
import assert from 'node:assert/strict';
import { Scene, Group, Vector3, Quaternion, Euler } from 'three';
import { MUZZLE_LIGHT, muzzleEnvelope, uniformMuzzleTier } from '../src/muzzle_light.js';
import { orientViewEnvironment, sightOpacity } from '../src/gun_light.js';
import { GUNS } from '../src/config_gunfeel.js';
import { MuzzleFlash } from '../src/viewmodel_fx.js';

test('view reflections sample the same PMREM direction as the rotated world camera', () => {
  const world = new Euler(.12, .4, -.23), eye = new Quaternion().setFromEuler(new Euler(.34, .72, -.18, 'YXZ'));
  const out = new Euler(), dir = new Vector3(.23,.71,-.55);
  const sample = e => new Quaternion().setFromEuler(new Euler(-e.x,-e.y,-e.z,e.order));
  orientViewEnvironment(out, world, eye);
  assert.ok(dir.clone().applyQuaternion(sample(out)).distanceTo(dir.clone().applyQuaternion(eye).applyQuaternion(sample(world))) < 1e-9);
});

test('short muzzle pulse reuses the lamp and does not touch the light list', () => {
  const vmScene = new Scene(), m = new MuzzleFlash({vmScene, S:{flash:null}, qualityLevel:'medium'});
  m.attach({group:new Group(), muzzle:new Vector3()});
  m.fire('ar');
  const peak = m.light.intensity;
  for (let i=0;i<7;i++) m.update(.016);
  assert.equal(m.light.intensity,0);
  m.fire('ar');
  assert.equal(m.light.intensity,peak);
  assert.deepEqual(vmScene.children,[m.light]);
  assert.equal(m.light.castShadow,false);
  assert.equal(muzzleEnvelope(MUZZLE_LIGHT.seconds/2,MUZZLE_LIGHT.seconds),.25);
  assert.equal(muzzleEnvelope(.09,MUZZLE_LIGHT.seconds),0);
  assert.equal(uniformMuzzleTier('low'),true);
  assert.equal(uniformMuzzleTier('medium'),false);
  assert.equal(uniformMuzzleTier('tablet'),false);
});

test('suppressed pulse is weaker and shorter, and the low tier uses the shader uniform', () => {
  const m = new MuzzleFlash({vmScene:new Scene(), S:{flash:null}, qualityLevel:'low'});
  m.attach({group:new Group(), muzzle:new Vector3()});
  m.fire('ar');
  const peak = m.light.intensity;
  // The catalog defines a suppressed style but currently equips it on no firearm.
  GUNS.testSuppressed = { flash: 'suppressed' };
  try { m.fire('testSuppressed'); } finally { delete GUNS.testSuppressed; }
  assert.ok(m.light.intensity < peak);
  assert.equal(m.duration,MUZZLE_LIGHT.suppressedSeconds);
  assert.equal(m.light.visible,false);
});


test('coated reflex glass stays clear straight on and reflects at grazing incidence', () => {
  assert.equal(sightOpacity(1), 0.07);
  assert.equal(sightOpacity(-1), sightOpacity(1));
  assert.ok(sightOpacity(0.5) > sightOpacity(1));
  assert.ok(sightOpacity(0) > sightOpacity(0.5));
  assert.ok(sightOpacity(0) < 1);
});

test('elapsed time after the shot sets the lamp at 30, 60 and 120 Hz', () => {
  const S = MUZZLE_LIGHT.seconds;
  for (const steps of [[S], [S / 2, S / 2], Array(4).fill(S / 4)]) {
    const m = new MuzzleFlash({ vmScene: new Scene(), S: { flash: null }, qualityLevel: 'high' });
    m.attach({ group: new Group(), muzzle: new Vector3() });
    m.fire('ar');
    m.update(1 / 60); // shot happened in this update
    const total = steps.reduce((t,dt)=>t+dt,0);
    for (const dt of steps) m.update(dt/2);
    assert.ok(Math.abs(m.light.intensity/m.peak - muzzleEnvelope(total/2,MUZZLE_LIGHT.seconds)) < 1e-9);
    for (const dt of steps) m.update(dt/2);
    assert.equal(m.light.intensity,0);
    m.update(0.1);
    assert.equal(m.light.intensity, 0);
  }
});

test('all visible muzzle planes retain their atlas coordinates and positions in one draw', () => {
  const flash = new MuzzleFlash({ vmScene: new Scene(), S: { flash: null }, qualityLevel: 'ultra' });
  flash.attach({ group: new Group(), muzzle: new Vector3(), port: new Vector3(.02, 0, .12) });
  const sprite = flash.group.children[0], { position, uv } = sprite.geometry.attributes;
  assert.equal(flash.group.children.length, 1);
  assert.equal(sprite.material.forceSinglePass, true);
  const expected = new Vector3(), actual = new Vector3();
  for (const weapon of ['ar', 'sniper', 'revolver', 'railgun']) {
    flash.fire(weapon);
    let count = 0;
    for (const part of sprite.parts.filter(part => part.visible)) {
      const source = part.geometry;
      for (const index of source.index.array) {
        expected.fromBufferAttribute(source.attributes.position, index).applyMatrix4(part.matrix);
        actual.fromBufferAttribute(position, count);
        assert.ok(actual.distanceTo(expected) < 1e-6);
        assert.equal(uv.getX(count), source.attributes.uv.getX(index));
        assert.equal(uv.getY(count), source.attributes.uv.getY(index));
        count++;
      }
    }
    assert.ok(count >= 6);
    assert.equal(sprite.geometry.drawRange.count, count);
  }
});
