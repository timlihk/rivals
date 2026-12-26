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

// --dark=<map>:<spawn> (the tool's own proof that a dark spawn is caught): parses to { map, spawn } or null.
export function parseDark(v) {
  const m = /^([a-z0-9]+):([AB]\d+)$/.exec(String(v || ''));
  return m ? { map: m[1], spawn: m[2] } : null;
}

// Page side of --dark: a closed, unlit black box around the player's head, built with the classes of the
// scene's own objects (the page does not expose three; `type` names survive the build). Returns 'ok' or why it could not. DARK_OFF removes it.
export const PAGE_DARK_ON = `(() => { const g = __game, sc = g.scene;
  let mesh = null, basic = null;
  sc.traverse((o) => { const p = o.geometry && o.geometry.attributes && o.geometry.attributes.position;
    if (!mesh && o.type === 'Mesh' && o.geometry.type === 'BufferGeometry' && p && p.isBufferAttribute && !p.isInstancedBufferAttribute && p.array instanceof Float32Array) mesh = o;
    for (const m of [].concat(o.material || [])) if (m && m.type === 'MeshBasicMaterial' && !basic) basic = m; });
  if (!mesh || !basic) return 'no plain mesh or basic material to copy the classes from';
  const Mesh = mesh.constructor, Geo = mesh.geometry.constructor, Attr = mesh.geometry.attributes.position.constructor, Mat = basic.constructor;
  const s = 0.6, P = [], I = [];
  for (let i = 0; i < 8; i++) P.push(i & 1 ? s : -s, i & 2 ? s : -s, i & 4 ? s : -s);
  for (const [a, b, c, d] of [[0, 1, 3, 2], [4, 6, 7, 5], [0, 4, 5, 1], [2, 3, 7, 6], [0, 2, 6, 4], [1, 5, 7, 3]]) I.push(a, b, c, a, c, d);
  const geo = new Geo(); geo.setAttribute('position', new Attr(new Float32Array(P), 3)); geo.setIndex(I);
  const mat = new Mat({ color: 0x000000, side: 2, fog: false, toneMapped: false });
  const box = new Mesh(geo, mat); box.name = 'spawn-lit dark box'; box.frustumCulled = false; box.renderOrder = -1e4;
  const c = g.camera.getWorldPosition(g.camera.position.clone()); box.position.copy(c);
  sc.add(box); window.__litDark = box; return 'ok'; })()`;
export const PAGE_DARK_OFF = `(() => { const b = window.__litDark; if (b) { b.parent && b.parent.remove(b); b.geometry.dispose(); b.material.dispose(); window.__litDark = null; } return 1; })()`;
