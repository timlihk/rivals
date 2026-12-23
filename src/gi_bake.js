// GPU bake of the multi-bounce coloured directional indirect-light volume.
// One Pass-1 ray-march over the 2D probe atlas (row = z * ny + y, col = x) followed by optional Jacobi
// radiosity bounce passes (ping-pong MRTs, zero intermediate readbacks):
//   Slice A (rt1.0): sky visibility L1 (f0, f1) as in src/gi_math.js
//   Slice B (out.0): multi-bounce sun radiance L0 (rgb) + coarse sun visibility (a)
//   Slice C (out.1): normalized dominant sun-bounce direction rSun (rgb) + upper-hemisphere nearVis (a)
//   Slice D (out.2): multi-bounce sky-lit surface colour L0 (rgb) + vertical directionality (a)
// The four RGBA8 volumes are read back once at the end; their byte layout matches Data3DTexture.
import * as THREE from 'three';
import { unbindPixelPack } from './weapon_thumbs.js';
import { fibonacciSphere, basisWeights } from './gi_math.js';

const VS = 'in vec3 position; void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }';

const COMMON_GLSL = `
precision highp float; precision highp int; precision highp sampler3D;
uniform sampler3D occ;
uniform vec3 vOrigin, vInv; uniform float voxel;
uniform vec3 pOrigin; uniform vec2 pCell; uniform int pNx, pNy, pNz;
uniform float stepMin, stepGrow, albedoScale, enc0, skyEnc;

vec4 sampleVox(vec3 p) {
  vec3 uv = (p - vOrigin) * vInv;
  if (any(lessThan(uv, vec3(0.0))) || any(greaterThanEqual(uv, vec3(1.0)))) return vec4(0.0);
  return texture(occ, uv);
}
bool solid(vec3 p) { return sampleVox(p).a > 0.5; }
float march(vec3 o, vec3 d, float maxD, int n, out float tPrev) {
  float t = stepMin * 0.5; tPrev = 0.0;
  for (int s = 0; s < n; s++) {
    if (t > maxD) break;
    if (solid(o + d * t)) return t;
    tPrev = t;
    t += stepMin + stepGrow * t;
  }
  return -1.0;
}
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
// Relocate probes embedded in thin roofs/walls; test -Y before +Y so canopy probes move underneath, not above.
vec3 relocate(vec3 p) {
  if (!solid(p)) return p;
  for (int r = 1; r <= 2; r++) {
    float s = (r == 1 ? 0.6 : 1.15) * voxel;
    vec3 c[6] = vec3[6](vec3(0, -s, 0), vec3(s, 0, 0), vec3(-s, 0, 0), vec3(0, 0, s), vec3(0, 0, -s), vec3(0, s, 0));
    for (int i = 0; i < 6; i++) if (!solid(p + c[i])) return p + c[i];
  }
  return p;
}
vec3 hitNormal(vec3 p, vec3 d, float tp, float t) {
  vec3 ia = floor((p + d * tp - vOrigin) / voxel), ib = floor((p + d * t - vOrigin) / voxel);
  vec3 ch = step(0.5, abs(ib - ia)) * abs(d);
  return ch.x >= ch.y && ch.x >= ch.z ? vec3(-sign(d.x), 0, 0) : ch.y >= ch.z ? vec3(0, -sign(d.y), 0) : vec3(0, 0, -sign(d.z));
}
float lum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
`;

