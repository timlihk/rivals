import test from 'node:test';
import assert from 'node:assert/strict';
import { PHOTO_TRIM, PHOTO_AO, parsePhotoParams, photoTrim, trimLook, photoAo } from '../src/config_photo.js';
import { MAPS } from '../src/maps.js';

test('every map has a photo trim with sane numbers', () => {
  for (const id of Object.keys(MAPS)) {
    const t = PHOTO_TRIM[id];
    assert.ok(t, `no trim for ${id}`);
    assert.ok(t.ev >= -1.5 && t.ev <= 1, `${id} ev ${t.ev}`);
    for (const k of ['sky', 'sun', 'sat']) assert.ok(t[k] >= 0.4 && t[k] <= 1.5, `${id} ${k} ${t[k]}`);
    assert.ok(t.curve >= -0.1 && t.curve <= 0.2, `${id} curve ${t.curve}`);
  }
});

test('an unknown map is left as its look table set it', () => {
  assert.deepEqual(photoTrim('nowhere', {}), { ev: 0, sky: 1, sun: 1, sat: 1, curve: 0 });
  const look = { sun: 9, sky: 1.2, exposure: 0.7, sat: 0.9 };
  assert.deepEqual(trimLook(look, photoTrim('nowhere', {})), look);
});

test('trimLook scales the four values and leaves its input alone', () => {
  const look = Object.freeze({ sun: 10, sky: 1, exposure: 0.8, sat: 0.9 });
  const out = trimLook(look, { ev: -1, sky: 0.5, sun: 1.2, sat: 0.5 });
  assert.equal(out.sun, 12);
  assert.equal(out.sky, 0.5);
  assert.ok(Math.abs(out.exposure - 0.4) < 1e-9);
  assert.equal(out.sat, 0.45);
});

test('URL overrides: numbers only, clamped, and only the keys given', () => {
  assert.deepEqual(parsePhotoParams('?pev=-1&psky=abc&pao=9&psat='), { ev: -1, ao: 2.5 });
  assert.deepEqual(parsePhotoParams(''), {});
  assert.deepEqual(parsePhotoParams(undefined), {});
  assert.equal(parsePhotoParams('?pev=-99').ev, -3);
  const t = photoTrim('pier', { sky: 0.5, ao: 2 });
  assert.equal(t.sky, 0.5);
  assert.equal(t.ev, PHOTO_TRIM.pier.ev);
  assert.equal(t.ao, undefined); // the occlusion numbers are not part of a map's trim
});

test('occlusion strength and radius default to the table and take an override', () => {
  assert.deepEqual(photoAo({}), { strength: PHOTO_AO.strength, radius: PHOTO_AO.radius });
  assert.deepEqual(photoAo({ ao: 1.5, aoRadius: 1 }), { strength: 1.5, radius: 1 });
});
