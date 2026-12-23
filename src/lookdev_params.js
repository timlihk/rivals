// URL parameters of the look-development stages (?show=<stage>). Pure: no THREE, no DOM.
// parseLookdevParams(search) reads a query string into one frozen settings object; mergeLookdev(state, patch)
// applies a __lookdev.set({...}) patch through the same validation, so a script and a URL mean the same thing.

export const LOOKDEV_DEFAULTS = Object.freeze({
  show: null, map: 'pier', cam: null, fov: null, exposure: 1, q: null, step: null, dt: null, seed: 1,
  nohud: true, noweapon: false, bench: false, w: 'ar', fxage: null, weather: 'clear', warm: 45, ads: null, shot: 'stand',
});
// Quality tiers of src/config_render.js QUALITY; 'full' is the desktop default ('high'), the tier a match
// on a desktop starts on before the ultra benchmark.
export const TIER_ALIASES = Object.freeze({ full: 'high' });
export const TIERS = Object.freeze(['low', 'tablet', 'medium', 'high', 'ultra']);
export const LIMITS = Object.freeze({ fov: [5, 140], exposure: [0.01, 16], dt: [0.0005, 0.1], warm: [0, 600], fxage: [0, 30], step: [0, 100000] });

const ID = /^[a-z0-9_-]{1,40}$/i;
const num = (v) => (v === null || v === undefined || v === '' ? NaN : Number(v));
const inRange = (v, [lo, hi]) => Number.isFinite(v) && v >= lo && v <= hi;
const flag = (v) => v !== undefined && v !== null && !/^(0|false|off|no)$/i.test(String(v));

export function resolveTier(name) {
  if (typeof name !== 'string') return null;
  const k = name.toLowerCase();
  const t = TIER_ALIASES[k] || k;
  return TIERS.includes(t) ? t : null;
}

// "x,y,z,lookx,looky,lookz" -> { pos, look }; a bare id ("p2", "hip") -> { id }; anything else -> null.
export function parseCam(v) {
  if (Array.isArray(v)) v = v.join(',');
  if (typeof v !== 'string' || !v.trim()) return null;
  const parts = v.split(',').map((s) => s.trim());
  // "p,x,y,z,lx,ly,lz": the game's first-person camera standing at x,y,z (feet), weapon in view
  if (parts.length === 7 && parts[0] === 'p') {
    const n = parts.slice(1).map(Number);
    return n.every(Number.isFinite) ? { player: { pos: n.slice(0, 3), look: n.slice(3, 6) } } : null;
  }
  if (parts.length === 6) {
    const n = parts.map(Number);
    if (n.every(Number.isFinite)) return { pos: n.slice(0, 3), look: n.slice(3, 6) };
    return null;
  }
  if (parts.length === 1 && (/^[a-z0-9_:.-]{1,40}$/i.test(parts[0]) || /^strip:[a-z0-9_.:# \/-]{1,64}$/i.test(parts[0]))) return { id: parts[0] };
  return null;
}

// One key at a time: returns the validated value, or undefined when the value is not acceptable (the key keeps
// its previous value and the caller may report it).
export function validateKey(key, raw) {
  switch (key) {
    case 'show': case 'map': case 'w': case 'weather':
      return typeof raw === 'string' && ID.test(raw) ? raw.toLowerCase() : undefined;
    case 'cam': return raw === null ? null : (parseCam(raw) ?? undefined);
    case 'fov': { if (raw === null) return null; const v = num(raw); return inRange(v, LIMITS.fov) ? v : undefined; }
    case 'exposure': { const v = num(raw); return inRange(v, LIMITS.exposure) ? v : undefined; }
    case 'dt': { if (raw === null) return null; const v = num(raw); return inRange(v, LIMITS.dt) ? v : undefined; }
    case 'warm': { const v = num(raw); return inRange(v, LIMITS.warm) ? Math.round(v) : undefined; }
    case 'fxage': { if (raw === null) return null; const v = num(raw); return inRange(v, LIMITS.fxage) ? v : undefined; }
    case 'step': {
      if (raw === null || raw === false) return null;
      if (raw === '' || raw === true) return 0;
      const v = num(raw); return inRange(v, LIMITS.step) ? Math.floor(v) : undefined;
    }
    case 'seed': {
      if (raw === null || /^(off|none|false)$/i.test(String(raw))) return null;
      const v = num(raw); return Number.isInteger(v) ? v >>> 0 : undefined;
    }
    case 'shot': return ['stand','crouch','run','blue','red','empty'].includes(raw) ? raw : undefined;
    case 'q': return raw === null ? null : (resolveTier(raw) ?? undefined);
    case 'ads': { if (raw === null) return null; const v = num(raw); return inRange(v, [0, 1]) ? v : undefined; }
    case 'nohud': case 'noweapon': case 'bench': return raw === '' || raw === true ? true : flag(raw);
    default: return undefined;
  }
}

// Query string -> settings. Unknown keys are ignored; bad values keep the default and are listed in `rejected`.
export function parseLookdevParams(search) {
  const p = new URLSearchParams(search || '');
  const out = { ...LOOKDEV_DEFAULTS }, rejected = [];
  for (const key of Object.keys(LOOKDEV_DEFAULTS)) {
    if (!p.has(key)) continue;
    const v = validateKey(key, p.get(key));
    if (v === undefined) rejected.push(key); else out[key] = v;
  }
  if (out.step !== null && out.dt === null) out.dt = 1 / 60; // stepping is only deterministic with a fixed step
  return Object.freeze({ ...out, rejected: Object.freeze(rejected) });
}

// __lookdev.set({...}): a new settings object (the old one is not changed) plus the keys that were refused.
export function mergeLookdev(state, patch) {
  const next = { ...state }, rejected = [];
  for (const [key, raw] of Object.entries(patch || {})) {
    if (!(key in LOOKDEV_DEFAULTS)) { rejected.push(key); continue; }
    const v = validateKey(key, raw);
    if (v === undefined) rejected.push(key); else next[key] = v;
  }
  return { state: Object.freeze({ ...next, rejected: Object.freeze([...rejected]) }), rejected };
}

export const wantsLookdev = (search) => new URLSearchParams(search || '').has('show');
