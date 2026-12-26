// Materials for the weapons and first-person arms: hard-anodised aluminium, manganese phosphate, blued and
// brushed stainless steel, stippled polymer, oiled walnut, rubber, coated glass, gloves and camo sleeves.
// Gun materials are MeshPhysicalMaterial with one shared shader hook (weapon_shader.js): triplanar detail,
// per-vertex edge wear / finish pattern / baked AO, finish-specific surface (brushed, wood grain, blasted),
// oil smears and dust. Clearcoat where a real finish has a sealed or oiled top layer.
import * as THREE from 'three';
import { makeDetailTexture, makeCamoTextures, makeSmudgeTexture } from './weapon_textures.js';
import { gunHook } from './weapon_shader.js';

const srgb = (r, g, b) => new THREE.Color().setRGB(r, g, b, THREE.SRGBColorSpace);

// Energy glow: HDR emissive with a hot fresnel core and slow plasma bands flowing along the part (time from
// ENERGY_TIME, advanced by the view model). Clones keep the hook (material.clone() does not copy it, so
// the game's per-soldier clones get it re-applied in soldier_guns.js via userData.energy).
export const ENERGY_TIME = { value: 0 };
export function energy(mat) {
  mat.userData.energy = true;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uETime = ENERGY_TIME;
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vEP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvEP = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vEP; uniform float uETime;')
      .replace('#include <emissivemap_fragment>', [
        '#include <emissivemap_fragment>',
        'float eF = pow(1.0 - abs(dot(normal, normalize(vViewPosition))), 2.0);',
        'float eB = 0.5 + 0.5 * sin(vEP.z * 140.0 - uETime * 7.0 + sin(vEP.x * 90.0 + uETime * 3.0));',
        'totalEmissiveRadiance *= (0.7 + 0.45 * eB) * (1.0 + 0.9 * (1.0 - eF));',
      ].join('\n'));
  };
  mat.customProgramCacheKey = () => 'energy';
  return mat;
}

function gun(tex, color, rough, metal, o = {}, extra = {}) {
  return gunHook(new THREE.MeshPhysicalMaterial({ color, roughness: rough, metalness: metal, envMapIntensity: o.env ?? 1, ...extra }), tex, o);
}

