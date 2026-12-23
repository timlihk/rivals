// Walk parsed JSON before serialization or application coercion. Depth is checked before descent.
const MAX_DEPTH = 24, MAX_VALUES = 8400, MAX_BATCH = 64, BYTES_PER_TOKEN = 2048;
function wireCost(m, bytes, members) {
  let left = MAX_VALUES;
  function safe(value, depth) {
    if (--left < 0 || depth > MAX_DEPTH) return false;
    if (typeof value === 'number') return Number.isFinite(value);
    if (!value || typeof value !== 'object') return true;
    for (const key in value) {
      if (key === '__proto__' || key === 'prototype' || key === 'constructor' || !safe(value[key], depth + 1)) return false;
    }
    return true;
  }
  if (!m || typeof m !== 'object' || Array.isArray(m) || !safe(m, 0)) return 0;
  if (Array.isArray(m.to) && m.to.length > members) return 0;
  const batch = m.t === 'relay' && m.d?.t === 'b' ? m.d.m : undefined;
  if (m.d?.t === 'b' && (!Array.isArray(batch) || !batch.length || batch.length > MAX_BATCH ||
      batch.some(item => !item || typeof item.t !== 'string' || item.t === 'b'))) return 0;
  return Math.max(1, Math.ceil(bytes / BYTES_PER_TOKEN), batch?.length || 0);
}
export { wireCost, BYTES_PER_TOKEN, MAX_DEPTH, MAX_VALUES, MAX_BATCH };
