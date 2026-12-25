// Photographed sky per map (Poly Haven HDRIs, see assets/CREDITS.md): a sky dome drawn from the
// 8K equirect, the sun light placed where the sun is in that photo with its measured colour and
// irradiance, image-based lighting rendered from the same dome, and fog matched to its horizon.
import * as THREE from 'three';
import { RENDER } from './config_render.js';
import { DAYLIGHT, cloudPlate, cloudDome } from './pier_sky.js';
import { CENTRAL_SKY } from './hk_sky.js';
import { PARK_SKY } from './oceanpark_sky.js';
import { NW_SUN, NW_LOOK } from './namwai_sky.js';
import { createEnvBaker } from './render_env.js';
import { photoTrim, trimLook, photoShadow } from './config_photo.js';

// sun: direct irradiance in scene units (the sky's brightness follows from the photo's measured
// sun/sky ratio). exposure: tone-mapping exposure. fogD: FogExp2 density. ground: albedo of what lies
// beyond the level below the horizon (used for the lower half of the image-based lighting).
// One grade for all maps ("same camera"): exposure is chosen so that a sunlit horizontal surface
// (sun * sin(elevation) + sky) lands at about the same display level everywhere, and `fill` lifts the
// image-based sky light where the photo's sky is very dark next to its sun (clear deep-blue skies), so
// shadows keep detail. wb / sat: white balance and saturation applied in the final post pass.
const ENV = {
  pier: { sun: 4.2, exposure: 0.62, fill: 1.35, fogD: 0.0026, ground: [0.08, 0.11, 0.12], wb: [1.01, 1, 0.98], sat: 1 },
  bridge: { sun: 3.0, exposure: 1.3, fill: 3.0, fogD: 0.0030, ground: [0.20, 0.21, 0.17], wb: [0.98, 1, 1.03], sat: 0.96 },
  port: { sky: 'pier', sun: 4.2, exposure: 0.62, fill: 1.3, fogD: 0.0019, ground: [0.10, 0.12, 0.13], wb: [1.0, 1, 0.99], sat: 1 },
  town: { sky: 'freight', sun: 4.3, exposure: 0.6, fill: 1.15, fogD: 0.0021, ground: [0.32, 0.30, 0.27], wb: [1.02, 1, 0.97], sat: 1.02 },
};
// Maps lit from a generated sky plate through the generic branch of apply() (Pier keeps its own branch).
const PROC_SKY = { hkcentral: CENTRAL_SKY, oceanpark: PARK_SKY };
// Maps lit by the shared cloud plate under their own sun and look: [towards the sun, look] (a map registers its own).
export const PLATE_LOOKS = { namwai: [NW_SUN, NW_LOOK] };
// Shadow frustum: the default box covers the 64 x 44 m duel maps; `fitShadow` grows it to a map's bounds.
const SHADOW_TRIM = photoShadow(); // gains on the two biases (src/config_photo.js)
const SHADOW = { half: [46, 40], near: 20, far: 190, dist: 95, normalBias: 0.03 * SHADOW_TRIM.normalBias, casterTop: 30, margin: 4 };
// (large maps: the box follows the camera, RENDER.shadow in config_render.js)
const SHADOW_BIAS = -0.00025 * SHADOW_TRIM.bias, SHADOW_BIAS_SPAN = 230;
const SKY_RADIUS = 4000;
const SKY_MAX_E = 0.996; // encoded values are x / (1 + x): 0.996 -> x = 249 (keeps the decode finite)
const ENV_MAX_E = 0.95; // caps the clipped sun disc in the IBL (the sun is the directional light)

const skyVS = [
  'varying vec3 vW;',
  'void main() {',
  '  vec4 w = modelMatrix * vec4(position, 1.0);',
  '  vW = w.xyz;',
  '  gl_Position = projectionMatrix * viewMatrix * w;',
  '}',
].join('\n');
// The visible dome is drawn after the opaque scenery at the far plane (depth == 1): depth-tested with
// LEQUAL it only passes where no geometry wrote a nearer depth, so the sky shader runs on background
// pixels only. The IBL dome keeps the real depth so its PMREM renders as before.
const skyFarVS = skyVS.replace('gl_Position = projectionMatrix * viewMatrix * w;', 'gl_Position = projectionMatrix * viewMatrix * w;\n  gl_Position.z = gl_Position.w;');

