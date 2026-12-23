// Counts-only audit. Include the VAO's active formats (not buffer identities),
// real draw call, render target format and fixed-function state. Never query
// driver state, or treat this signature as an exact Metal pipeline cache key.
export function auditLayouts(fm, wrap, gl) {
  const states = new WeakMap(), seen = new Set(), main = {};
  const results = fm.layouts = [];
  const empty = () => ({ pointers: [], divisors: [], enabled: [], key: null });
  const get = key => {
    if (!states.has(key)) states.set(key, empty());
    return states.get(key);
  };
  let vao = get(main);
  const after = (name, fn) => wrap(gl, name, (ctx, f, a) => {
    const result = f.apply(ctx, a);
    fn(a);
    return result;
  });
  after('bindVertexArray', a => { vao = get(a[0] || main); });
  for (const k of ['vertexAttribPointer', 'vertexAttribIPointer']) after(k, a => {
    vao.pointers[a[0]] = (k.endsWith('IPointer') ? 'I' : 'F') + Array.prototype.join.call(a, ',');
    vao.key = null;
  });
  after('vertexAttribDivisor', a => { vao.divisors[a[0]] = a[1]; vao.key = null; });
  function toggle(a, on) { vao.enabled[a[0]] = on; vao.key = null; }
  after('enableVertexAttribArray', a => toggle(a, true));
  after('disableVertexAttribArray', a => toggle(a, false));
  const caps = new Set();
  after('enable', a => caps.add(a[0]));
  after('disable', a => caps.delete(a[0]));
  const settings = {
    cullFace: '1029', frontFace: '2305', depthMask: 'true', depthFunc: '513',
    colorMask: 'true,true,true,true', blendEquation: '32774,32774', blendFunc: '1,0,1,0',
  };
  for (const k of Object.keys(settings)) after(k, a => {
    const args = Array.prototype.join.call(a, ',');
    settings[k] = k.startsWith('blend') ? args + ',' + args : args;
  });
  for (const k of ['blendEquation', 'blendFunc'])
    after(k + 'Separate', a => { settings[k] = Array.prototype.join.call(a, ','); });
  return (program, call, args, material, object, rt) => {
    if (fm.done || !program) return;
    if (vao.key === null) {
      const attrs = [];
      vao.enabled.forEach((on, i) => { if (on) attrs.push(vao.pointers[i] + '/' + (vao.divisors[i] || 0)); });
      vao.key = attrs.join(' ');
    }
    const target = rt ? [rt.texture.type, rt.texture.format, rt.texture.internalFormat, rt.samples,
      rt.depthBuffer, rt.stencilBuffer, rt.depthTexture?.type, rt.texture.colorSpace].join('/') : 'default';
    const state = [settings.colorMask, settings.depthMask, caps.has(gl.DEPTH_TEST) && settings.depthFunc,
      caps.has(gl.CULL_FACE) && settings.cullFace, settings.frontFace, caps.has(gl.SAMPLE_ALPHA_TO_COVERAGE),
      caps.has(gl.STENCIL_TEST), caps.has(gl.BLEND) && settings.blendEquation + '/' + settings.blendFunc].join('|');
    const mode = call + '/' + args[0] + (call.startsWith('drawElements') ? '/' + args[2] : '');
    const key = [program.id, mode, vao.key, target, state].join(':');
    if (seen.has(key)) return;
    seen.add(key);
    results.push({ at: fm.n, id: program.id, mode, attributes: vao.key, target, state,
      material: material?.name || material?.type, object: object?.name || object?.parent?.name || object?.type });
  };
}
