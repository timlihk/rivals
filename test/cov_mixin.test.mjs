// Unit tests for src/mixin.js: prototype method copying, accessor descriptors, overrides and edge cases.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mixin } from '../src/mixin.js';

test('mixin copies methods without overwriting constructor', () => {
  class Target {
    constructor(v) { this.v = v; }
    own() { return this.v; }
  }
  class Part {
    constructor() { this.wrong = true; }
    doubled() { return this.v * 2; }
    add(n) { return this.v + n; }
  }

  mixin(Target, Part);
  const inst = new Target(7);
  assert.equal(inst.constructor, Target);
  assert.equal(inst.wrong, undefined);
  assert.equal(inst.own(), 7);
  assert.equal(inst.doubled(), 14);
  assert.equal(inst.add(3), 10);
});

test('mixin preserves getters, setters and descriptor attributes', () => {
  class Target {
    constructor() { this._x = 1; }
  }
  class Part {
    get x() { return this._x * 10; }
    set x(v) { this._x = v; }
  }

  mixin(Target, Part);
  const inst = new Target();
  assert.equal(inst.x, 10);
  inst.x = 4;
  assert.equal(inst._x, 4);
  assert.equal(inst.x, 40);

  const desc = Object.getOwnPropertyDescriptor(Target.prototype, 'x');
  assert.equal(typeof desc.get, 'function');
  assert.equal(typeof desc.set, 'function');
  assert.equal(desc.enumerable, false);
});

test('mixin later part overrides earlier part on name collision', () => {
  class Target {}
  class First {
    tag() { return 'first'; }
    onlyFirst() { return 1; }
  }
  class Second {
    tag() { return 'second'; }
    onlySecond() { return 2; }
  }

  mixin(Target, First);
  mixin(Target, Second);
  const inst = new Target();
  assert.equal(inst.tag(), 'second');
  assert.equal(inst.onlyFirst(), 1);
  assert.equal(inst.onlySecond(), 2);
});

test('mixin with empty part leaves target unchanged', () => {
  class Target {
    keep() { return 'ok'; }
  }
  class Empty {}

  const before = Object.getOwnPropertyNames(Target.prototype);
  mixin(Target, Empty);
  assert.deepEqual(Object.getOwnPropertyNames(Target.prototype), before);
  assert.equal(new Target().keep(), 'ok');
});
