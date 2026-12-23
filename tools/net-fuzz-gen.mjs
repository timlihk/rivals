// Seeded random values for tools/net-fuzz.mjs: a repeatable generator, hostile leaf values, random trees and
// mutations of real game messages. Pure (no I/O).

// a deterministic generator (LCG): the same seed gives the same run
export function rng(seed = 1) {
  let s = seed >>> 0 || 1;
  const next = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
  return { next, int: (n) => Math.floor(next() * n), pick: (a) => a[Math.floor(next() * a.length)] };
}

// values that have broken parsers before: wrong types, huge numbers, prototype keys, markup, long strings
export const LEAVES = [null, true, false, 0, -1, 1, 0.5, 1e308, -1e308, 2 ** 53, -0, 1e-320, '', 'x',
  '<img src=x onerror=alert(1)>', '"><script>alert(1)</script>', '‮\u0000​', 'constructor', '__proto__',
  'toString', 'x'.repeat(300), '\ud800', [], {}, [1, 2, 3], { toString: null }, { valueOf: 1 }];

const KEYS = ['t', 'f', 'd', 'm', 'to', 'v', 's', 'l', 'id', 'ts', 'x', 'y', 'z', 'p', 'e', 'w', 'a', 'i', 'n',
  'room', 'name', 'cap', 'token', '__proto__', 'constructor', 'prototype', 'roster', 'members', 'sc', 'dmg'];

// a random JSON-safe tree, at most depth deep and about width wide per level
export function tree(r, depth = 4, width = 5) {
  if (depth <= 0 || r.int(3) === 0) return r.pick(LEAVES);
  if (r.int(2)) return Array.from({ length: r.int(width + 1) }, () => tree(r, depth - 1, width));
  const o = {};
  for (let i = r.int(width + 1); i > 0; i--) o[r.pick(KEYS)] = tree(r, depth - 1, width);
  return o;
}

// one mutation of a message: drop, replace, retype or nest a field, or replace it all
export function mutate(r, msg) {
  const d = { ...msg }, keys = Object.keys(d);
  const k = keys.length ? r.pick(keys) : 't';
  switch (r.int(7)) {
    case 0: return tree(r, 4);
    case 1: delete d[k]; return d;
    case 2: d[k] = r.pick(LEAVES); return d;
    case 3: d[k] = tree(r, 3); return d;
    case 4: d[k] = Array.isArray(d[k]) ? Array(r.pick([0, 17, 65, 300, 5000])).fill(d[k][0] ?? 0) : d[k]; return d;
    case 5: d[r.pick(KEYS)] = tree(r, 2); return d;
    default: d.t = r.pick(['st', 'S', 'hit', 'fire', 'kill', 'dead', 'start', 'round', 'end', 'lobby', 'ros', 'sc',
      'dx', 'dom', 'proj', 'nade', 'want', 'prep', 'ver', 'opts', 'rest', 'ps', 'b', 'zz']); return d;
  }
}

// a nested array this deep (the relay's depth limit is 24)
export function deep(n) { let v = 0; for (let i = 0; i < n; i++) v = [v]; return v; }
