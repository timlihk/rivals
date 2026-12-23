// Per-frame draw statistics of tools/webkit-page.mjs STATS, summarised in Node (pure; test/draw_stats.test.mjs).
// The sun shadow map is redrawn on a cadence (src/post.js: every 2nd drawn frame on Pier and Old Town at the
// tablet tier, every 3rd elsewhere and at low), so a window of frames mixes two populations. A plain median over
// a period-2 cadence is decided by the window's phase: 61 frames hold 31 sun frames when the window starts on one
// and 30 otherwise, so "median = maximum" in half the runs with the cadence intact; Central's road mirror (1 in 2) does the same to the
// frames without the sun pass. Hence a median of the frames with neither pass, and one of the sun frames.
const median = (a) => {
  const s = a.slice().sort((x, y) => x - y), n = s.length;
  return n ? (n % 2 ? s[(n - 1) / 2] : Math.round((s[n / 2 - 1] + s[n / 2]) / 2)) : null;
};
const max = (a) => (a.length ? a.reduce((x, y) => (y > x ? y : x), a[0]) : null);

/**
 * frames: [{ calls, tris, sun, mirror }] one entry per drawn frame (sun: the world sun shadow map was redrawn in it;
 * mirror: a reduced-cadence reflection was, Central's road mirror at 1 in 2 on the tablet).
 * Returns { frames, sunFrames, mirrorFrames, calls: { med, max, base, sun }, tris: { ... } }: base is the median of
 * the frames with neither pass, sun the median of the frames with the sun pass (null when there are none); med is
 * base, else the median of the frames without the sun pass, else sun.
 */
export function summariseDraws(frames) {
  const base = frames.filter((f) => !f.sun && !f.mirror), noSun = frames.filter((f) => !f.sun), sun = frames.filter((f) => f.sun);
  const pick = (k) => {
    const b = median(base.map((f) => f[k])), s = median(sun.map((f) => f[k]));
    return { med: b ?? median(noSun.map((f) => f[k])) ?? s, max: max(frames.map((f) => f[k])), base: b, sun: s };
  };
  return { frames: frames.length, sunFrames: sun.length, mirrorFrames: frames.filter((f) => f.mirror).length, calls: pick('calls'), tris: pick('tris') };
}

/**
 * The cadence check: over `drawn` consecutive drawn frames the world sun may be redrawn at most once per
 * `every` frames (+1 for the window's phase). A tier that is meant to have a cadence (minEvery > 1) also fails
 * when the game reports a shorter one. Returns { ok, limit, detail }.
 */
export function sunCadenceCheck({ drawn, sunPasses, every, minEvery = 1 }) {
  const limit = Math.ceil(drawn / Math.max(1, every)) + 1;
  const ok = drawn > 0 && every >= minEvery && sunPasses <= limit;
  const share = drawn ? Math.round((sunPasses / drawn) * 100) : 0;
  return { ok, limit, detail: `sun shadow pass in ${sunPasses} of ${drawn} drawn frames (${share} %), cadence 1 in ${every} (want ≥ ${minEvery}), limit ${limit}` };
}
