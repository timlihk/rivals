// GLSL of the world upscale (src/upscale_pass.js): an edge-adaptive upscale and a contrast-adaptive sharpen,
// written from AMD's published description of FidelityFX Super Resolution 1 (EASU + RCAS). Both run on the
// HDR world before the first-person weapon is drawn, so a reversible tone map (c / (1 + max(c))) brings the
// colour into [0, 1) first and undoes it at the end: the kernels' ringing limits assume display-like values.
//
// EASU, per output pixel:
//   footprint  12 low-resolution texels around the sample point, the 4x4 square without its corners:
//                    b c
//                  e f g h
//                  i j k l
//                    n o
//   direction  the luma gradient at the four inner texels (f g j k), bilinearly weighted: the edge direction
//              and how strongly the neighbourhood is an edge (len 0 .. 1)
//   kernel     a polynomial approximation of Lanczos-2, rotated along the edge and stretched across it by the
//              edge strength; the negative lobe shrinks on flat areas (lob)
//   dering     the result is clamped to the min / max of the four inner texels
// RCAS, per output pixel: a 5-tap cross; the sharpen lobe is the largest negative weight that keeps the result
// inside the cross's min / max (no clipping, no halo), scaled by the strength.
// Alpha is the scene's tag channel (distant-figure tag of src/soldier_aa.js, TAA tags): the nearest texel's.

export const UP_VERT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

const TONE = [
  'vec3 tm(vec3 c) { c = max(c, 0.0); return c / (1.0 + max(c.r, max(c.g, c.b))); }',
  'vec3 itm(vec3 c) { return c / max(1.0 - max(c.r, max(c.g, c.b)), 1.0 / 4096.0); }',
].join('\n');

