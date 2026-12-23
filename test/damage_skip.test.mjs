// Building damage never lands on a parked vehicle (src/damage_skip.js) and park paint takes the collider's
// class (src/damage_skin_three.js finishOf).
import test from 'node:test';
import assert from 'node:assert/strict';
import { withoutMarks } from '../src/damage_skip.js';
import { markable } from '../src/damage_marks.js';

test('withoutMarks flags only the colliders the prefab added', () => {
  const before = { surface: 'concrete' };
  const b = { colliders: [before] };
  const out = withoutMarks(b, () => { b.colliders.push({ surface: 'metal' }, { surface: 'metal' }); return 7; });
  assert.equal(out, 7);
  assert.equal(before.noMarks, undefined);
  assert.equal(b.colliders[1].noMarks, true);
  assert.equal(b.colliders[2].noMarks, true);
  assert.equal(markable(before), true);
  assert.equal(markable(b.colliders[1]), false);
});

test('withoutMarks tolerates a builder without colliders', () => {
  assert.equal(withoutMarks({}, () => 'ok'), 'ok');
  assert.equal(withoutMarks(null, () => 'ok'), 'ok');
});

test('a park paint coat is COAT; a named paint is still plaster', async () => {
  const { finishOf } = await import('../src/damage_skin_three.js');
  const { COAT, FINISH_CODE } = await import('../src/damage_skin.js');
  assert.equal(finishOf({ name: 'Headland paint', userData: { damageFinish: 'coat' }, metalness: 0 }), COAT);
  assert.equal(finishOf({ name: 'Headland paint', userData: {}, metalness: 0 }), FINISH_CODE.plaster);
});