// Equirect lookup (u = atan(z, x) / 2pi + 0.5, v = 0 at elMin .. 1 at the zenith), decoding the
// Reinhard-encoded radiance written by tools/env-assets/skies.mjs. Gradients are taken from the
// seam-free branch of u so the wrap column does not drop to a coarse mip.
const skyFS = [
  'uniform sampler2D skyMap;',
  'uniform float elMin, scale, maxE;',
  'uniform vec3 below;',
  'varying vec3 vW;',
  'void main() {',
  '  vec3 d = normalize(vW - cameraPosition);',
  '  float el = asin(clamp(d.y, -1.0, 1.0));',
  '  float u = atan(d.z, d.x) * 0.15915494 + 0.5;',
  '  vec2 uv = vec2(u, clamp((el - elMin) / (1.5707963 - elMin), 0.0, 1.0));',
  '  vec2 dx = dFdx(uv), dy = dFdy(uv);',
  '  float u2 = fract(u + 0.5);',
  '  float dx2 = dFdx(u2), dy2 = dFdy(u2);',
  '  if (abs(dx2) < abs(dx.x)) dx.x = dx2;',
  '  if (abs(dy2) < abs(dy.x)) dy.x = dy2;',
  '  vec3 e = min(textureGrad(skyMap, uv, dx, dy).rgb, vec3(maxE));',
  '  vec3 L = e / (1.0 - e) * scale;',
  '  gl_FragColor = vec4(mix(L, below, smoothstep(0.0, -0.035, d.y)), 1.0);',
  '}',
].join('\n');

function makeDome(maxE, vs = skyVS) {
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      skyMap: { value: null }, elMin: { value: 0 }, scale: { value: 1 }, maxE: { value: maxE }, below: { value: new THREE.Color() },
    },
    vertexShader: vs, fragmentShader: skyFS, side: THREE.BackSide, depthWrite: false, fog: false,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(SKY_RADIUS, 64, 32), mat);
  dome.frustumCulled = false;
  dome.renderOrder = -10;
  dome.userData.noAO = true;
  return dome;
}

const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

// Sky texture at full size, or downscaled through a canvas for cheap presets / small GPUs.
function skyTexture(image, maxW, aniso) {
  let src = image;
  if (image.width > maxW) {
    const c = document.createElement('canvas');
    c.width = maxW; c.height = Math.round(image.height * (maxW / image.width));
    c.getContext('2d').drawImage(image, 0, 0, c.width, c.height);
    src = c;
  }
  const t = new THREE.Texture(src);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.ClampToEdgeWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = aniso;
  t.needsUpdate = true;
  return t;
}