export const EASU_FS = [
  'uniform sampler2D tLow; uniform vec2 uIn;',
  'varying vec2 vUv;',
  TONE,
  'ivec2 gMax;',
  'vec3 tap(ivec2 p) { return tm(texelFetch(tLow, clamp(p, ivec2(0), gMax), 0).rgb); }',
  'float lum(vec3 c) { return c.g + 0.5 * (c.r + c.b); }',
  // one inner texel's share of the direction and edge length (a = up, b = left, c = centre, d = right, e = down)
  'void setDir(inout vec2 dir, inout float len, float w, float a, float b, float c, float d, float e) {',
  '  float dc = d - c, cb = c - b; float lx = max(abs(dc), abs(cb)); lx = lx > 0.0 ? 1.0 / lx : 0.0;',
  '  float dx = d - b; dir.x += dx * w; lx = clamp(abs(dx) * lx, 0.0, 1.0); len += lx * lx * w;',
  '  float ec = e - c, ca = c - a; float ly = max(abs(ec), abs(ca)); ly = ly > 0.0 ? 1.0 / ly : 0.0;',
  '  float dy = e - a; dir.y += dy * w; ly = clamp(abs(dy) * ly, 0.0, 1.0); len += ly * ly * w;',
  '}',
  'void acc(inout vec3 ac, inout float aw, vec2 off, vec2 dir, vec2 len2, float lob, float clp, vec3 c) {',
  '  vec2 v = vec2(dot(off, dir), dot(off, vec2(-dir.y, dir.x))) * len2;',
  '  float d2 = min(dot(v, v), clp);',
  '  float wb = 0.4 * d2 - 1.0, wa = lob * d2 - 1.0; wb *= wb; wa *= wa;',
  '  wb = 1.5625 * wb - 0.5625;',
  '  float w = wb * wa; ac += c * w; aw += w;',
  '}',
  'void main() {',
  '  gMax = ivec2(uIn) - 1;',
  '  vec2 pp = vUv * uIn - 0.5; vec2 fp = floor(pp); vec2 f = pp - fp; ivec2 o = ivec2(fp);',
  '  vec3 cb = tap(o + ivec2(0, -1)), cc = tap(o + ivec2(1, -1));',
  '  vec3 ce = tap(o + ivec2(-1, 0)), cf = tap(o), cg = tap(o + ivec2(1, 0)), ch = tap(o + ivec2(2, 0));',
  '  vec3 ci = tap(o + ivec2(-1, 1)), cj = tap(o + ivec2(0, 1)), ck = tap(o + ivec2(1, 1)), cl = tap(o + ivec2(2, 1));',
  '  vec3 cn = tap(o + ivec2(0, 2)), co = tap(o + ivec2(1, 2));',
  '  float lb = lum(cb), lc = lum(cc), le = lum(ce), lf = lum(cf), lg = lum(cg), lh = lum(ch);',
  '  float li = lum(ci), lj = lum(cj), lk = lum(ck), ll = lum(cl), ln = lum(cn), lo = lum(co);',
  '  vec2 dir = vec2(0.0); float len = 0.0;',
  '  setDir(dir, len, (1.0 - f.x) * (1.0 - f.y), lb, le, lf, lg, lj);',
  '  setDir(dir, len, f.x * (1.0 - f.y), lc, lf, lg, lh, lk);',
  '  setDir(dir, len, (1.0 - f.x) * f.y, lf, li, lj, lk, ln);',
  '  setDir(dir, len, f.x * f.y, lg, lj, lk, ll, lo);',
  '  float dr = dot(dir, dir); bool zro = dr < 1.0 / 32768.0;',
  '  dir = zro ? vec2(1.0, 0.0) : dir * inversesqrt(dr);',
  '  len = len * 0.5; len *= len;',
  '  float stretch = dot(dir, dir) / max(abs(dir.x), abs(dir.y));',
  '  vec2 len2 = vec2(1.0 + (stretch - 1.0) * len, 1.0 - 0.5 * len);',
  '  float lob = 0.5 + ((1.0 / 4.0 - 0.04) - 0.5) * len; float clp = 1.0 / lob;',
  '  vec3 ac = vec3(0.0); float aw = 0.0;',
  '  acc(ac, aw, vec2(0.0, -1.0) - f, dir, len2, lob, clp, cb);',
  '  acc(ac, aw, vec2(1.0, -1.0) - f, dir, len2, lob, clp, cc);',
  '  acc(ac, aw, vec2(-1.0, 1.0) - f, dir, len2, lob, clp, ci);',
  '  acc(ac, aw, vec2(0.0, 1.0) - f, dir, len2, lob, clp, cj);',
  '  acc(ac, aw, vec2(0.0, 0.0) - f, dir, len2, lob, clp, cf);',
  '  acc(ac, aw, vec2(-1.0, 0.0) - f, dir, len2, lob, clp, ce);',
  '  acc(ac, aw, vec2(1.0, 1.0) - f, dir, len2, lob, clp, ck);',
  '  acc(ac, aw, vec2(2.0, 1.0) - f, dir, len2, lob, clp, cl);',
  '  acc(ac, aw, vec2(2.0, 0.0) - f, dir, len2, lob, clp, ch);',
  '  acc(ac, aw, vec2(1.0, 0.0) - f, dir, len2, lob, clp, cg);',
  '  acc(ac, aw, vec2(1.0, 2.0) - f, dir, len2, lob, clp, co);',
  '  acc(ac, aw, vec2(0.0, 2.0) - f, dir, len2, lob, clp, cn);',
  '  vec3 mn = min(min(cf, cg), min(cj, ck)), mx = max(max(cf, cg), max(cj, ck));',
  '  vec3 c = clamp(ac / max(aw, 1e-5), mn, mx);',
  '  float a = texelFetch(tLow, clamp(ivec2(floor(pp + 0.5)), ivec2(0), gMax), 0).a;',
  '  gl_FragColor = vec4(c, a);', // still tone-mapped: the sharpen pass reads it and undoes the tone map
  '}',
].join('\n');

