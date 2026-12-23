// Hold mode wire payload (pure: no THREE / DOM, no network object): the `{ t: 'dom', d }` snapshot the host
// sends and every other client applies. The 18-byte body itself is dom_rules.js
// encode()/decode(); this module is the boundary check, so a malformed payload is dropped, never thrown:
//   cleanDom(d)          -> Uint8Array of exactly WIRE_BYTES bytes, version 1, every field in range, or null
//   domPayload(state)     -> plain number[] for JSON (the relay frame carries arrays, not typed arrays)
//   domBytes(state|list)  -> Uint8Array, or null when it is not a snapshot this build can read
//   domSnapshot(d)        -> { t: 'dom', d: number[] } ready for net.send
// cleanDom is what net_validate.js runs on receipt; a second by-field check with the match's own points
// happens in the game (decode() with the same { points, rules } the host started with).
import { WIRE_BYTES, WIRE_VERSION, decode, encode } from './dom_rules.js';

export const DOM_BYTES = WIRE_BYTES;
export const DOM_VERSION = WIRE_VERSION;

const isByte = (v) => Number.isInteger(v) && v >= 0 && v <= 255;
const typed = (v) => v && typeof v === 'object' && typeof v.length === 'number' && typeof v.BYTES_PER_ELEMENT === 'number';

// an array (or typed array) of exactly WIRE_BYTES bytes, as a Uint8Array; null for anything else
export function toBytes(v) {
  if (!v || typeof v.length !== 'number' || v.length !== WIRE_BYTES) return null;
  if (v instanceof Uint8Array) return v;
  const out = new Uint8Array(WIRE_BYTES);
  if (typed(v)) { for (let i = 0; i < WIRE_BYTES; i++) { const b = v[i]; if (!isByte(b)) return null; out[i] = b; } return out; }
  if (!Array.isArray(v)) return null;
  for (let i = 0; i < WIRE_BYTES; i++) {
    const b = v[i];
    if (!isByte(b)) return null;
    out[i] = b;
  }
  return out;
}

// the boundary check on receipt: length, version byte and every field in range (decode() re-reads all 18
// bytes and refuses an impossible cap / owner / phase). null means drop it.
export function cleanDom(v) {
  const bytes = toBytes(v);
  if (!bytes || bytes[0] !== DOM_VERSION) return null;
  return decode(bytes) ? bytes : null;
}

// the snapshot of a host state as the reason it is sent: a plain byte list
export function domPayload(state) {
  const bytes = encode(state);
  const list = [];
  for (let i = 0; i < DOM_BYTES; i++) list.push(bytes[i]);
  return list;
}

export function domSnapshot(state) {
  return { t: 'dom', d: domPayload(state) };
}

// a received payload decoded with the match's own points and rules; null when it is not usable
export function domState(d, opts) {
  const bytes = toBytes(d);
  return bytes ? decode(bytes, opts) : null;
}
