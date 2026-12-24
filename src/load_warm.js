// Shader programs of a freshly built arena, handed to the driver before the rest of the first match is built
// (the weapons, the soldier, the post chain): renderer.compile only issues the compile and link, nothing waits
// for it, so the driver compiles while the page goes on building, and the first frame finds the programs ready
// instead of compiling them itself. Compiled for a render target, as the composer draws (linear output, no
// tone mapping). Draws nothing.
import * as THREE from 'three';

export function compileAsyncCapped(renderer, scene, camera, target, deadlineMs = 3000, targetScene) {
  if (!renderer || !scene || !camera) return Promise.resolve(false);
  const prev = renderer.getRenderTarget();
  let timer, restored = false;
  const restore = () => {
    if (restored) return;
    restored = true;
    if (target !== undefined) renderer.setRenderTarget(prev);
    try { renderer.getContext()?.flush?.(); } catch { /* headless / mock */ }
  };
  const run = async () => {
    try {
      if (target !== undefined) renderer.setRenderTarget(target);
      if (typeof renderer.compileAsync === 'function') {
        // r170 issues links synchronously, then polls KHR completion. Return
        // the target to its owner before yielding to another RAF or timer.
        const ready = targetScene ? renderer.compileAsync(scene, camera, targetScene) : renderer.compileAsync(scene, camera);
        restore();
        await ready;
      }
      else if (targetScene) renderer.compile(scene, camera, targetScene);
      else renderer.compile(scene, camera);
      return true;
    } catch {
      return false;
    } finally {
      restore();
    }
  };
  if (!(deadlineMs > 0)) return run();
  return Promise.race([
    run(),
    new Promise(resolve => { timer = setTimeout(() => resolve(false), deadlineMs); }),
  ]).finally(() => {
    if (timer !== undefined) clearTimeout(timer);
    restore();
  });
}

export function warmScene(renderer, scene, camera) {
  const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
  const prev = renderer.getRenderTarget();
  try {
    renderer.setRenderTarget(rt);
    renderer.compile(scene, camera);
  } catch { /* compiled again by the first frame */ }
  finally {
    renderer.setRenderTarget(prev);
    rt.dispose();
  }
  renderer.getContext().flush();
}

// The materials under root, counted by identity (what renderer.compile will prepare).
function materialSet(root) {
  const set = new Set();
  root.traverse((o) => {
    if (!(o.isMesh || o.isPoints || o.isLine || o.isSprite) || !o.material) return;
    if (Array.isArray(o.material)) { for (const m of o.material) if (m) set.add(m); }
    else set.add(o.material);
  });
  return set;
}

// Subtree roots whose materials number at most mats each: compiling them one slice at a time compiles the
// same set of materials as renderer.compile(scene, camera), with the scene's real lights/shadow state.
export function compileChunks(scene, mats = 8) {
  const out = [];
  const queue = [scene];
  while (queue.length) {
    const node = queue.shift();
    const set = materialSet(node);
    if (set.size === 0) continue;
    if (set.size <= mats || !node.children.length) { out.push(node); continue; }
    for (const c of node.children) queue.push(c);
  }
  return out;
}

// Chunked, non-blocking form of compileAsyncCapped(scene, camera) against target: issues the arena's
// program links a few milliseconds at a time on timers (as the loading screen's awaits let the timers run),
// then resolves when KHR_parallel_shader_compile reports every program ready. Resolves true when every
// chunk was issued and linked before deadlineMs, false otherwise (the caller's warmFrame compiles again).
// onProgress(0..1): half for the chunks issued, half for the chunks whose programs have linked.
export function prewarmChunks(renderer, scene, camera, target, { sliceMs = 8, mats = 8, deadlineMs = 5000, onProgress = null } = {}) {
  if (!renderer || !scene || !camera) return Promise.resolve(false);
  if (typeof renderer.compileAsync !== 'function') return compileAsyncCapped(renderer, scene, camera, target, deadlineMs);
  let chunks;
  try { chunks = compileChunks(scene, mats); } catch { return compileAsyncCapped(renderer, scene, camera, target, deadlineMs); }
  const prev = renderer.getRenderTarget();
  const waiters = [];
  let at = 0, linked = 0, timer = null, cap = null, settled = false;
  const tell = () => { if (onProgress && !settled) { try { onProgress((at + linked) / (2 * chunks.length)); } catch { /* listener guard */ } } };
  return new Promise((resolve) => {
    const stopAt = performance.now() + deadlineMs;
    const finish = (ok) => {
      if (settled) return;
      settled = true;
      if (timer !== null) clearTimeout(timer);
      if (cap !== null) clearTimeout(cap);
      try { renderer.setRenderTarget(prev); } catch { /* mock */ }
      resolve(ok);
    };
    // a stuck link never holds the loading screen past the deadline
    cap = setTimeout(() => finish(false), Math.max(0, deadlineMs));
    const issue = () => {
      try {
        const t0 = performance.now();
        renderer.setRenderTarget(target);
        do {
          const w = renderer.compileAsync(chunks[at++], camera, scene);
          if (w && typeof w.then === 'function') {
            waiters.push(w);
            w.then(() => { linked++; tell(); }, () => { /* reported by Promise.allSettled below, or ignored after the cap */ });
          } else linked++;
        } while (at < chunks.length && performance.now() - t0 < sliceMs);
        renderer.setRenderTarget(prev);
        return true;
      } catch { finish(false); return false; }
    };
    const step = () => {
      timer = null;
      if (performance.now() >= stopAt) { finish(false); return; }
      if (!issue()) return;
      tell();
      if (at < chunks.length) timer = setTimeout(step, 0);
      else {
        try { renderer.getContext()?.flush?.(); } catch { /* mock */ }
        Promise.allSettled(waiters).then((res) => finish(res.every((x) => x.status === 'fulfilled')), () => finish(false));
      }
    };
    if (!chunks.length) { finish(true); return; }
    step();
  });
}