// Catmull-Rom (bicubic, 16 taps folded into 9 bilinear-free fetches here as plain texel fetches): the alternative
// kernel, shift-invariant (no per-pixel edge analysis), for the A/B against EASU.
export const CR_FS = [
  'uniform sampler2D tLow; uniform vec2 uIn;',
  'varying vec2 vUv;',
  TONE,
  'ivec2 gMax;',
  'vec3 tap(ivec2 p) { return tm(texelFetch(tLow, clamp(p, ivec2(0), gMax), 0).rgb); }',
  'vec4 cr(float t) { float t2 = t * t, t3 = t2 * t;',
  '  return vec4(-0.5 * t3 + t2 - 0.5 * t, 1.5 * t3 - 2.5 * t2 + 1.0, -1.5 * t3 + 2.0 * t2 + 0.5 * t, 0.5 * t3 - 0.5 * t2); }',
  'void main() {',
  '  gMax = ivec2(uIn) - 1;',
  '  vec2 pp = vUv * uIn - 0.5; vec2 fp = floor(pp); vec2 f = pp - fp; ivec2 o = ivec2(fp);',
  '  vec4 wx = cr(f.x), wy = cr(f.y); vec3 c = vec3(0.0);',
  '  vec3 mn = vec3(1.0), mx = vec3(0.0);',
  '  for (int j = 0; j < 4; j++) { vec3 r = vec3(0.0);',
  '    for (int i = 0; i < 4; i++) { vec3 t = tap(o + ivec2(i - 1, j - 1)); r += t * wx[i];',
  '      if (i >= 1 && i <= 2 && j >= 1 && j <= 2) { mn = min(mn, t); mx = max(mx, t); } }',
  '    c += r * wy[j]; }',
  '  c = clamp(c, mn, mx);',
  '  float a = texelFetch(tLow, clamp(ivec2(floor(pp + 0.5)), ivec2(0), gMax), 0).a;',
  '  gl_FragColor = vec4(c, a);',
  '}',
].join('\n');

// uSharp: exp2(-stops); 0 copies the upscaled frame through (no sharpen) and only undoes the tone map.
export const RCAS_FS = [
  'uniform sampler2D tUp; uniform float uSharp, uNz, uFig; uniform vec2 uEdge;',
  'varying vec2 vUv;',
  TONE,
  'void main() {',
  '  ivec2 p = ivec2(gl_FragCoord.xy); ivec2 m = textureSize(tUp, 0) - 1;',
  '  vec4 e4 = texelFetch(tUp, p, 0); vec3 e = e4.rgb;',
  '  if (uSharp <= 0.0 && uFig <= 0.0) { gl_FragColor = vec4(itm(e), e4.a); return; }',
  '  vec3 b = texelFetch(tUp, clamp(p + ivec2(0, -1), ivec2(0), m), 0).rgb;',
  '  vec3 d = texelFetch(tUp, clamp(p + ivec2(-1, 0), ivec2(0), m), 0).rgb;',
  '  vec3 f = texelFetch(tUp, clamp(p + ivec2(1, 0), ivec2(0), m), 0).rgb;',
  '  vec3 h = texelFetch(tUp, clamp(p + ivec2(0, 1), ivec2(0), m), 0).rgb;',
  '  vec3 mn4 = min(min(b, d), min(f, h)), mx4 = max(max(b, d), max(f, h));',
  '  vec3 hitMin = min(mn4, e) / (4.0 * mx4 + 1e-5);',
  '  vec3 hitMax = (1.0 - max(mx4, e)) / (4.0 * mn4 - 4.0 - 1e-5);',
  '  vec3 lobeC = max(-hitMin, hitMax);',
  // soldier pixels (negative scene alpha: the distant-figure tag of src/soldier_aa.js, or the TAA figure tag)
  // take their own strength uFig and skip the edge limiter: their outline is what makes them readable
  '  bool fig = uFig > 0.0 && e4.a < 0.0;',
  '  float lobe = max(-(0.25 - 1.0 / 16.0), min(max(lobeC.r, max(lobeC.g, lobeC.b)), 0.0)) * (fig ? uFig : uSharp);',
  // noise damping (uNz 1): an isolated luma spike (texture grain) is sharpened half as much as an edge
  '  if (uNz > 0.0) {',
  '    float bl = b.g + 0.5 * (b.r + b.b), dl = d.g + 0.5 * (d.r + d.b), el = e.g + 0.5 * (e.r + e.b);',
  '    float fl = f.g + 0.5 * (f.r + f.b), hl = h.g + 0.5 * (h.r + h.b);',
  '    float rng = max(max(max(bl, dl), max(el, fl)), hl) - min(min(min(bl, dl), min(el, fl)), hl);',
  '    float nz = clamp(abs(0.25 * (bl + dl + fl + hl) - el) / max(rng, 1e-4), 0.0, 1.0);',
  '    lobe *= 1.0 - 0.5 * nz;',
  '  }',
  // edge limiter (uEdge = lo, hi > 0): the sharpen fades out where the cross's luma range says a geometric edge
  // (a stair-step that crawls when the camera moves); low-contrast texture keeps it
  '  if (uEdge.y > 0.0 && !fig) {',
  '    vec3 W3 = vec3(0.2126, 0.7152, 0.0722);',
  '    float r5 = max(max(max(dot(b, W3), dot(d, W3)), max(dot(e, W3), dot(f, W3))), dot(h, W3))',
  '      - min(min(min(dot(b, W3), dot(d, W3)), min(dot(e, W3), dot(f, W3))), dot(h, W3));',
  '    lobe *= 1.0 - smoothstep(uEdge.x, uEdge.y, r5);',
  '  }',
  '  vec3 c = (lobe * (b + d + f + h) + e) / (4.0 * lobe + 1.0);',
  '  gl_FragColor = vec4(itm(clamp(c, 0.0, 0.9998)), e4.a);',
  '}',
].join('\n');

