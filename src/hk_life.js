// Cheap moving life for Central, all in two small meshes animated in their vertex shaders (no per-frame
// JavaScript beyond one time uniform): birds wheeling over the square, steam from two pavement vents, and
// plain coloured banners on the tram span poles lifting in the breeze. None of it collides or casts.
// Switch: `life` in src/hk_tiers.js.
import * as THREE from 'three';
import { HK_STREET as S, HK_TRAM as T, HK_BOUNDS as B } from './hk_config.js';
import { WX_UNIFORMS } from './weather_surface.js';

// eave lines that still drip [x0, x1, z0, z1, height] (tent canopies of the square, the footbridge over Ice House
// Street), and the lines of bunting [from x, y, z, to x, y, z]
const DRIP = [[4, 4, 2.2, 14.8, 3.2], [7.7, 7.7, 2.2, 14.8, 3.2], [25.3, 25.3, -23.2, -12.6, 3.05], [29.5, 29.5, -23.2, -12.6, 3.05], [25.7, 25.7, -39.2, -29.6, 3.0], [30, 30, -39.2, -29.6, 3.0], [40, 54.6, -34.8, -34.8, 2.8], [40, 54.6, -29.7, -29.7, 2.8], [48.6, 48.6, -6.6, 14.5, 2.75], [53.9, 53.9, -6.6, 14.5, 2.75], [2.6, 12.8, -34.9, -34.9, 3.3], [-71, -64.6, -10.1, -10.1, 5.0], [-71, -64.6, -6.1, -6.1, 5.0]];
const BUNTING = [[5.9, 4.4, 8.5, 27.4, 4.4, -18], [27.4, 4.4, -18, 51.2, 4.4, 4], [27.8, 4.4, -34, 47, 4.4, -32.2]]; // ridge to ridge, clear above head height
// quads from records [x, y, z, seed a, b, c]; `kind` says which of a mesh's families each record belongs to
const quads = (families) => {
  const pos = [], uv = [], a = [], idx = [];
  families.forEach((list, kind) => {
    for (const v of list) {
      const base = pos.length / 3;
      for (const [u, w] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { pos.push(v[0], v[1], v[2]); uv.push(u, w); a.push(v[3], v[4], v[5], kind); }
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('seed', new THREE.Float32BufferAttribute(a, 4));
  g.setIndex(idx);
  return g;
};
const h = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
const span = (n, make) => Array.from({ length: n }, (_, i) => make(i));
// one material for several families: each family's vertex and fragment code runs where `sd.w` is its index
const pick = (codes) => codes.map((c, k) => (k < codes.length - 1 ? `if(sd.w<${k}.5){${c}} else ` : `{${c}}`)).join('');
const fogU = { fogColor: { value: new THREE.Color(0.46, 0.54, 0.66) }, fogDensity: { value: 0.004 } };
const mat = (time, vertex, fragment, o = {}) => new THREE.ShaderMaterial({
  uniforms: { time, wxRain: WX_UNIFORMS.wxRain, wxFillCol: WX_UNIFORMS.wxFillCol, ...fogU },
  vertexShader: 'uniform float time; attribute vec4 seed; varying vec2 st; varying vec4 sd; varying float vFogD;\nvoid main(){ st=uv; sd=seed; vec3 p=position;\n' + pick(vertex) + '\nvec4 mv=viewMatrix*vec4(p,1.); vFogD=length(mv.xyz); gl_Position=projectionMatrix*mv; }',
  fragmentShader: 'uniform float time,wxRain; uniform vec3 wxFillCol,fogColor; uniform float fogDensity; varying vec2 st; varying vec4 sd; varying float vFogD;\nfloat n2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);float a=fract(sin(dot(i,vec2(127.1,311.7)))*43758.5),b=fract(sin(dot(i+vec2(1,0),vec2(127.1,311.7)))*43758.5),c=fract(sin(dot(i+vec2(0,1),vec2(127.1,311.7)))*43758.5),d=fract(sin(dot(i+vec2(1,1),vec2(127.1,311.7)))*43758.5);return mix(mix(a,b,f.x),mix(c,d,f.x),f.y);}\nvec3 hkFog(vec3 c){return mix(fogColor,c,exp(-vFogD*vFogD*fogDensity*fogDensity));}\nfloat hkLit(){return mix(1.,.44,wxRain)*(1.-.78*clamp(wxFillCol.r*4.,0.,1.));}\nvoid main(){\n' + pick(fragment) + '\n}',
  side: THREE.DoubleSide, ...o,
});

// Two meshes: what is opaque (birds, banners, bunting) and what is thin (steam, drips).
export function centralLife(scene, time) {
  const group = new THREE.Group();
  group.name = 'Central life';
  // birds: a 0.5 m pair of wings each, on tilted circles 25-45 m up over the square
  const birds = span(14, (i) => [B.maxX * 0.45 + (h(i) - 0.5) * 50, 26 + h(i + 5) * 20, -14 + (h(i + 9) - 0.5) * 40, h(i + 1), h(i + 2), h(i + 3)]);
  const birdV = `float ang=time*(.22+.12*sd.x)+sd.y*6.283, rad=9.+14.*sd.z;
    vec3 c=p+vec3(cos(ang)*rad,sin(ang*.7+sd.x*9.)*2.5,sin(ang)*rad);
    vec3 fwd=vec3(-sin(ang),0.,cos(ang)), side=vec3(fwd.z,0.,-fwd.x);
    float flap=sin(time*(7.+3.*sd.x)+sd.y*20.)*step(.35,fract(time*.13+sd.z));   // flap, then glide
    float wx=uv.x-.5; p=c+side*wx*.62+fwd*(uv.y-.5)*.2+vec3(0.,abs(wx)*flap*.5,0.);`;
  const birdF = 'float w=abs(st.x-.5); if(abs(st.y-.5)>.5-w*.8) discard; gl_FragColor=vec4(hkFog(vec3(.06,.06,.07)*(1.-.5*clamp(wxFillCol.r*4.,0.,1.))),1.);';
  // steam: stacked sheets per vent, facing along and across the street, rising and thinning
  const vents = [[-38, S.dvrc.southKerb + 0.7], [26, S.dvrc.southKerb + 0.7]];
  const steam = span(vents.length * 4, (i) => [vents[i >> 2][0], 0.02, vents[i >> 2][1], (i & 3) / 4, i >> 2, 0]);
  const steamV = `float a=sd.x*3.1416, hgt=uv.y*2.6, wide=.3+hgt*.6;
    p+=vec3(cos(a),0.,sin(a))*(uv.x-.5)*wide*2.+vec3(.2*hgt*hgt*.3+.1*sin(time*.9+hgt*2.+sd.y),hgt,.0);`;
  const steamF = `float t=time*.55; float d=n2(vec2(st.x*3.+sd.x*9.,st.y*4.-t*2.))*.6+n2(vec2(st.x*7.,st.y*9.-t*3.+sd.y*5.))*.4;
     float al=smoothstep(.3,.8,d)*(1.-st.y)*(1.-st.y)*smoothstep(0.,.2,st.y)*(1.-smoothstep(.05,.5,abs(st.x-.5)))*.2;
     gl_FragColor=vec4(vec3(.5,.52,.55),al);`;
  // banners: one on every second span pole along the north kerb, a plain colour field with a paler band
  const poles = [];
  for (let x = Math.ceil(B.minX / T.spanStep) * T.spanStep; x <= B.maxX; x += T.spanStep * 2) poles.push(x);
  const banners = span(poles.length, (i) => [poles[i], T.spanY - 0.3, S.dvrc.northKerb - 0.75, h(i + 40), i, 0]);
  const bannerV = `float fall=1.-uv.y, wave=sin(time*2.2+sd.x*9.+fall*3.+uv.x*2.)*.1*uv.x*(0.4+fall);
    p+=vec3(.12+uv.x*.72,-fall*2.1,wave);`;
  const bannerF = `vec3 c=mod(sd.y,3.)<.5?vec3(.44,.11,.10):mod(sd.y,3.)<1.5?vec3(.10,.21,.34):vec3(.56,.42,.12);
     c=mix(c,vec3(.78,.74,.65),step(abs(st.y-.78),.05)+step(abs(st.y-.2),.02)); c*=(.55+.45*st.x)*(.92+.14*n2(st*vec2(8.,24.)))*hkLit();
     gl_FragColor=vec4(hkFog(c*.8),1.);`;
  // water still dripping from the eaves of the tents and the footbridges: a short streak falling, then a pause
  const eaves = [];
  for (const [x0, x1, z0, z1, y] of DRIP) { const n = Math.round((Math.abs(x1 - x0) + Math.abs(z1 - z0)) / 0.9); for (let k = 0; k < n; k++) if (h(k * 3.7 + x0) > 0.45) eaves.push([x0 + (x1 - x0) * (k + h(k + z0)) / n, y, z0 + (z1 - z0) * (k + h(k + z0)) / n]); }
  const drips = eaves.map((e, i) => [...e, h(i + 70), h(i + 71), e[1]]);
  const dripV = `float t=fract(time*(.35+.5*sd.x)+sd.y*9.), fall=min(t*3.2,1.); fall*=fall;
    vec3 right=normalize(cross(vec3(0.,1.,0.),cameraPosition-p));
    p+=right*(uv.x-.5)*.012+vec3(0.,-fall*sd.z+(uv.y-.5)*(.03+.2*fall)*step(t,.3125),0.);`;
  const dripF = 'gl_FragColor=vec4(vec3(.62,.66,.7),.5*(1.-abs(st.x-.5)*2.));';
  // bunting: pennants on a line slung between tent frames, each lifting on its own in the breeze
  const flags = [];
  for (const [ax, ay, az, bx, by, bz] of BUNTING) { const n = Math.round(Math.hypot(bx - ax, bz - az) / 0.42); for (let k = 1; k < n; k++) { const t = k / n; flags.push([ax + (bx - ax) * t, ay + (by - ay) * t - 0.45 * 4 * t * (1 - t), az + (bz - az) * t, k, Math.atan2(bz - az, bx - ax), h(k + ax)]); } }
  const flagV = `float sw=sin(time*(2.+sd.z)+sd.x*1.7)*.22*uv.y;
    p+=vec3(cos(sd.y),0.,sin(sd.y))*(uv.x-.5)*.26*(1.-uv.y)+vec3(-sin(sd.y),0.,cos(sd.y))*sw-vec3(0.,uv.y*.34,0.);`;
  const flagF = `float k=mod(sd.x,4.); vec3 c=k<.5?vec3(.42,.10,.09):k<1.5?vec3(.66,.62,.54):k<2.5?vec3(.09,.19,.32):vec3(.54,.39,.11);
     gl_FragColor=vec4(hkFog(c*(.6+.4*st.x)*(.92+.14*n2(st*18.))*hkLit()),1.);`;
  const solid = new THREE.Mesh(quads([birds, banners, flags]), mat(time, [birdV, bannerV, flagV], [birdF, bannerF, flagF]));
  const thin = new THREE.Mesh(quads([steam, drips]), mat(time, [steamV, dripV], [steamF, dripF], { transparent: true, depthWrite: false }));
  for (const m of [solid, thin]) { m.frustumCulled = false; m.castShadow = false; m.receiveShadow = false; group.add(m); }
  scene.add(group);
  return {
    group,
    update(fog) { if (fog) { fogU.fogColor.value.copy(fog.color); fogU.fogDensity.value = fog.density; } },
    dispose() { scene.remove(group); for (const m of group.children) { m.geometry.dispose(); m.material.dispose(); } },
  };
}