// skies: { key: { image, data } } from assets_env.js (data = assets/sky/sky.json entry).
export function setupLighting(scene, renderer, skies, compactSky = false) {
  const sunDir = new THREE.Vector3(0.6, 0.6, -0.5).normalize();
  const sky = makeDome(SKY_MAX_E, skyFarVS);
  scene.add(sky);
  const envScene = new THREE.Scene();
  const envDome = makeDome(ENV_MAX_E);
  envScene.add(envDome);
  const photo = [sky.material, envDome.material];
  let radiancePlate;
  const envBaker = createEnvBaker(renderer); // releases its scratch target after each bake (render_env.js)
  const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const hwMax = renderer.capabilities.maxTextureSize;
  let skyMaxW = 8192, current = null, skyTex = null;
  const vm = { sun: null, hemi: null };

  const sun = new THREE.DirectionalLight(0xffffff, 4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096);
  const sc = sun.shadow.camera;
  sc.left = -SHADOW.half[0]; sc.right = SHADOW.half[0]; sc.top = SHADOW.half[1]; sc.bottom = -SHADOW.half[1]; sc.near = SHADOW.near; sc.far = SHADOW.far;
  sun.shadow.bias = SHADOW_BIAS;
  sun.shadow.normalBias = SHADOW.normalBias;
  sun.shadow.radius = 2.2;
  sun.target.position.set(0, 0, 0);
  scene.add(sun);
  scene.add(sun.target);
  scene.fog = new THREE.FogExp2(new THREE.Color(0.6, 0.65, 0.7), 0.003);
  scene.environmentIntensity = 1.0;

  // Orthographic shadow box around the play area as seen from the sun: receivers (0..10 m) set the
  // width and height, casters up to SHADOW.casterTop set the depth. Small maps keep the tuned default.
  const _ls = new THREE.Matrix4(), _p = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0), _o = new THREE.Vector3(), _f = new THREE.Vector3();
  // Light-space box of the receivers [c - half, c + half] x [0, 10] m (casters up to SHADOW.casterTop),
  // relative to the box centre c as seen from `from` (sun position minus c).
  const boxAround = (hx, hz, from, top = SHADOW.casterTop, reach = 0) => {
    _ls.lookAt(from, _o.set(0, 0, 0), _up).invert(); // world -> light rotation
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) for (const yy of [0, 10, top]) {
      _p.set(sx * hx, yy, sz * hz).sub(from).applyMatrix4(_ls);
      if (yy <= 10) { x0 = Math.min(x0, _p.x); x1 = Math.max(x1, _p.x); y0 = Math.min(y0, _p.y); y1 = Math.max(y1, _p.y); }
      z0 = Math.min(z0, -_p.z); z1 = Math.max(z1, -_p.z);
    }
    sc.left = x0; sc.right = x1; sc.bottom = y0; sc.top = y1;
    sc.near = Math.max(1, z0 - SHADOW.margin - reach); sc.far = z1 + SHADOW.margin;
    // wider texels need a proportionally larger normal offset to stay free of acne
    sun.shadow.normalBias = SHADOW.normalBias * Math.max(1, (x1 - x0) / (2 * SHADOW.half[0]));
    sc.updateProjectionMatrix();
  };
  // Large maps: a box of FOLLOW.half m around the camera (see follow), small maps: the tuned default.
  const follow = { on: false, half: 0, ahead: 0, dist: 0, cx: 0, cz: 0, rot: new THREE.Matrix4(), inv: new THREE.Matrix4() };
  // o (generated skies with a low sun): { reach: metres up-sun that still cast, casterTop };
  // a daylight table's shadowFit: { half: box half-size, ahead: metres the box leads the view, size: [w, h] of the map }
  const fitShadow = (bounds, o = null) => {
    const big = bounds && (bounds.maxX - bounds.minX > 2 * SHADOW.half[0] || bounds.maxZ - bounds.minZ > 2 * SHADOW.half[1]);
    follow.on = !!big; follow.ahead = (big && o?.ahead) || 0;
    sun.shadow.bias = SHADOW_BIAS;
    if (!big) {
      sun.position.copy(sunDir).multiplyScalar(SHADOW.dist); sun.target.position.set(0, 0, 0);
      sc.left = -SHADOW.half[0]; sc.right = SHADOW.half[0]; sc.top = SHADOW.half[1]; sc.bottom = -SHADOW.half[1];
      sc.near = SHADOW.near; sc.far = SHADOW.far; sun.shadow.normalBias = SHADOW.normalBias;
      sc.updateProjectionMatrix();
      return;
    }
    const h = o?.half || RENDER.shadow.followHalf;
    const top = o?.casterTop || SHADOW.casterTop, reach = o?.reach || 0;
    follow.half = h; follow.dist = h * 1.5 + top * 2 + reach;
    boxAround(h, h, _f.copy(sunDir).multiplyScalar(follow.dist), top, reach);
    if (reach) sun.shadow.bias = SHADOW_BIAS * Math.min(1, SHADOW_BIAS_SPAN / (sc.far - sc.near)); // same bias in metres over the longer box
    follow.inv.copy(_ls); follow.rot.copy(_ls).invert();
    api.followAt(bounds.minX * 0.5 + bounds.maxX * 0.5, bounds.minZ * 0.5 + bounds.maxZ * 0.5);
  };

  const bindSkyTexture = () => {
    const s = skies[current];
    if (skyTex) skyTex.dispose();
    skyTex = (typeof __KTX2_TRIAL__ !== 'undefined' && __KTX2_TRIAL__ && s.compressed) ||
      skyTexture(s.image, Math.min(skyMaxW, hwMax), aniso);
    sky.material.uniforms.skyMap.value = skyTex;
    envDome.material.uniforms.skyMap.value = skyTex;
  };

  let environmentTarget = null;
  function rebuildEnvironment() {
    const previous = environmentTarget;
    environmentTarget = envBaker.bake(envScene, 1, SKY_RADIUS * 1.5);
    if (!previous || scene.environment === previous.texture) scene.environment = environmentTarget.texture;
    previous?.dispose(); // dispose the framebuffer and depth attachment as well as the texture
  }

  // xyz: white balance, w: saturation; shared by reference with the post pass's grade uniform
  const grade = new THREE.Vector4(1, 1, 1, 1);
  const api = {
    sunDir, sun, sky, grade,
    refreshSky(key) {
      if (radiancePlate || key !== current) return false;
      bindSkyTexture();
      rebuildEnvironment();
      return environmentTarget.texture;
    },
    // A look's plate repainted after the map is built (The Peak's photographed sky, src/peak_real_sky.js):
    // `paint(renderer, target)` renders into the plate, `dome(vs, plate, cap)` makes the visible dome's material.
    // Returns the new environment map, or null when `name` is not the plate on show.
    domeVS: skyFarVS,
    repaintPlate(name, paint, dome) {
      if (!radiancePlate || current !== name + '-procedural') return null;
      paint(renderer, radiancePlate);
      const old = sky.material;
      sky.material = dome(skyFarVS, radiancePlate.texture, 64);
      if (sky.material.uniforms?.plate) sky.material.uniforms.plate.value = radiancePlate.texture;
      if (old !== photo[0]) old.dispose();
      rebuildEnvironment();
      return environmentTarget.texture;
    },
    update() { /* the photographed sky is static */ },
    follow,
    // Large maps: centre the sun's shadow box on (x, z), snapped to whole shadow texels in light space so
    // the shadow edges do not shimmer as the camera moves.
    followAt(x, z) {
      if (!follow.on) return;
      const size = sun.shadow.mapSize, texel = (sc.right - sc.left) / size.x;
      const texelY = size.x === size.y ? texel : (sc.top - sc.bottom) / size.y; // a map that is not square snaps each axis to its own texel
      _p.set(x, 0, z).applyMatrix4(follow.inv);
      _p.x = Math.round(_p.x / texel) * texel; _p.y = Math.round(_p.y / texelY) * texelY;
      _p.applyMatrix4(follow.rot);
      follow.cx = _p.x; follow.cz = _p.z;
      sun.target.position.copy(_p);
      sun.position.copy(sunDir).multiplyScalar(follow.dist).add(_p);
      sun.target.updateMatrixWorld();
    },
    // Lets the first-person weapon lights follow the map's sun colour and sky tint.
    linkViewmodel(vmSun, vmHemi) { vm.sun = vmSun; vm.hemi = vmHemi; },
    // Switch sun, sky, fog, exposure and image-based lighting to a map's photographed sky.
    // bounds (optional): fit the shadow frustum to the map's play area.
    applyLook(name, bounds, mapId) {
      // The daylight preset follows the playable map, independently of its environment key.
      const light = DAYLIGHT[mapId];
      if (api.daylight || light) sun.shadow.intensity = 1;
      api.harbour = name === 'pier';
      api.sightFog = api.harbour ? ENV.pier.fogD : null;
      api.daylight = light;
      api.mapId = mapId; // the camera layer's per-map exposure trim (src/config_camera.js MAP_EV)
      api.village = false; api.look = null; api.lookCfg = null; api.refitShadow = null; // set again below for a map with its own generated sky (Central, Nam Wai)
      // A distant depth-tested dome drawn after the opaque scenery only shades the gaps between buildings.
      sky.renderOrder = 10;
      if (light) {
        current = name + '-procedural';
        if (radiancePlate) radiancePlate.dispose();
        radiancePlate = cloudPlate(renderer, compactSky ? 1024 : 2048, light);
        if (sky.material !== photo[0]) { sky.material.dispose(); envDome.material.dispose(); }
        sky.material = cloudDome(skyFarVS, radiancePlate.texture, 64);
        envDome.material = cloudDome(skyVS, radiancePlate.texture, light.envCap || 3.5, light.envTint);
        sunDir.copy(light.dir); fitShadow(bounds, light.shadowFit || null);
        sun.color.fromArray(light.sun); sun.intensity = light.intensity;
        if (vm.sun) vm.sun.color.copy(sun.color);
        scene.fog.color.fromArray(light.fog); scene.fog.density = light.density;
        scene.environmentIntensity = light.fill;
        renderer.toneMappingExposure = light.exposure;
        grade.fromArray(light.grade);
        api.ground = light.ground; api.skyE = light.sky;
        if (vm.hemi) { vm.hemi.color.fromArray(light.hemi); vm.hemi.groundColor.fromArray(light.bounce); }
        rebuildEnvironment();
        scene.environment = environmentTarget.texture;
        return;
      }
      const proc = PROC_SKY[name];
      api.look = proc ? name : null;
      if (proc) { // same steps as the daylight branch, from the map's own table
        api.lookCfg = proc;
        current = 'pier-procedural';
        if (radiancePlate) radiancePlate.dispose();
        radiancePlate = proc.plate(renderer, compactSky ? 1024 : 2048);
        if (sky.material !== photo[0]) { sky.material.dispose(); envDome.material.dispose(); }
        sky.material = cloudDome(skyFarVS, radiancePlate.texture, 64);
        envDome.material = cloudDome(skyVS, radiancePlate.texture, 3.5);
        sunDir.copy(proc.sunDir); fitShadow(bounds, proc.shadow);
        api.refitShadow = () => fitShadow(bounds, proc.shadow); // a quality tier may shorten the reach
        sun.color.fromArray(proc.sunColor); sun.intensity = proc.sunIntensity;
        if (vm.sun) vm.sun.color.copy(sun.color);
        scene.fog.color.fromArray(proc.fogColor); scene.fog.density = proc.fogD;
        api.sightFog = proc.sightFog;
        scene.environmentIntensity = proc.envIntensity;
        renderer.toneMappingExposure = proc.exposure;
        grade.fromArray(proc.grade);
        api.ground = proc.ground; api.skyE = proc.skyE;
        if (vm.hemi) { vm.hemi.color.fromArray(proc.hemi); vm.hemi.groundColor.fromArray(proc.hemiGround); }
        rebuildEnvironment();
        scene.environment = environmentTarget.texture;
        return;
      }
      // Nam Wai and Hillside School: the shared cloud plate under the map's own sun and look.
      const [towards, k] = PLATE_LOOKS[name] || [];
      api.village = !!k;
      api.lookCfg = k || null;
      if (k) {
        current = name + '-procedural';
        if (radiancePlate) radiancePlate.dispose();
        // A look may bring its own plate (The Peak's hazy afternoon, src/peak_sky.js); the others keep the shared one.
        const size = compactSky ? 1024 : 2048;
        radiancePlate = k.plate ? k.plate(renderer, size, towards) : cloudPlate(renderer, size, { dir: towards, clouds: k.clouds, deck: k.deck });
        if (sky.material !== photo[0]) { sky.material.dispose(); envDome.material.dispose(); }
        sky.material = cloudDome(skyFarVS, radiancePlate.texture, 64);
        envDome.material = cloudDome(skyVS, radiancePlate.texture, 3.5);
        sunDir.copy(towards); fitShadow(bounds, k.shadow); sun.shadow.normalBias *= k.shadowBias; // low sun rakes the walls
        sun.color.setRGB(...k.sunColor); sun.intensity = k.sunIntensity;
        if (vm.sun) vm.sun.color.copy(sun.color);
        scene.fog.color.setRGB(...k.fog); scene.fog.density = k.fogDensity;
        api.sightFog = k.sightFog;
        scene.environmentIntensity = k.env;
        renderer.toneMappingExposure = k.exposure;
        grade.set(...k.grade);
        api.ground = k.ground; api.skyE = k.skyE;
        if (vm.hemi) { vm.hemi.color.setRGB(...k.hemi); vm.hemi.groundColor.setRGB(...k.hemiGround); }
        rebuildEnvironment();
        scene.environment = environmentTarget.texture;
        return;
      }
      if (radiancePlate) {
        sky.material.dispose(); envDome.material.dispose(); radiancePlate.dispose(); radiancePlate = null;
        [sky.material, envDome.material] = photo;
      }
      const p = ENV[name] || ENV.pier;
      // A map with no ENV entry of its own takes pier's grade; a sky key with no entry falls back to the
      // Kloofendal sky in assets/sky/freight.webp, the fallback photograph.
      const key = skies[p.sky || name] ? (p.sky || name) : 'freight', d = skies[key].data;
      if (current !== key) { current = key; bindSkyTexture(); }
      const S = p.sun / lum(d.sunE);
      const sunMax = Math.max(...d.sunE);
      sunDir.fromArray(d.sunDir).normalize();
      fitShadow(bounds);
      sun.color.setRGB(d.sunE[0] / sunMax, d.sunE[1] / sunMax, d.sunE[2] / sunMax);
      sun.intensity = sunMax * S;
      // ground radiance below the horizon: albedo / pi * (sun + sky irradiance)
      const sinEl = Math.max(0, sunDir.y);
      const g = p.ground.map((a, i) => (a / Math.PI) * (d.sunE[i] * sinEl + d.skyE[i]) * S);
      for (const dome of [sky, envDome]) {
        const u = dome.material.uniforms;
        u.elMin.value = THREE.MathUtils.degToRad(d.elMin);
        u.scale.value = S / d.k;
      }
      sky.material.uniforms.below.value.setRGB(d.horizon[0] * S, d.horizon[1] * S, d.horizon[2] * S);
      envDome.material.uniforms.below.value.setRGB(g[0], g[1], g[2]);
      scene.fog.color.setRGB(d.horizon[0] * S, d.horizon[1] * S, d.horizon[2] * S);
      scene.fog.density = p.fogD;
      renderer.toneMappingExposure = p.exposure * RENDER.post.exposureK; // per tone mapper (config_render.js)
      scene.environmentIntensity = p.fill;
      grade.set(p.wb[0], p.wb[1], p.wb[2], p.sat);
      api.ground = p.ground; // albedo of the map's ground, used by the indirect-light bake
      api.skyE = d.skyE; // sky irradiance colour of the photo (indirect-light tint)
      if (vm.sun) vm.sun.color.copy(sun.color);
      if (vm.hemi) {
        const zm = Math.max(...d.zenith);
        vm.hemi.color.setRGB(d.zenith[0] / zm, d.zenith[1] / zm, d.zenith[2] / zm);
        vm.hemi.groundColor.setRGB(p.ground[0], p.ground[1], p.ground[2]);
      }
      rebuildEnvironment();
      scene.environment = environmentTarget.texture;
    },
    // A map's look, then the photograph pass's trim of it (src/config_photo.js): the same four values on every map.
    apply(name, bounds, mapId) {
      api.applyLook(name, bounds, mapId);
      const t = trimLook({ sun: sun.intensity, sky: scene.environmentIntensity, exposure: renderer.toneMappingExposure, sat: grade.w }, photoTrim(mapId));
      sun.intensity = t.sun; scene.environmentIntensity = t.sky; renderer.toneMappingExposure = t.exposure; grade.w = t.sat;
    },
    setShadowSize(n, h = n) {
      if (sun.shadow.mapSize.x === n && sun.shadow.mapSize.y === h) return;
      sun.shadow.mapSize.set(n, h);
      if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
    },
    // Visible sky resolution: 8K wide on high presets, 4K on cheap ones (GPU memory on tablets).
    setSkyDetail(maxW) {
      if (maxW === skyMaxW) return;
      skyMaxW = maxW;
      if (current && !radiancePlate) bindSkyTexture();
    },
  };
  return api;
}
