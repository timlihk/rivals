// Player names, typed by children and shown to everyone in the room. Pure (no DOM).
// Only an allowlist survives: letters and combining marks of any script, digits, emoji, spaces and - _ . !
// Everything else goes: markup and quote characters (< > & " ' `), control characters, zero-width and
// bidirectional override characters. Whitespace runs collapse to one space; the result is trimmed and
// capped at TEAM.nameMax code points (an emoji or a CJK character counts once). Names are still rendered
// with textContent only: cleaning is a second line of defence, not the first.
import { TEAM } from './config_team.js';

const FORMAT = /\p{Cf}/gu;   // zero-width, bidi controls, BOM (JS counts U+FEFF as whitespace)
const SPACE = /\s+/gu;
const KEEP = /[\p{L}\p{M}\p{N}\p{Extended_Pictographic}\p{Emoji_Modifier} \-_.!]/u;

// raw: anything (from the network or an input box); fallback: returned when nothing usable is left
export function cleanName(raw, fallback = '') {
  if (typeof raw !== 'string') return fallback;
  const kept = [...raw.replace(FORMAT, '').replace(SPACE, ' ')].filter((ch) => KEEP.test(ch)).join('');
  const name = [...kept.replace(/ {2,}/g, ' ').trim()].slice(0, TEAM.nameMax).join('').trim();
  return name || fallback;
}
