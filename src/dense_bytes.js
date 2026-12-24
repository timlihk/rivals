// Bytes as text inside the built page (build.mjs writes each embedded file with denseEncode; src/asset_embed.js
// reads it back). Seven bits to a character, so a file costs 8/7 of its size in the UTF-8 page where base64 cost
// 4/3: about 14 % less page for the same bytes.
// Format: the byte count in decimal, '|', then one character per 7-bit group (most significant bits first, the
// last group padded with zeros). Three groups cannot stand in an HTML <script> element as themselves: 0 (NUL is
// replaced by the parser), 13 (CR becomes LF) and 60 ('<' could close the element). One of those is written
// together with the group after it as a single two-byte character, (index + 2) << 7 | next, or alone as
// TAIL << 7 | index when it is the last group. The two-byte characters carry 14 bits, so they cost nothing extra.
const ILLEGAL = [0, 13, 60];
const TAIL = 5;
const SEP = '|';

/** Uint8Array (or Buffer) -> string. Used at build time. */
export function denseEncode(bytes) {
  const n = bytes.length, groups = Math.ceil(n * 8 / 7);
  const codes = new Uint16Array(groups);
  let acc = 0, bits = 0, g = 0, o = 0, held = -1;
  const put = (v) => {
    if (held >= 0) { codes[o++] = ((held + 2) << 7) | v; held = -1; return; }
    const k = ILLEGAL.indexOf(v);
    if (k >= 0) held = k; else codes[o++] = v;
  };
  for (let i = 0; i < n; i++) {
    acc = (acc << 8) | bytes[i]; bits += 8;
    while (bits >= 7) { bits -= 7; put((acc >> bits) & 127); g++; }
    acc &= (1 << bits) - 1;
  }
  if (bits) { put((acc << (7 - bits)) & 127); g++; }
  if (held >= 0) codes[o++] = (TAIL << 7) | held;
  if (g !== groups) throw new Error('denseEncode: group count');
  let text = '';
  for (let i = 0; i < o; i += 8192) text += String.fromCharCode.apply(null, codes.subarray(i, Math.min(o, i + 8192)));
  return n + SEP + text;
}

/** string -> Uint8Array, or null when the text is not in this format. */
export function denseDecode(text) {
  const cut = text.slice(0, 12).indexOf(SEP); // the first one; base64 has none, and a whole file is not searched for it
  if (cut < 1) return null;
  const head = text.slice(0, cut), n = Number(head);
  if (!/^\d+$/.test(head) || !Number.isSafeInteger(n)) return null;
  const out = new Uint8Array(n);
  let acc = 0, bits = 0, o = 0;
  for (let i = cut + 1, end = text.length; i < end; i++) {
    let c = text.charCodeAt(i);
    if (c > 127) {
      const hi = c >> 7;
      if (hi === TAIL) c = ILLEGAL[c & 127];
      else {
        acc = (acc << 7) | ILLEGAL[hi - 2]; bits += 7;
        if (bits >= 8) { bits -= 8; out[o++] = acc >> bits; acc &= (1 << bits) - 1; }
        c &= 127;
      }
    }
    acc = (acc << 7) | c; bits += 7;
    if (bits >= 8) { bits -= 8; out[o++] = acc >> bits; acc &= (1 << bits) - 1; }
  }
  // every byte must have arrived, and nothing but the padding of the last group may be left over
  return o >= n && o <= n + 1 ? out : null;
}