const fsPass1 = (rays, steps, sunSteps) => `${COMMON_GLSL}
uniform vec3 dirs[${rays}];
uniform vec3 sunDir;
uniform float maxDist, nearDist, blocked, downW;
layout(location = 0) out vec4 o0;
layout(location = 1) out vec4 o1;
layout(location = 2) out vec4 o2;
void main() {
  ivec2 px = ivec2(gl_FragCoord.xy);
  int k = px.y % pNy, j = px.y / pNy;
  vec3 p = relocate(pOrigin + (vec3(float(px.x), float(k), float(j)) + 0.5) * vec3(pCell.x, pCell.y, pCell.x));
  float a = hash(vec2(px)) * 6.2831853, ca = cos(a), sa = sin(a);
  float f0 = 0.0, nearSum = 0.0, nearDen = 0.0;
  vec3 f1 = vec3(0.0), b0 = vec3(0.0), b1 = vec3(0.0);
  for (int r = 0; r < ${rays}; r++) {
    vec3 d0 = dirs[r];
    vec3 d = vec3(d0.x * ca - d0.z * sa, d0.y, d0.x * sa + d0.z * ca);
    float w = d.y >= 0.0 ? 1.0 : downW;
    float tp;
    float t = march(p, d, maxDist, ${steps}, tp);
    float v = t < 0.0 ? 1.0 : blocked;
    f0 += w * v; f1 += w * v * d;
    if (d.y >= -0.15) {
      float nw = (t < 0.0 || t > nearDist) ? 1.0 : pow(clamp((t - 0.25) / max(nearDist - 0.25, 0.5), 0.0, 1.0), 1.4);
      float wNear = d.y > 0.25 ? 1.5 : 0.8;
      nearSum += nw * wNear;
      nearDen += wNear;
    }
    if (t > 0.0) {
      vec3 n = hitNormal(p, d, tp, t);
      float ndl = dot(n, sunDir);
      if (ndl > 0.0) {
        float ts;
        vec3 h = p + d * tp;
        if (march(h, sunDir, maxDist * 1.5, ${sunSteps}, ts) < 0.0) {
          vec3 hitAlb = sampleVox(p + d * t).rgb * albedoScale;
          vec3 L = hitAlb * (ndl * 0.31830989);
          b0 += L; b1 += lum(L) * d;
        }
      }
    }
  }
  float tsun;
  float sunVis = march(p, sunDir, maxDist * 1.5, ${sunSteps}, tsun) < 0.0 ? 1.0 : 0.0;
  float N = float(${rays});
  f0 /= N; f1 *= 3.0 / N; b0 /= N; b1 /= N;
  float nearVis = nearDen > 0.0 ? clamp(nearSum / nearDen, 0.0, 1.0) : 1.0;
  vec3 rSun = b1 / max(lum(b0), 1e-5);
  rSun /= max(1.0, length(rSun));
  o0 = vec4(f0, f1 / 3.0 + 0.5);
  o1 = vec4(min(b0 * enc0, vec3(1.0)), sunVis);
  o2 = vec4(rSun * 0.5 + 0.5, nearVis);
}`;