export function makeModelMaterials(T) {
  const tex = { detail: makeDetailTexture(), smudge: makeSmudgeTexture() };
  const C = makeCamoTextures();
  const m = {};
  // aluminium receivers / handguards: matte Mil-Spec Type-III hard-anodised charcoal with bare-alloy edge wear
  m.anod = gun(tex, srgb(0.212, 0.215, 0.218), 0.50, 0.46, { wearCol: [0.60, 0.62, 0.64], wear: 0.7, scratch: 0.30, grain: 0.30, bump: 0.12, edge: 0.6, grime: 0.75, tri: 18, finish: 3, smear: 0.95, dustCol: [0.40, 0.38, 0.34], poly: 0, env: 1.2 });
  // manganese-phosphated steel (barrels, bolts, pins): grey-green-charcoal, matte, micro-grit blasted
  m.park = gun(tex, srgb(0.222, 0.229, 0.216), 0.64, 0.44, { wearCol: [0.62, 0.63, 0.63], wear: 0.7, scratch: 0.26, grain: 0.34, bump: 0.12, edge: 0.65, grime: 0.80, machine: 0.65, tri: 16, finish: 3, smear: 0.92, poly: 0, env: 1.2 });
  // blued steel (shotgun / sniper receivers, revolver internals): deep blue-black, brushed finish, shows prints
  m.blued = gun(tex, srgb(0.100, 0.118, 0.155), 0.30, 0.88, { wearCol: [0.64, 0.66, 0.69], wear: 0.86, scratch: 0.24, grain: 0.28, bump: 0.22, edge: 0.95, grime: 0.68, machine: 0.40, finish: 1, smear: 1.0, poly: 0, env: 1.2 });
  // brushed stainless (revolver, knife blade)
  m.stainless = gun(tex, srgb(0.63, 0.64, 0.63), 0.30, 1, { wearCol: [0.86, 0.86, 0.85], wear: 0.50, scratch: 0.28, grain: 0.28, bump: 0.18, tri: 14, machine: 0.35, grime: 0.46, finish: 1, smear: 0.95, poly: 0, env: 1.2 });
  // moulded polymer: black and flat dark earth, studded texture + parting lines + chalky scuffs
  m.polymer = gun(tex, srgb(0.146, 0.143, 0.138), 0.70, 0, { wearCol: [0.28, 0.275, 0.262], wear: 0.68, scratch: 0.22, grain: 0.22, bump: 0.08, edge: 0.75, grime: 0.78, wearMetal: 0, smear: 0.90, poly: 1.0, env: 1.05 });
  m.fde = gun(tex, srgb(0.36, 0.295, 0.21), 0.70, 0, { wearCol: [0.52, 0.45, 0.35], wear: 0.60, scratch: 0.20, grain: 0.20, bump: 0.08, edge: 0.70, grime: 0.78, wearMetal: 0, smear: 0.80, dustCol: [0.48, 0.44, 0.37], poly: 1.0, env: 1.05 });
  // painted steel (launchers, sci-fi housings): OD green / gunmetal enamel with a clear top coat
  m.odGreen = gun(tex, srgb(0.205, 0.225, 0.150), 0.66, 0.06, { wearCol: [0.46, 0.46, 0.42], wear: 0.90, scratch: 0.30, grain: 0.28, bump: 0.12, edge: 1.00, grime: 0.70, wearMetal: 0.75, smear: 0.70, cast: 1.0 },
    { clearcoat: 0.10, clearcoatRoughness: 0.45 });
  // oiled walnut: procedural grain down the stock, open pores, an oil sheen (clearcoat)
  m.wood = gun(tex, srgb(0.29, 0.175, 0.105), 0.48, 0, { wearCol: [0.46, 0.31, 0.20], wear: 0.50, scratch: 0.10, grain: 0.18, wearMetal: 0, finish: 2, finCol: [0.10, 0.052, 0.028], smear: 0.55, grime: 0.38 },
    { clearcoat: 0.48, clearcoatRoughness: 0.26 });
  m.leather = gun(tex, srgb(0.28, 0.17, 0.1), 0.6, 0, { wearCol: [0.42, 0.3, 0.2], wear: 0.6, scratch: 0.2, grain: 0.4, bump: 0.45, wearMetal: 0, smear: 0.4 },
    { sheen: 0.6, sheenRoughness: 0.5, sheenColor: srgb(0.5, 0.4, 0.32) });
  m.rubber = gun(tex, srgb(0.068, 0.067, 0.065), 0.88, 0, { wear: 0.15, wearCol: [0.14, 0.14, 0.135], scratch: 0.08, grain: 0.30, bump: 0.20, edge: 0.1, grime: 0.60, smear: 0.60, wearMetal: 0, poly: 0.6 });
  m.black = new THREE.MeshStandardMaterial({ color: 0x020202, roughness: 0.9, metalness: 0 });
  m.brass = gun(tex, srgb(0.78, 0.56, 0.27), 0.3, 1, { wearCol: [0.9, 0.72, 0.42], wear: 0.5, scratch: 0.2, grain: 0.2, smear: 0.6 });
  m.copper = gun(tex, srgb(0.72, 0.4, 0.24), 0.34, 1, { wearCol: [0.86, 0.56, 0.36], wear: 0.4, scratch: 0.2, grain: 0.3, tri: 30, smear: 0.4 });
  m.redShell = gun(tex, srgb(0.5, 0.06, 0.05), 0.48, 0, { wear: 0, scratch: 0.1, grain: 0.2, wearMetal: 0 }, { clearcoat: 0.3, clearcoatRoughness: 0.3 });
  // glass: red-dot window (multi-coated, mostly see-through) and coated scope lenses.
  // The coating colour is a thin-film mix of green (MgF2-like) and magenta/purple that shifts with
  // view angle and radial position, with a faint amber outer glint; the body deepens at the rim so the
  // lens reads as curved glass with depth instead of a flat tinted disc.
  const coat = { iridescence: 1, iridescenceIOR: 1.7, iridescenceThicknessRange: [240, 460] };
  const lensCoatVars = `varying vec2 windowXY; varying vec3 vCoatN; varying vec3 vCoatV;`;
  const lensCoatVertex = shader => shader
    .replace('#include <common>', '#include <common>\n' + lensCoatVars)
    .replace('#include <uv_vertex>', '#include <uv_vertex>\nwindowXY=uv*2.-1.;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCoatN=normalize(normalMatrix*normal); vCoatV=normalize(-(modelViewMatrix*vec4(position,1.0)).xyz);');
  const lensCoatFragment = shader => shader
    .replace('#include <common>', '#include <common>\n' + lensCoatVars)
    .replace('#include <color_fragment>', `#include <color_fragment>
        float lr = clamp(length(windowXY), 0.0, 1.0);
        float rim = smoothstep(.25, .95, lr);
        // The pane's own opacity (set each frame from the eye's angle to the optic, gun_light.js sightOpacity)
        // carries the view angle. A per-pixel facing term here read near zero on the pane and filled the whole
        // window with coating: a pale disc over the target. The coating now grows only toward the rim.
        float fres = clamp(pow(lr, 3.0) * 0.40, 0.0, 1.0);
        float coatMix = clamp(lr * 0.78 + fres * 0.90, 0.0, 1.0);
        vec3 coatCol = mix(vec3(0.055, 0.56, 0.38), vec3(0.10, 0.40, 0.54), smoothstep(0.30, 0.72, coatMix));
        coatCol = mix(coatCol, vec3(0.56, 0.22, 0.50), smoothstep(0.86, 1.0, coatMix) * 0.55);
        vec3 glass = mix(vec3(0.055, 0.14, 0.14), vec3(0.018, 0.030, 0.048), rim);
        float baseA = diffuseColor.a;
        diffuseColor.rgb = glass + coatCol * (0.26 + 0.80 * fres + 0.34 * rim);
        // Looked through (the eye on the optic's axis, baseA near its floor) the pane is clear glass: what is left of
        // the coating and of the mirrored sky sits in a thin band at the edge. Off the axis it is the coated pane.
        float through = 1.0 - smoothstep(0.08, 0.22, baseA);
        float band = smoothstep(0.80, 0.985, lr);
        float coated = clamp(baseA * (1.00 + rim * 1.6 + lr * lr * 0.85 + fres * 4.0), 0.0, 0.93);
        diffuseColor.a = mix(coated, baseA * 0.16 + band * 0.40, through);
        float coatK = mix(1.0, band, through);`)
    .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += coatK * coatCol * (0.022 + 0.44 * fres + 0.095 * rim + 0.032 * lr * lr) * (0.55 + 0.45 * baseA / 0.14);`)
    // The view-model sun stands behind the shooter, so a pane that faces the eye mirrored it over the whole
    // window: a white disc across the target. Coated glass returns well under one percent face-on; the glint
    // is kept for panes seen at an angle.
    .replace('#include <aomap_fragment>', `#include <aomap_fragment>
        reflectedLight.directSpecular *= 0.02 + 0.98 * smoothstep(0.2, 0.6, baseA);`);
  // seen from the shooter's side a sight window is clear glass with a faint tint: a strong reflection of the sky
  // behind the player turned it into a pale disc over the target
  m.lens = new THREE.MeshPhysicalMaterial({ color: 0x98bbdf, roughness: 0.03, metalness: 0, transparent: true, opacity: 0.09, depthWrite: false, envMapIntensity: 0.55, ...coat, iridescence: 0.35 });
  m.lens.onBeforeCompile = shader => {
    shader.vertexShader = lensCoatVertex(shader.vertexShader);
    shader.fragmentShader = lensCoatFragment(shader.fragmentShader);
  };
  m.lens.customProgramCacheKey = () => 'weapon-lens-coat';
  const scopeBase = new THREE.MeshPhysicalMaterial({ color: srgb(0.03, 0.09, 0.13), roughness: 0.025, metalness: 0.18, transparent: true, opacity: 0.88, envMapIntensity: 1.5, clearcoat: 1.0, clearcoatRoughness: 0.018, iridescence: 1, iridescenceIOR: 1.75, iridescenceThicknessRange: [220, 520] });
  const scopeCoat = mat => {
    mat.onBeforeCompile = shader => {
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vCoatN; varying vec3 vCoatV;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCoatN=normalize(normalMatrix*normal); vCoatV=normalize(-(modelViewMatrix*vec4(position,1.0)).xyz);');
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vCoatN; varying vec3 vCoatV;')
        .replace('#include <color_fragment>', `#include <color_fragment>
          float facing = clamp(dot(normalize(vCoatN), normalize(vCoatV)), 0.0, 1.0);
          float fres = pow(1.0 - facing, 2.2);
          vec3 coatCol = mix(vec3(0.07, 0.52, 0.38), vec3(0.54, 0.19, 0.51), smoothstep(0.15, 0.80, fres));
          coatCol = mix(coatCol, vec3(0.66, 0.42, 0.16), smoothstep(0.86, 1.0, fres) * 0.40);
          diffuseColor.rgb = mix(diffuseColor.rgb * 0.75, coatCol, clamp(fres * 1.25, 0.0, 0.90));`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          totalEmissiveRadiance += coatCol * (0.03 + 0.55 * fres);`);
    };
    mat.customProgramCacheKey = () => 'weapon-scope-coat';
    return mat;
  };
  m.scopeLens = scopeCoat(scopeBase);
  const scopeClone = m.scopeLens.clone.bind(m.scopeLens);
  m.scopeLens.clone = function () { return scopeCoat(scopeClone()); };
  m.dot = new THREE.MeshBasicMaterial({ color: new THREE.Color(6, 0.35, 0.2), toneMapped: false, fog: false });
  m.post = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 1.25, 0.25), toneMapped: false, fog: false });
  // energy weapons
  m.glowBlue = energy(new THREE.MeshStandardMaterial({ color: 0x040a18, emissive: new THREE.Color(0.35, 0.55, 1.0), emissiveIntensity: 4.5 }));
  m.glowTeal = energy(new THREE.MeshStandardMaterial({ color: 0x021410, emissive: new THREE.Color(0.12, 1.0, 0.62), emissiveIntensity: 4.5 }));
  m.olive = new THREE.MeshStandardMaterial({ map: T.paint.map, normalMap: T.paint.normalMap, roughnessMap: T.paint.orm, color: srgb(0.27, 0.31, 0.2), roughness: 1, metalness: 0 });
  // arms
  m.camo = new THREE.MeshStandardMaterial({ map: C.map, normalMap: C.normalMap, normalScale: new THREE.Vector2(0.7, 0.7), roughness: 0.93, metalness: 0 });
  m.glove = new THREE.MeshStandardMaterial({ vertexColors: true, map: C.glove, normalMap: C.normalMap, normalScale: new THREE.Vector2(0.45, 0.45), roughness: 0.78, metalness: 0 });
  // legacy names (other modules may still refer to them)
  m.gunDark = m.anod; m.gunSteel = m.park; m.fabric = m.camo;
  return m;
}