// Edge anti-alias of the low-resolution world before EASU (uAA = contrast floor, relative contrast, edge blend):
// FXAA's local part without the edge-end search. Where a pixel's 4-neighbour luma range is an edge, it is blended
// towards the neighbour across the edge by the larger of the sub-pixel aliasing measure and uAA.z. Stair-steps
// that the upscale would otherwise enlarge (and that crawl in a pan) are softened at their source; flat texture is
// below the contrast floor and passes untouched. Tone-mapped in, linear out.
export const AA_FS = [
  'uniform sampler2D tLow; uniform vec3 uAA;',
  'varying vec2 vUv;',
  TONE,
  'ivec2 gMax;',
  'vec3 tap(ivec2 p) { return tm(texelFetch(tLow, clamp(p, ivec2(0), gMax), 0).rgb); }',
  'float L(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }',
  'void main() {',
  '  ivec2 p = ivec2(gl_FragCoord.xy); gMax = textureSize(tLow, 0) - 1;',
  '  vec4 c4 = texelFetch(tLow, p, 0); vec3 c = tm(c4.rgb);',
  '  vec3 n = tap(p + ivec2(0, -1)), s = tap(p + ivec2(0, 1)), w = tap(p + ivec2(-1, 0)), e = tap(p + ivec2(1, 0));',
  '  float lc = L(c), ln = L(n), ls = L(s), lw = L(w), le = L(e);',
  '  float mn = min(lc, min(min(ln, ls), min(lw, le))), mx = max(lc, max(max(ln, ls), max(lw, le)));',
  '  float range = mx - mn;',
  '  if (range < max(uAA.x, mx * uAA.y)) { gl_FragColor = c4; return; }',
  '  float lnw = L(tap(p + ivec2(-1, -1))), lne = L(tap(p + ivec2(1, -1))), lsw = L(tap(p + ivec2(-1, 1))), lse = L(tap(p + ivec2(1, 1)));',
  '  float avg = (2.0 * (ln + ls + lw + le) + lnw + lne + lsw + lse) / 12.0;',
  '  float sub = clamp(abs(avg - lc) / range, 0.0, 1.0); sub = smoothstep(0.0, 1.0, sub); sub = sub * sub * 0.75;',
  '  float hz = abs(lnw + lsw - 2.0 * lw) + 2.0 * abs(ln + ls - 2.0 * lc) + abs(lne + lse - 2.0 * le);',
  '  float vt = abs(lnw + lne - 2.0 * ln) + 2.0 * abs(lw + le - 2.0 * lc) + abs(lsw + lse - 2.0 * ls);',
  '  bool horz = hz >= vt;', // a horizontal edge: blend with the pixel above or below
  '  vec3 o; if (horz) o = abs(ln - lc) >= abs(ls - lc) ? n : s; else o = abs(lw - lc) >= abs(le - lc) ? w : e;',
  '  c = mix(c, o, 0.5 * max(sub, uAA.z));',
  '  gl_FragColor = vec4(itm(c), c4.a);',
  '}',
].join('\n');