const fsBounce = (rays, steps) => `${COMMON_GLSL}
uniform vec3 dirs[${rays}];
uniform sampler2D tSky, tBaseB, tBaseC, tPrevB, tPrevC, tPrevD;
uniform vec2 giW;
uniform float bounceDist, passSeed, hasPrevSky;
layout(location = 0) out vec4 oB;
layout(location = 1) out vec4 oC;
layout(location = 2) out vec4 oD;

vec4 sampleAtlas3D(sampler2D tex, vec3 wpos) {
  vec3 f = (wpos - pOrigin) / vec3(pCell.x, pCell.y, pCell.x) - 0.5;
  float u = (clamp(f.x, 0.0, float(pNx - 1)) + 0.5) / float(pNx);
  float fy = clamp(f.y, 0.0, float(pNy - 1));
  float fz = clamp(f.z, 0.0, float(pNz - 1));
  float j0 = floor(fz);
  float j1 = min(j0 + 1.0, float(pNz - 1));
  float tz = fz - j0;
  float H = float(pNy * pNz);
  float v0 = (j0 * float(pNy) + fy + 0.5) / H;
  float v1 = (j1 * float(pNy) + fy + 0.5) / H;
  return mix(texture(tex, vec2(u, v0)), texture(tex, vec2(u, v1)), tz);
}
float giVisAt(vec4 a, vec3 n) {
  vec3 f1 = a.yzw * 3.0 - 1.5;
  return clamp((a.x + 0.6667 * dot(f1, n)) / max(giW.x + 0.6667 * giW.y * n.y, 1e-3), 0.0, 1.0);
}
float geomericsL1(vec3 rVec, vec3 n) {
  float r = min(1.0, length(rVec));
  if (r < 1e-4) return 1.0;
  float q = max(0.0, 0.5 * (1.0 + dot(rVec, n) / r));
  float p = 1.0 + 1.5 * r;
  float a = (1.0 - r) / (1.0 + r);
  return a + (1.0 - a) * (p + 1.0) * pow(q, p);
}
void main() {
  ivec2 px = ivec2(gl_FragCoord.xy);
  int k = px.y % pNy, j = px.y / pNy;
  vec3 p = relocate(pOrigin + (vec3(float(px.x), float(k), float(j)) + 0.5) * vec3(pCell.x, pCell.y, pCell.x));
  float a = hash(vec2(px) + passSeed) * 6.2831853, ca = cos(a), sa = sin(a);
  vec3 addSun0 = vec3(0.0), addSun1 = vec3(0.0), addSky0 = vec3(0.0);
  float addSky1Y = 0.0;
  float spBias = pCell.x * 0.45;
  for (int r = 0; r < ${rays}; r++) {
    vec3 d0 = dirs[r];
    vec3 d = vec3(d0.x * ca - d0.z * sa, d0.y, d0.x * sa + d0.z * ca);
    float tp;
    float t = march(p, d, bounceDist, ${steps}, tp);
    if (t > 0.0) {
      vec3 n = hitNormal(p, d, tp, t);
      vec3 hitAlb = sampleVox(p + d * t).rgb * albedoScale;
      vec3 sp = p + d * tp + n * spBias;
      float visH = giVisAt(sampleAtlas3D(tSky, sp), n);
      vec3 prevB = sampleAtlas3D(tPrevB, sp).rgb / enc0;
      vec3 prevR = sampleAtlas3D(tPrevC, sp).rgb * 2.0 - 1.0;
      vec3 Lsun = min(hitAlb * 1.15, vec3(0.92)) * prevB * geomericsL1(prevR, n);
      vec3 eSkyPrev = vec3(0.0);
      if (hasPrevSky > 0.5) {
        vec4 prevD = sampleAtlas3D(tPrevD, sp);
        float sdir = clamp(1.0 + 1.2 * (prevD.a * 2.0 - 1.0) * n.y, 0.25, 2.0);
        eSkyPrev = (prevD.rgb / skyEnc) * sdir;
      }
      vec3 Lsky = min(hitAlb * 1.15, vec3(0.92)) * (vec3(visH) + eSkyPrev);
      addSun0 += Lsun; addSun1 += lum(Lsun) * d;
      addSky0 += Lsky; addSky1Y += lum(Lsky) * d.y;
    }
  }
  float N = float(${rays});
  vec4 baseB = texelFetch(tBaseB, px, 0);
  vec4 baseC = texelFetch(tBaseC, px, 0);
  vec3 baseSun0 = baseB.rgb / enc0;
  vec3 baseR = baseC.rgb * 2.0 - 1.0;
  vec3 baseSun1 = baseR * lum(baseSun0);
  vec3 totSun0 = baseSun0 + addSun0 / N;
  vec3 totSun1 = baseSun1 + addSun1 / N;
  vec3 rSun = totSun1 / max(lum(totSun0), 1e-5);
  rSun /= max(1.0, length(rSun));
  vec3 totSky0 = addSky0 / N;
  float skyDirY = clamp(addSky1Y / max(N * lum(totSky0), 1e-5), -1.0, 1.0);
  oB = vec4(min(totSun0 * enc0, vec3(1.0)), baseB.a);
  oC = vec4(rSun * 0.5 + 0.5, baseC.a);
  oD = vec4(min(totSky0 * skyEnc, vec3(1.0)), skyDirY * 0.5 + 0.5);
}`;

// Number of march steps needed to cover maxD with steps stepMin + stepGrow * t.
export function marchSteps(maxD, stepMin, stepGrow) {
  let t = stepMin * 0.5, n = 0;
  while (t <= maxD && n < 400) { t += stepMin + stepGrow * t; n++; }
  return n + 1;
}

function voxelTexture(vg, voxRgba, albedo) {
  let buf = voxRgba;
  if (!buf) {
    const n = vg.nx * vg.ny * vg.nz;
    buf = new Uint8Array(n * 4);
    const r = Math.round(Math.min(1, Math.max(0, albedo[0])) * 255);
    const g = Math.round(Math.min(1, Math.max(0, albedo[1])) * 255);
    const b = Math.round(Math.min(1, Math.max(0, albedo[2])) * 255);
    for (let i = 0; i < n; i++) {
      const p = i * 4;
      buf[p] = r; buf[p + 1] = g; buf[p + 2] = b; buf[p + 3] = vg.occ[i];
    }
  }
  const t = new THREE.Data3DTexture(buf, vg.nx, vg.ny, vg.nz);
  t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType;
  t.minFilter = t.magFilter = THREE.NearestFilter;
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  return t;
}

