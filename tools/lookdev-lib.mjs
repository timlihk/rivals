// Pure helpers of tools/lookdev-shots.mjs and tools/lookdev-diff.mjs (no browser, no file system).

// Mean absolute difference of two RGBA byte arrays over the colour channels (alpha ignored), 0..255.
// Arrays of different length are an error: a diff only means something for the same view at the same size.
export function meanAbsDiff(a, b) {
  if (!a || !b || a.length !== b.length || a.length % 4) throw new Error('meanAbsDiff: images differ in size');
  let sum = 0;
  for (let i = 0; i < a.length; i += 4) sum += Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]);
  const n = (a.length / 4) * 3;
  return n ? sum / n : 0;
}

// Share of pixels whose largest channel difference exceeds `threshold` (0..1).
export function changedShare(a, b, threshold = 16) {
  if (!a || !b || a.length !== b.length) throw new Error('changedShare: images differ in size');
  let n = 0;
  for (let i = 0; i < a.length; i += 4) {
    if (Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2])) > threshold) n++;
  }
  return a.length ? n / (a.length / 4) : 0;
}

// Contact-sheet layout: n tiles of w x h (scaled to tileW), `cols` per row, a caption band under each tile.
export function sheetLayout(n, cols, w, h, tileW, caption = 22, pad = 6) {
  const c = Math.max(1, Math.min(cols, n)), rows = Math.ceil(n / c), tileH = Math.round((tileW * h) / w);
  const tiles = [];
  for (let i = 0; i < n; i++) {
    const r = Math.floor(i / c), k = i % c;
    tiles.push({ x: pad + k * (tileW + pad), y: pad + r * (tileH + caption + pad), w: tileW, h: tileH });
  }
  return { width: pad + c * (tileW + pad), height: pad + rows * (tileH + caption + pad), tiles, caption };
}

// "mats,props" / "all" -> stage names, kept in the registry's order; unknown names are returned separately.
export function pickStages(spec, all) {
  if (!spec || spec === 'all') return { stages: [...all], unknown: [] };
  const want = spec.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  return { stages: all.filter((s) => want.includes(s)), unknown: want.filter((s) => !all.includes(s)) };
}

// file-name safe form of a camera / stage id
export const safeName = (s) => String(s).replace(/[^a-z0-9_.-]+/gi, '_').slice(0, 60);

// Pair the images of two shot directories by relative path: { both, onlyA, onlyB }.
export function pairFiles(listA, listB) {
  const a = new Set(listA), b = new Set(listB);
  return { both: [...a].filter((f) => b.has(f)).sort(), onlyA: [...a].filter((f) => !b.has(f)).sort(), onlyB: [...b].filter((f) => !a.has(f)).sort() };
}
