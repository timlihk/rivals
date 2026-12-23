// MSAA resolves of the world's rect only. three.js resolves a multisampled render target after every
// draw into it with one blitFramebuffer over the whole target (WebGLTextures.updateMultisampleRenderTarget). While
// the desktop world scale draws into the lower-left corner of the full-size scene target (src/world_rect.js), the
// texels outside that corner are never read, so a resolve of the whole target is wasted bandwidth: this narrows the
// blits that cover exactly the active target's full size to the rect, while a rect is set (post.js renderWorld).
// region ([x0, y0, x1, y1]) narrows them the same way to any rectangle: the first-person weapon
// pass draws only inside the weapon's rectangle (src/render_passes.js ViewmodelPass), so only that is resolved.
export function installRectResolve(gl) {
  if (!gl || typeof gl.blitFramebuffer !== 'function' || gl.__rectResolve) return gl?.__rectResolve || null;
  const blit = gl.blitFramebuffer.bind(gl);
  const st = { rect: null, region: null, full: null, narrowed: 0 };
  gl.blitFramebuffer = (sx0, sy0, sx1, sy1, dx0, dy0, dx1, dy1, mask, filter) => {
    const f = st.full, r = st.region || (st.rect && [0, 0, st.rect[0], st.rect[1]]);
    if (r && f && sx0 === 0 && sy0 === 0 && dx0 === 0 && dy0 === 0 && sx1 === f[0] && sy1 === f[1] && dx1 === f[0] && dy1 === f[1]) {
      st.narrowed++;
      return blit(r[0], r[1], r[2], r[3], r[0], r[1], r[2], r[3], mask, filter);
    }
    return blit(sx0, sy0, sx1, sy1, dx0, dy0, dx1, dy1, mask, filter);
  };
  gl.__rectResolve = st;
  return st;
}