const vec3List = (dirs) => {
  const n = dirs.length / 3;
  return Array.from({ length: n }, (_, i) => new THREE.Vector3(dirs[i * 3], dirs[i * 3 + 1], dirs[i * 3 + 2]));
};

function makeRT(W, H) {
  const rt = new THREE.WebGLRenderTarget(W, H, { count: 3, type: THREE.UnsignedByteType, depthBuffer: false, generateMipmaps: false });
  for (const t of rt.textures) {
    t.minFilter = t.magFilter = THREE.LinearFilter;
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  }
  return rt;
}

function renderBanded(renderer, rt, scene, cam, W, H) {
  const band = Math.max(1, Math.floor(49152 / W));
  for (let y = 0; y < H; y += band) {
    rt.scissor.set(0, y, W, Math.min(band, H - y));
    rt.scissorTest = true;
    renderer.setRenderTarget(rt);
    renderer.render(scene, cam);
  }
  rt.scissorTest = false;
}

// opts: { pgrid, vgrid, voxRgba, dirs (Float32Array), sunDir (Vector3), albedo [r,g,b], cfg (RENDER.gi) }
// Returns [Uint8Array x4] (RGBA8, nx * ny * nz texels each) or null when MRT read-back fails.
export function bakeVolume(renderer, opts) {
  const { pgrid: g, vgrid: v, dirs, cfg } = opts;
  const W = g.nx, H = g.ny * g.nz;
  if (W > renderer.capabilities.maxTextureSize || H > renderer.capabilities.maxTextureSize) return null;
  const bounces = Math.max(1, Math.min(3, cfg.bounces ?? 3));
  const rays1 = dirs.length / 3;
  const steps1 = marchSteps(cfg.maxDist, cfg.stepMin, cfg.stepGrow);
  const sunSteps = marchSteps(cfg.maxDist * 1.5, cfg.stepMin * 2, cfg.stepGrow * 1.5);
  const occ = voxelTexture(v, opts.voxRgba, opts.albedo || [0.3, 0.3, 0.3]);
  const enc0 = cfg.bounceEnc, skyEnc = cfg.skyEnc || 1.6;
  const albedoScale = opts.voxRgba ? (cfg.albedo ?? 1.0) : 1.0;

  const shared = {
    occ: { value: occ },
    vOrigin: { value: new THREE.Vector3(v.x0, v.y0, v.z0) },
    vInv: { value: new THREE.Vector3(1 / (v.nx * v.cell), 1 / (v.ny * v.cell), 1 / (v.nz * v.cell)) },
    voxel: { value: v.cell },
    pOrigin: { value: new THREE.Vector3(g.x0, g.y0, g.z0) },
    pCell: { value: new THREE.Vector2(g.cell, g.cellY) },
    pNx: { value: g.nx }, pNy: { value: g.ny }, pNz: { value: g.nz },
    stepMin: { value: cfg.stepMin }, stepGrow: { value: cfg.stepGrow },
    albedoScale: { value: albedoScale }, enc0: { value: enc0 }, skyEnc: { value: skyEnc },
  };

  const mat1 = new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3, vertexShader: VS, fragmentShader: fsPass1(rays1, steps1, sunSteps),
    depthTest: false, depthWrite: false,
    uniforms: {
      ...shared,
      dirs: { value: vec3List(dirs) },
      sunDir: { value: opts.sunDir.clone().normalize() },
      maxDist: { value: cfg.maxDist }, nearDist: { value: cfg.nearDist || 4.5 },
      blocked: { value: cfg.blockedVis }, downW: { value: cfg.downWeight },
    },
  });

  const rt1 = makeRT(W, H);
  let rtB1 = null, rtB2 = null, mat2 = null, mat3 = null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const quad = new THREE.Mesh(geo, mat1);
  quad.frustumCulled = false;
  const scene = new THREE.Scene(), cam = new THREE.Camera();
  scene.add(quad);

  const prev = renderer.getRenderTarget(), prevAuto = renderer.autoClear, prevShadow = renderer.shadowMap.autoUpdate;
  const gl = renderer.getContext();
  let out = null;
  try {
    renderer.autoClear = false;
    renderer.shadowMap.autoUpdate = false;
    renderBanded(renderer, rt1, scene, cam, W, H);

    let finalRT = null;
    if (bounces >= 2) {
      const bw = basisWeights(dirs, cfg.downWeight);
      const giW = new THREE.Vector2(bw.w0, bw.w1[1]);
      const bDist2 = cfg.bounceDist || 14;
      const bDist3 = bDist2;
      const rays2 = Math.max(12, cfg.bounceRays || 20);
      const steps2 = marchSteps(bDist2, cfg.stepMin * 1.25, cfg.stepGrow);
      const dirs2 = fibonacciSphere(rays2);

      rtB1 = makeRT(W, H);
      mat2 = new THREE.RawShaderMaterial({
        glslVersion: THREE.GLSL3, vertexShader: VS, fragmentShader: fsBounce(rays2, steps2),
        depthTest: false, depthWrite: false,
        uniforms: {
          ...shared,
          dirs: { value: vec3List(dirs2) },
          tSky: { value: rt1.textures[0] }, tBaseB: { value: rt1.textures[1] }, tBaseC: { value: rt1.textures[2] },
          tPrevB: { value: rt1.textures[1] }, tPrevC: { value: rt1.textures[2] }, tPrevD: { value: rt1.textures[0] },
          giW: { value: giW }, bounceDist: { value: bDist2 }, passSeed: { value: 17.3 }, hasPrevSky: { value: 0 },
        },
      });
      quad.material = mat2;
      renderBanded(renderer, rtB1, scene, cam, W, H);
      finalRT = rtB1;

      if (bounces >= 3) {
        const rays3 = Math.max(12, cfg.bounceRays3 || rays2);
        const steps3 = rays3 === rays2 ? steps2 : marchSteps(bDist3, cfg.stepMin * 1.25, cfg.stepGrow);
        const dirs3 = rays3 === rays2 ? dirs2 : fibonacciSphere(rays3);
        rtB2 = makeRT(W, H);
        mat3 = new THREE.RawShaderMaterial({
          glslVersion: THREE.GLSL3, vertexShader: VS, fragmentShader: fsBounce(rays3, steps3),
          depthTest: false, depthWrite: false,
          uniforms: {
            ...shared,
            dirs: { value: vec3List(dirs3) },
            tSky: { value: rt1.textures[0] }, tBaseB: { value: rt1.textures[1] }, tBaseC: { value: rt1.textures[2] },
            tPrevB: { value: rtB1.textures[0] }, tPrevC: { value: rtB1.textures[1] }, tPrevD: { value: rtB1.textures[2] },
            giW: { value: giW }, bounceDist: { value: bDist3 }, passSeed: { value: 43.9 }, hasPrevSky: { value: 1 },
          },
        });
        quad.material = mat3;
        renderBanded(renderer, rtB2, scene, cam, W, H);
        finalRT = rtB2;
      }
    }

    const readRT = (rt, att) => {
      renderer.setRenderTarget(rt);
      const buf = new Uint8Array(W * H * 4);
      gl.readBuffer(gl.COLOR_ATTACHMENT0 + att);
      gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, buf);
      return buf;
    };
    unbindPixelPack(renderer);
    const bufA = readRT(rt1, 0);
    let bufB, bufC, bufD;
    if (finalRT) {
      bufB = readRT(finalRT, 0);
      bufC = readRT(finalRT, 1);
      bufD = readRT(finalRT, 2);
    } else {
      bufB = readRT(rt1, 1);
      bufC = readRT(rt1, 2);
      bufD = new Uint8Array(W * H * 4);
      for (let i = 3; i < bufD.length; i += 4) bufD[i] = 128;
    }
    gl.readBuffer(gl.COLOR_ATTACHMENT0);
    if (gl.getError() === gl.NO_ERROR) out = [bufA, bufB, bufC, bufD];
  } catch (e) {
    out = null;
  } finally {
    renderer.setRenderTarget(prev);
    renderer.autoClear = prevAuto;
    renderer.shadowMap.autoUpdate = prevShadow;
    rt1.dispose();
    if (rtB1) rtB1.dispose();
    if (rtB2) rtB2.dispose();
    occ.dispose();
    mat1.dispose();
    if (mat2) mat2.dispose();
    if (mat3) mat3.dispose();
    geo.dispose();
  }
  return out;
}
