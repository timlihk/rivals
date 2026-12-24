// The colour a wall is drawn in, so that what breaks off it has that colour (src/struct_view.js): the mean of a
// material's colour texture times its colour, linear. The textures are compressed on the GPU, so the mean is read
// there: every colour texture of the map is drawn at its smallest level into one pixel of a strip, and the strip
// is read back once, at map load (and again, without waiting, for a texture that arrived later).
//   scan(root)        probe every colour texture under root
//   of(material)      [r, g, b] or null (no renderer, or nothing known)
//   tintOf(removed)   the mean over the surfaces a cut removed ({ mesh, polys }: src/struct_cut.js), or null
import * as THREE from 'three';
import { unbindPixelPack } from './weapon_thumbs.js';

import { meanTint } from './struct_tint_math.js';

const MAX = 256;           // textures probed per map

export class WallTints {
  constructor(game) {
    this.game = game;
    this.byTex = new Map();   // texture uuid -> { c: [r, g, b] | null, version }
    this.busy = false;
  }
  _stage() {
    if (this.stage) return this.stage;
    const mat = new THREE.ShaderMaterial({
      uniforms: { map: { value: null } }, depthTest: false, depthWrite: false, toneMapped: false,
      vertexShader: 'void main(){gl_Position=vec4(position.xy,0.0,1.0);}',
      // 16 taps of the smallest level (one tap when the texture has its levels; a rough mean when it has none);
      // the root keeps dark colours through 8 bits
      fragmentShader: 'uniform sampler2D map;void main(){vec3 s=vec3(0.0);for(int i=0;i<4;i++)for(int j=0;j<4;j++)s+=textureLod(map,(vec2(float(i),float(j))+0.5)/4.0,20.0).rgb;gl_FragColor=vec4(sqrt(clamp(s/16.0,0.0,1.0)),1.0);}',
    });
    mat.name = 'struct tint probe';
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
    quad.frustumCulled = false;
    const scene = new THREE.Scene();
    scene.add(quad);
    this.stage = { mat, scene, cam: new THREE.Camera() };
    return this.stage;
  }
  // draw `list` (textures) into a strip and read it: wait (map load) or not (during play)
  _probe(list, wait) {
    const r = this.game.renderer;
    if (!r || !list.length || this.busy) return;
    const n = Math.min(MAX, list.length), S = this._stage();
    const rt = new THREE.WebGLRenderTarget(n, 1, { type: THREE.UnsignedByteType, depthBuffer: false, generateMipmaps: false });
    const prev = r.getRenderTarget(), auto = r.autoClear, px = new Uint8Array(n * 4);
    const take = () => {
      for (let i = 0; i < n; i++) {
        const c = [px[i * 4] / 255, px[i * 4 + 1] / 255, px[i * 4 + 2] / 255].map((v) => v * v);
        this.byTex.set(list[i].uuid, { c, version: list[i].version });
      }
    };
    try {
      r.autoClear = false;
      rt.scissorTest = true;
      for (let i = 0; i < n; i++) {
        rt.viewport.set(i, 0, 1, 1); rt.scissor.set(i, 0, 1, 1);
        S.mat.uniforms.map.value = list[i];
        r.setRenderTarget(rt);
        r.render(S.scene, S.cam);
      }
      S.mat.uniforms.map.value = null;
      unbindPixelPack(r);
      if (wait || typeof r.readRenderTargetPixelsAsync !== 'function') { r.readRenderTargetPixels(rt, 0, 0, n, 1, px); take(); rt.dispose(); }
      else {
        this.busy = true;
        for (let i = 0; i < n; i++) if (!this.byTex.has(list[i].uuid)) this.byTex.set(list[i].uuid, { c: null, version: list[i].version });
        const p = r.readRenderTargetPixelsAsync(rt, 0, 0, n, 1, px);
        unbindPixelPack(r); // three r170 leaves PIXEL_PACK_BUFFER bound across its await (src/weapon_thumbs.js)
        p.then(take, () => {}).finally(() => { unbindPixelPack(r); this.busy = false; rt.dispose(); });
      }
    } catch (e) {
      rt.dispose(); // no read-back here: broken pieces keep their class colours
    } finally {
      r.setRenderTarget(prev);
      r.autoClear = auto;
    }
  }
  scan(root) {
    this.byTex.clear();
    if (!root || !this.game.renderer) return;
    const seen = new Set(), list = [];
    root.traverse((o) => {
      if (!o.isMesh) return;
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
        const t = m && m.map;
        if (t && t.isTexture && !t.isCubeTexture && !t.isData3DTexture && !t.isDataArrayTexture && t.image && !seen.has(t.uuid)) { seen.add(t.uuid); list.push(t); }
      }
    });
    this._probe(list, true);
  }
  of(material) {
    if (!material || !material.color) return null;
    const c = material.color, t = material.map;
    if (!t) return [c.r, c.g, c.b];
    const hit = this.byTex.get(t.uuid);
    if (!hit || hit.version !== t.version) this._probe([t], false); // arrived since the map was read: known next time
    if (!hit || !hit.c) return null;
    return [c.r * hit.c[0], c.g * hit.c[1], c.b * hit.c[2]];
  }
  tintOf(removed) {
    const list = [];
    for (const r of removed) {
      const m = r.mesh && r.mesh.material, n = r.polys ? r.polys.length : 0;
      if (!n || !m || Array.isArray(m)) continue;
      const base = this.of(m), g = r.mesh.geometry, vc = m.vertexColors && g && g.attributes.color;
      if (!base || !vc) { list.push([base, n]); continue; }
      // a batch tinted per vertex: the records carry every attribute after the position, in the geometry's order
      let o = 3;
      for (const name of Object.keys(g.attributes)) { const a = g.attributes[name]; if (a.isInstancedBufferAttribute) continue; if (name === 'color') break; o += a.itemSize; }
      let cr = 0, cg = 0, cb = 0;
      for (const p of r.polys) { cr += p[0][o]; cg += p[0][o + 1]; cb += p[0][o + 2]; }
      list.push([[base[0] * cr / n, base[1] * cg / n, base[2] * cb / n], n]);
    }
    return meanTint(list);
  }
}
