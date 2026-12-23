// Installed in the page before three creates its context. Count uploads even between RAFs.
// Byte counts describe payload, not driver padding, compression, mip generation or residency.
export function installCounters(fm, now, layouts) {
  const gl = fm.gl, P = WebGL2RenderingContext.prototype;
  const shaders = new WeakMap(), names = new WeakMap(), links = new WeakMap(), drawn = new WeakSet();
  let current, material, object, serial = 0;
  const label = m => m && (m.name || m.type);
  const wrap = (p, k, fn) => {
    const f = p?.[k];
    if (typeof f === 'function') p[k] = function () { return fn(this, f, arguments); };
  };
  const audit = layouts?.(fm, wrap, P);
  fm.attach = renderer => {
    wrap(renderer, 'renderBufferDirect', (r, f, args) => {
      material = args[3]; object = args[4];
      try { return f.apply(r, args); } finally { material = object = null; }
    });
  };
  wrap(P, 'shaderSource', (ctx, f, a) => {
    shaders.set(a[0], a[1].match(/#define SHADER_NAME (\S+)/)?.[1]);
    return f.apply(ctx, a);
  });
  wrap(P, 'attachShader', (ctx, f, a) => {
    if (shaders.get(a[1])) names.set(a[0], shaders.get(a[1]));
    return f.apply(ctx, a);
  });
  wrap(P, 'linkProgram', (ctx, f, a) => {
    const rec = { id: ++serial, at: fm.n, material: label(material) || names.get(a[0]), shader: names.get(a[0]) };
    links.set(a[0], rec);
    fm.progs.push(rec);
    gl.links++;
    const t = now();
    try { return f.apply(ctx, a); } finally { gl.shader += now() - t; }
  });
  wrap(P, 'getProgramParameter', (ctx, f, a) => {
    const t = now();
    const out = f.apply(ctx, a);
    gl.shader += now() - t;
    gl.params++;
    if (a[1] === ctx.LINK_STATUS && links.has(a[0])) links.get(a[0]).linked = out;
    return out;
  });
  wrap(P, 'useProgram', (ctx, f, a) => { current = a[0]; return f.apply(ctx, a); });
  for (const k of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) {
    wrap(P, k, (ctx, f, a) => {
      gl.calls++;
      if (audit && current) audit(links.get(current), k, a, material, object, window.__game?.renderer?.getRenderTarget());
      if (current && !drawn.has(current)) {
        drawn.add(current);
        const rec = links.get(current);
        if (rec) {
          rec.firstDraw = fm.n;
          rec.drawMaterial = label(material);
          rec.layout = Object.keys(object?.geometry?.attributes || {});
          rec.parents = [];
          for (let p = object; p; p = p.parent) rec.parents.push(p.name || p.type);
          rec.target = window.__game?.renderer?.getRenderTarget()?.texture?.name || 'default or unnamed';
          const info = window.__game?.renderer?.info?.programs?.find(p => p.program === current);
          rec.key = info?.cacheKey;
        }
      }
      return f.apply(ctx, a);
    });
  }
  function payload(data, offset, count) {
    if (typeof data === 'number') return data;
    const unit = data?.BYTES_PER_ELEMENT || 1;
    return count ? count * unit : Math.max(0, (data?.byteLength || 0) - (offset || 0) * unit);
  }
  const buffers = new WeakMap(), bound = new Map();
  wrap(P, 'bindBuffer', (ctx, f, a) => { bound.set(a[0], a[1]); return f.apply(ctx, a); });
  wrap(P, 'deleteBuffer', (ctx, f, a) => {
    fm.buffers -= buffers.get(a[0]) || 0;
    buffers.delete(a[0]);
    return f.apply(ctx, a);
  });
  function textureBytes(c, a, sub, compressed, volume) {
    const i = sub ? volume ? 5 : 4 : 3;
    if (compressed) {
      const j = i + (volume ? 4 : 3);
      return payload(a[j], a[j + 1], a[j + 2]);
    }
    const short = !volume && a.length === (sub ? 7 : 6);
    const j = short ? i : i + (volume ? 3 : 2) + (sub ? 0 : 1);
    const fmt = a[j], type = a[j + 1], data = a[j + 2];
    if (data == null) return 0;
    const px = short ? data.width * data.height : a[i] * a[i + 1] * (volume ? a[i + 2] : 1);
    const n = fmt === c.RGBA || fmt === c.RGBA_INTEGER ? 4 : fmt === c.RGB || fmt === c.RGB_INTEGER ? 3
      : fmt === c.RG || fmt === c.RG_INTEGER || fmt === c.LUMINANCE_ALPHA ? 2 : 1;
    const bytes = type === c.UNSIGNED_BYTE || type === c.BYTE ? n
      : type === c.FLOAT || type === c.INT || type === c.UNSIGNED_INT ? n * 4
      : type === c.HALF_FLOAT || type === c.SHORT || type === c.UNSIGNED_SHORT ? n * 2
      : type === c.UNSIGNED_SHORT_4_4_4_4 || type === c.UNSIGNED_SHORT_5_5_5_1 || type === c.UNSIGNED_SHORT_5_6_5 ? 2 : 4;
    return px * bytes || 0;
  }
  for (const k of ['texImage2D', 'texSubImage2D', 'compressedTexImage2D', 'compressedTexSubImage2D',
    'texImage3D', 'texSubImage3D', 'compressedTexImage3D', 'compressedTexSubImage3D']) {
    const sub = k.includes('Sub'), compressed = k.startsWith('compressed'), volume = k.endsWith('3D');
    wrap(P, k, (ctx, f, a) => {
      gl[k]++;
      gl.texBytes += textureBytes(ctx, a, sub, compressed, volume);
      const t = now();
      try { return f.apply(ctx, a); } finally { gl.tex += now() - t; }
    });
  }
  for (const k of ['bufferData', 'bufferSubData']) wrap(P, k, (ctx, f, a) => {
    const full = k === 'bufferData', size = payload(a[full ? 1 : 2], a[3], a[4]);
    gl[k]++; gl.bufBytes += size;
    const b = bound.get(a[0]);
    if (full && b) {
      fm.buffers += size - (buffers.get(b) || 0);
      buffers.set(b, size);
    }
    const t = now();
    try { return f.apply(ctx, a); } finally { gl.buf += now() - t; }
  });
  for (const k of ['readPixels', 'getBufferSubData', 'clientWaitSync', 'createFramebuffer', 'texStorage2D', 'texStorage3D']) {
    wrap(P, k, (ctx, f, a) => {
      gl[k]++;
      if ((k === 'readPixels' && typeof a[6] !== 'number') || k === 'getBufferSubData' ||
          (k === 'clientWaitSync' && a[2] > 0)) gl.syncReads++;
      const t = now();
      try { return f.apply(ctx, a); } finally { gl[k + 'Ms'] += now() - t; }
    });
  }
  const AC = window.BaseAudioContext?.prototype;
  for (const k of Object.getOwnPropertyNames(AC || {})) {
    if (!k.startsWith('create') || k === 'createBuffer' || k === 'createPeriodicWave') continue;
    wrap(AC, k, (ctx, f, a) => {
      gl.nodes++;
      const t = now();
      try { return f.apply(ctx, a); } finally { gl.audio += now() - t; }
    });
  }
  for (const [p, k] of [[AC, 'decodeAudioData'], [HTMLImageElement.prototype, 'decode'], [window, 'createImageBitmap']]) {
    wrap(p, k, (ctx, f, a) => {
      gl[k]++;
      const r = f.apply(ctx, a);
      r?.then(() => gl[k + 'Done']++, () => gl.decodeErrors++);
      return r;
    });
  }
}

export const counters = [
  'shader', 'links', 'params', 'calls', 'tex', 'texBytes', 'buf', 'bufBytes', 'bufferData', 'bufferSubData',
  'texImage2D', 'texSubImage2D', 'compressedTexImage2D', 'compressedTexSubImage2D',
  'texImage3D', 'texSubImage3D', 'compressedTexImage3D', 'compressedTexSubImage3D',
  'audio', 'nodes', 'decodeErrors', 'syncReads',
  ...['decodeAudioData', 'decode', 'createImageBitmap'].flatMap(k => [k, k + 'Done']),
  ...['readPixels', 'getBufferSubData', 'clientWaitSync', 'createFramebuffer', 'texStorage2D', 'texStorage3D'].flatMap(k => [k, k + 'Ms']),
];
