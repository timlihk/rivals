// Sub-rectangle maths of the desktop world scale (src/post.js, src/upscale_pass.js, src/gtao_rect.js,
// src/air_volume.js, src/taa_pass.js). Every world target keeps its full (chain) size; below scale 1 the world and
// its passes draw into the lower-left w x h corner of their targets (viewport at the origin) and read it back with
// uv * k, clamped to the last texel centre. A level step only moves viewports and uniforms: nothing is allocated,
// nothing is compiled. Pure maths, no three.js here (tests: test/world_rect.test.mjs).

// The world's rect at scale s of a fw x fh chain: whole pixels, at least 1, the chain itself at 1.
export function worldRect(fw, fh, s) {
  const W = Math.max(1, Math.round(fw)), H = Math.max(1, Math.round(fh));
  if (!(s > 0) || s >= 1 - 1e-6) return [W, H];
  return [Math.max(1, Math.round(W * s)), Math.max(1, Math.round(H * s))];
}

// A target's rect at scale s, from the target's own (full) size.
export const rectOf = (target, s) => worldRect(target.width, target.height, s);

// A pass that runs at its own share of the world (GTAO at aoScale): round(rect * share), inside its target.
export function scaledRect([w, h], share, [tw, th]) {
  return [Math.max(1, Math.min(tw, Math.round(w * share))), Math.max(1, Math.min(th, Math.round(h * share)))];
}

// Half resolution of a rect, rounded up like the air pass's own targets (ceil(w / 2)).
export const halfRect = ([w, h]) => [Math.max(1, Math.ceil(w / 2)), Math.max(1, Math.ceil(h / 2))];

// uv scale of a w x h rect inside a tw x th texture, and the uv of its last texel centre (the clamp that keeps a
// filtered read from bleeding into the stale texels outside the rect).
export function rectUv([w, h], [tw, th]) {
  return { k: [w / tw, h / th], max: [(w - 0.5) / tw, (h - 0.5) / th] };
}
