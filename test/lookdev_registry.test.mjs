import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { STAGES, STAGE_NAMES, resolveStage, FALLBACK_STAGE } from '../src/lookdev_registry.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('the spec\'s stages are all registered', () => {
  for (const n of ['mats', 'props', 'weapon', 'soldier', 'fx', 'ground', 'map']) assert.ok(STAGE_NAMES.includes(n), n);
});

test('every stage name resolves to itself', () => {
  for (const n of STAGE_NAMES) assert.deepEqual(resolveStage(n), { name: n, fallback: false });
  assert.equal(resolveStage(' FX ').name, 'fx');
});

test('unknown or missing names fall back cleanly', () => {
  for (const bad of ['nope', '', null, undefined, 42, '__proto__', 'constructor']) {
    const r = resolveStage(bad);
    assert.equal(r.name, FALLBACK_STAGE);
    assert.equal(r.fallback, true);
  }
});

test('every stage file exists, exports a stage of that name and is bound in lookdev_stages.js', () => {
  const binder = fs.readFileSync(path.join(root, 'src/lookdev_stages.js'), 'utf8');
  for (const [name, s] of Object.entries(STAGES)) {
    const src = fs.readFileSync(path.join(root, s.file), 'utf8');
    assert.match(src, new RegExp(`name: '${name}'`), s.file + ' names its stage');
    assert.match(src, /export const stage\b/, s.file + ' exports stage');
    assert.ok(binder.includes(path.basename(s.file, '.js')), 'lookdev_stages.js imports ' + s.file);
  }
});
