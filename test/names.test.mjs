// Player names typed by children (src/names.js): no markup, no control or direction tricks, short.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanName } from '../src/names.js';
import { TEAM } from '../src/config_team.js';

test('plain names pass through, trimmed and with whitespace collapsed', () => {
  assert.equal(cleanName('Sam'), 'Sam');
  assert.equal(cleanName('  Big   Ada \t '), 'Big Ada');
  assert.equal(cleanName('ace_1-go.!'), 'ace_1-go.!');
});

test('markup and entity characters are removed', () => {
  assert.equal(cleanName('<script>x</script>'), 'scriptxscrip');
  assert.equal(cleanName('<b>Tom</b>'), 'bTomb');
  assert.equal(cleanName('a&amp;b'), 'aampb');
  assert.equal(cleanName('"\'`hi`'), 'hi');
  assert.ok(!/[<>&"'`]/.test(cleanName('<img src=x onerror="alert(1)">')));
});

test('control, zero-width and bidi override characters are removed', () => {
  assert.equal(cleanName('a\u0000b\u0007c\u001b'), 'abc');
  assert.equal(cleanName('Z​e‍r﻿o'), 'Zero');
  assert.equal(cleanName('‮evil‬'), 'evil');
  assert.equal(cleanName('x⁦y⁩'), 'xy');
  assert.equal(cleanName('line\nbreak'), 'line break');
});

test('length is capped by code point: CJK and emoji count once each', () => {
  assert.equal(cleanName('ABCDEFGHIJKLMNOP'), 'ABCDEFGHIJKL');
  assert.equal(cleanName('小明小明小明小明小明小明小明').length, TEAM.nameMax);
  const e = cleanName('😀😀😀😀😀😀😀😀😀😀😀😀😀😀');
  assert.equal([...e].length, TEAM.nameMax);
  assert.equal(cleanName('Ünïcødé'), 'Ünïcødé');
  assert.equal(cleanName('Сергей'), 'Сергей');
  assert.equal(cleanName('مريم'), 'مريم');
  assert.equal(cleanName('Ben🔥'), 'Ben🔥');
  assert.equal(cleanName('abcdefghijk  z'), 'abcdefghijk');
});

test('empty and non-string input gives the fallback', () => {
  assert.equal(cleanName('', 'PLAYER 2'), 'PLAYER 2');
  assert.equal(cleanName('   ', 'P'), 'P');
  assert.equal(cleanName('<>&', 'P'), 'P');
  assert.equal(cleanName(undefined), '');
  assert.equal(cleanName(null, 'X'), 'X');
  assert.equal(cleanName(42, 'X'), 'X');
  assert.equal(cleanName({ toString: () => 'hack' }, 'X'), 'X');
  assert.equal(cleanName('007'), '007');
});
