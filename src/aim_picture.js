import { barrelHeatUniform } from './barrel_heat.js';
import { installScopeGrade } from './scope_overlay_shaders.js';
import { ScopeOverlay } from './scope_overlay.js';
import { SCOPE_CFG } from './scope_overlay_math.js';
import { reticleSpec, addHoldMarks } from './reticle_spec.js';
import { weaponDropTable } from './aim_drop.js';
import { compileAsyncCapped } from './load_warm.js';
import { createCameraPresentation, applyCameraPresentation, restoreCameraPresentation } from './camera_presentation.js';

export class AimPicture {
  constructor(renderer) {
    this.scope = new ScopeOverlay().init(renderer);
    this.frame = {};
    this.camPres = createCameraPresentation();
  }

  applyCamera(g, dt) {
    const pres = this.camPres || (this.camPres = createCameraPresentation());
    return applyCameraPresentation(pres, g, dt);
  }

  restoreCamera(g) {
    if (this.camPres) restoreCameraPresentation(this.camPres, g);
  }

  attach(post) {
    const u = this.scope.u;
    this.gradeAlpha = { value: 0 };
    const mask = { uAspect: u.uAspect, uRadius: u.uRadius, uShadow: u.uShadow, uPupil: u.uPupil, uAlpha: this.gradeAlpha };
    installScopeGrade(post.final.material, mask);
    installScopeGrade(post.ultra.displayMaterial, mask);
  }

  equip(optic, def, rules) {
    const id = optic.sight.reticle;
    const reticle = id === 'post' ? null : reticleSpec(id);
    const scale = SCOPE_CFG.reticleScale[optic.id] ?? 1;
    this.scope.setReticleScale(scale);
    if (reticle && optic.sight.overlay) addHoldMarks(reticle, weaponDropTable(def, rules), scale);
    this.scope.setOptic(optic.id, { reticle });
  }

  warm() {
    const s = this.scope;
    s.renderer.initTexture(s.reticle.u.uDigits.value);
    s.renderer.compile(s.reticle.scene, s.reticle.camera);
  }

  async warmAsync(quality = 'high', deadlineMs = 1000) {
    const s = this.scope, r = s?.renderer;
    if (!r) return false;
    r.initTexture(s.reticle.u.uDigits.value);
    const tier = quality === 'ultra' ? 'high' : quality === 'tablet' ? 'medium' : quality;
    if (s.tier !== tier) s.setTier(tier);
    await compileAsyncCapped(r, s.reticle.scene, s.reticle.camera, null, deadlineMs * 0.6);
    if (s.scene && s.camera) await compileAsyncCapped(r, s.scene, s.camera, null, deadlineMs * 0.4);
    try {
      const prev = r.getRenderTarget();
      if (s.scene && s.camera && s.quad) {
        const ret = s.reticle;
        if (ret?.geometry) {
          const prevAlpha = ret.u.uAlpha.value;
          ret.u.uAlpha.value = Math.max(prevAlpha, 0.01);
          try { ret.render(); } finally { ret.u.uAlpha.value = prevAlpha; }
        } else {
          ret.render();
        }
      }
      r.setRenderTarget(prev);
      return true;
    } catch { return false; }
  }

  render(g) {
    const a = g.arsenal, post = g.post, r = g.renderer, s = this.scope;
    barrelHeatUniform(g,post.final.material.uniforms.barrelHeat.value);
    const active = a.ads > SCOPE_CFG.ads.reticleIn && g.player.alive && g._inMatch();
    const tube = active && a.optic.sight.overlay;
    const glass = active && !tube && a.sightWindow;
    this.gradeAlpha.value = 0;
    if (!tube && !glass) { post.render(g.realTime); return; }
    const el = r.domElement, dpr = r.getPixelRatio();
    if (s.deviceWidth !== el.width || s.deviceHeight !== el.height || s.dpr !== dpr)
      s.setSize(el.width / dpr, el.height / dpr, dpr);
    const tier = post.quality === 'ultra' ? 'high' : post.quality === 'tablet' ? 'medium' : post.quality; // the overlay has three tiers
    if (s.tier !== tier) s.setTier(tier);
    const f = this.frame;
    f.ads = a.ads; f.sway = g.player.stamina.sway; f.fovDeg = g.camera.fov;
    f.luma = g.vmSunK * g.weather.p.sun;
    s.update(f);
    this.gradeAlpha.value = tube ? s.state.scopeAlpha : 0;
    post.render(g.realTime);
    s.reticle.render();
  }
}
