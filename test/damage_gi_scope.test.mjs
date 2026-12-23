// Building damage puts the light loop and the GI body (src/gi_shader.js) inside a branch of its own
// (src/damage_view.js): every gi* name the patched shader uses must be declared in a scope that encloses
// the use (the fog chunk once read giVSurf, which only the branch declared, and the material did not compile).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { damageMaterial } from '../src/damage_view.js';
import { hookMaterial, GI_FLAGS } from '../src/gi_shader.js';

const TYPES = /^(?:(?:uniform|const|highp|mediump|lowp|in|out)\s+)*(float|int|bool|vec[234]|mat[234]|sampler3D|sampler2D)\s+(.*)$/s;

// declarations and uses of gi* names with the scope path (a list of block ids) each happens in
function scan(src) {
  const text = src.replace(/\/\*[^]*?\*\//g, '').replace(/\/\/[^\n]*/g, '').split('\n').filter((l) => !l.trim().startsWith('#')).join('\n');
  const stack = [0], decl = [], uses = [];
  let next = 1, stmt = '';
  const close = () => {
    const s = stmt.trim(); stmt = '';
    const m = s.match(TYPES);
    if (!m) return;
    let depth = 0, part = '';
    const parts = [];
    for (const ch of m[2]) {
      if (ch === '(') depth++;
      if (ch === ')') depth--;
      if (ch === ',' && depth === 0) { parts.push(part); part = ''; } else part += ch;
    }
    parts.push(part);
    for (const p of parts) { const n = p.trim().match(/^(\w+)/); if (n) decl.push({ name: n[1], path: stack.slice() }); }
  };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === ';') { close(); continue; }
    if (ch === '{') { close(); stack.push(next++); continue; }
    if (ch === '}') { close(); stack.pop(); continue; }
    stmt += ch;
    const m = /\bgi[A-Z]\w*/y; m.lastIndex = i;
    const hit = (i === 0 || !/\w/.test(text[i - 1])) && m.exec(text);
    if (hit) uses.push({ name: hit[0], path: stack.slice(), at: i });
  }
  return { decl, uses };
}
const encloses = (outer, inner) => outer.length <= inner.length && outer.every((id, k) => inner[k] === id);

test('the damage material, GI-hooked, declares every gi* name in a scope enclosing its use', () => {
  for (const ultra of [false, true]) {
    GI_FLAGS.ultra = ultra;
    const mat = damageMaterial();
    hookMaterial(mat);
    const lib = THREE.ShaderLib.physical;
    const shader = { uniforms: THREE.UniformsUtils.clone(lib.uniforms), vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader, defines: {} };
    mat.onBeforeCompile(shader, null);
    const fs = shader.fragmentShader;
    assert.ok(fs.includes('sampler3D giVol') && fs.includes('dmgO.lit'), 'both the GI and the damage patches applied');
    const { decl, uses } = scan(fs);
    const missing = uses.filter((u) => !decl.some((d) => d.name === u.name && encloses(d.path, u.path)));
    assert.deepEqual([...new Set(missing.map((m) => m.name))], [], `ultra ${ultra}: used outside the scope that declares it`);
  }
  GI_FLAGS.ultra = false;
});
