// Shared numeric helpers for the aim, reticle, move, special and weather modules: the argument guards
// each of them re-declared, and the clamped / lerped arithmetic they all use. No THREE, no DOM, no config.

// The guards of one module, tagged with the name it throws under:
//   const { finite, positive, opt } = numerics('aim_optics');
//   finite(x, 'ads')  ->  TypeError('aim_optics: ads must be a finite number, got NaN')
export function numerics(where) {
  const finite = (x, name) => {
    if (!Number.isFinite(x)) throw new TypeError(where + ': ' + name + ' must be a finite number, got ' + x);
    return x;
  };
  const positive = (x, name) => {
    finite(x, name);
    if (!(x > 0)) throw new RangeError(where + ': ' + name + ' must be > 0, got ' + x);
    return x;
  };
  // optional numeric field with a default; a present but non-finite one throws
  const opt = (input, key, fallback) => {
    const v = input ? input[key] : undefined;
    return v === undefined || v === null ? fallback : finite(v, key);
  };
  return { finite, positive, opt };
}

export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const clampSym = (x, m) => (x < -m ? -m : x > m ? m : x);
export const lerp = (a, b, t) => a + (b - a) * t;
export const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt)); // stable approach at any dt

// Mulberry32. A seeded stream has to agree on both LAN ends: the same seed gives the same sequence
// (spawn spread, weather picks), so no shared global state.
export function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
