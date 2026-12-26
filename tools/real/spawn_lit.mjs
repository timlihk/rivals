// Pure parts of the lit-spawn check: how much of a picture is near black, and the verdict.
// A spawn's first view fails when more than `max` of its pixels are under `black` (0-255, Rec.709 luma of the
// displayed picture): the player would open on a screen that reads as switched off.
// dim: a spawn whose picture averages under this (0-255) is listed as dim without failing the run: lit, but only just.
export const SPAWN_LIT = Object.freeze({ black: 12, max: 0.4, dim: 40, stride: 4, holdMs: 2000 });

// rgba: Uint8 pixels (4 per pixel); every `stride`-th pixel is read. Returns the share 0..1 under `black`.
export function blackShare(rgba, black = SPAWN_LIT.black, stride = SPAWN_LIT.stride) {
  const step = 4 * Math.max(1, Math.floor(stride));
  let dark = 0, n = 0;
  for (let i = 0; i + 2 < rgba.length; i += step, n++) {
    if (0.2126 * rgba[i] + 0.7152 * rgba[i + 1] + 0.0722 * rgba[i + 2] < black) dark++;
  }
  return n ? dark / n : 1;
}

// rows: [{ map, spawn, share, mean }]. Returns { ok, failed: [rows over max], dim: [rows that pass but average under `dim`],
// worst: per map the highest share }.
export function verdict(rows, max = SPAWN_LIT.max, dimUnder = SPAWN_LIT.dim) {
  const failed = rows.filter((r) => !(r.share <= max));
  const dim = rows.filter((r) => r.share <= max && r.mean < dimUnder);
  const worst = {};
  for (const r of rows) if (!(worst[r.map]?.share >= r.share)) worst[r.map] = { spawn: r.spawn, share: r.share };
  return { ok: rows.length > 0 && failed.length === 0, failed, dim, worst };
}

// The page-side reading: draw one frame and read the canvas back in the same task (the drawing buffer is still
// whole), then count. Kept as source text so the tool can send it to the page; `blackShare` above is its mirror.
export const PAGE_SHARE = (black = SPAWN_LIT.black, stride = SPAWN_LIT.stride) => `(() => { const g = __game, r = g.renderer, gl = r.getContext();
  g.render(1 / 60);
  const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, px = new Uint8Array(w * h * 4);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px); r.resetState();
  let dark = 0, n = 0, sum = 0;
  for (let i = 0; i + 2 < px.length; i += ${4 * Math.max(1, Math.floor(stride))}, n++) { const y = 0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2]; sum += y; if (y < ${black}) dark++; }
  return JSON.stringify({ share: n ? dark / n : 1, mean: n ? sum / n : 0 }); })()`;
