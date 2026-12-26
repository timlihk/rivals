// Measurement switches for the render presets: one field of a preset or of
// RENDER changed from the URL, so one build can be timed with one thing different at a time.
//   ?qx=high.samples:2,high.softSun:false     fields of QUALITY (src/config_render.js)
//   ?rx=reflect.tiers.high:null               fields of RENDER
// Values: numbers, true / false, null, anything else a string. Unknown paths are ignored (a typo changes nothing
// and parseOverrides reports it in `skipped`). Pure: no DOM, no three.js (test/quality_override.test.mjs).
const value = (raw) => {
  if (raw === 'true') return true;
  if (raw === 'false') return false;
  if (raw === 'null') return null;
  const n = Number(raw);
  return raw !== '' && Number.isFinite(n) ? n : raw;
};

// 'a.b:1,c.d:x' -> [{ path: ['a', 'b'], value: 1 }, { path: ['c', 'd'], value: 'x' }]
export function parseOverrides(text) {
  if (!text) return [];
  return String(text).split(',').map((part) => {
    const at = part.indexOf(':');
    if (at <= 0) return null;
    const path = part.slice(0, at).split('.').filter(Boolean);
    return path.length ? { path, value: value(part.slice(at + 1)) } : null;
  }).filter(Boolean);
}

const setIn = (node, path, v) => {
  const [head, ...rest] = path;
  if (node === null || typeof node !== 'object' || Array.isArray(node)) return node;
  if (!rest.length) return { ...node, [head]: v };
  if (!(head in node)) return node;
  return { ...node, [head]: setIn(node[head], rest, v) };
};

// A copy of `table` with the overrides applied; the table itself when there are none. A path must exist down to
// its parent (the last key may be new: a preset may gain a switch).
export function withOverrides(table, text) {
  const list = parseOverrides(text);
  return list.reduce((acc, o) => setIn(acc, o.path, o.value), table);
}

export function overrideParam(name, search = globalThis.location?.search) {
  try { return new URLSearchParams(search || '').get(name) || ''; } catch { return ''; }
}
