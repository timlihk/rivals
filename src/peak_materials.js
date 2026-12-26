// Dry, anti-tiling procedural surface library for The Peak (10+ distinct world-space surfaces).
// Samples one precomputed 256x256 RGBA8 noise texture (parkNoise) + existing library PBR maps so
// shaders stay fast on tablet GPU while showing rich grain, normal relief, roughness variation and wall-foot grime.
import { mirrorUniforms } from './surface_reflection.js';
import { NW_PLANE } from './namwai_fx.js';
import * as THREE from 'three';
import { withAO } from './materials.js';
import { parkNoise } from './oceanpark_noise.js';
import { realDecl, realSample, realTriplanar } from './peak_real_glsl.js';
import { bindSurfaces } from './peak_real_state.js';
import { GRANITE_FLAGS, SURFACES } from './peak_real_config.js';
import { PEAK_HILL, PEAK_HAZE } from './peak_hill_config.js';

const srgb = (r, g, b) => new THREE.Color().setRGB(r, g, b, THREE.SRGBColorSpace);

export const COMMON_GLSL = `
uniform sampler2D pkNoise;
float pkH1(vec2 p){vec3 a=fract(p.xyx*vec3(.1031,.11369,.13787));a+=dot(a,a.yzx+19.19);return fract((a.x+a.y)*a.z);}
float pkAA(float d,float r,float aa){return 1.-smoothstep(r,r+max(.0004,aa),d);}
vec3 pkGN,pkT,pkB; vec2 pkP; float pkUp,pkPx,pkRough=.82,pkMetal=0.,pkHgt=0.,pkNK=1.;
vec3 pkMN=vec3(0.,0.,1.);
// scanned surfaces (src/peak_real_glsl.js): world position, its screen gradients and those of pkP (taken here,
// in uniform control flow, so the bodies may sample inside their branches), the view vector in world and in
// the surface's own frame, and a world-space normal a body may hand to the normal hook with weight pkWK
vec3 pkPos,pkdPx,pkdPy,pkV,pkVt,pkWN=vec3(0.,1.,0.); vec2 pkdx,pkdy; float pkWK=0.;
void pkFrame(vec3 pos){
  pkGN=normalize(cross(dFdx(pos),dFdy(pos)));
  pkUp=step(.7,abs(pkGN.y));
  if(pkUp>.5){pkT=vec3(1.,0.,0.);pkB=vec3(0.,0.,1.);pkP=pos.xz;}
  else{pkT=normalize(vec3(-pkGN.z,0.,pkGN.x));pkB=vec3(0.,1.,0.);pkP=vec2(dot(pos,pkT),pos.y);}
  pkPx=length(fwidth(pkP))*.7;
  pkPos=pos; pkdPx=dFdx(pos); pkdPy=dFdy(pos); pkdx=dFdx(pkP); pkdy=dFdy(pkP);
  pkV=normalize(cameraPosition-pos); pkVt=vec3(dot(pkV,pkT),dot(pkV,pkB),abs(dot(pkV,pkGN)));
}
vec3 pkBump(vec3 pos,vec3 n,vec2 dh){
  return n;
}
#ifdef USE_MAP
vec3 pkMicro(vec2 uv,float tile){
  vec3 c=texture2D(map,uv).rgb;
  #ifdef USE_NORMALMAP
  pkMN=texture2D(normalMap,uv).xyz*2.-1.;
  #endif
  return c*1.65;
}
#endif
`;

// Hong Kong hillside masonry in wall metres (x along, y up): coursed rock-faced granite blocks with recessed
// mortar, a weep pipe every 2.6 m with its stain, damp and moss rising from the foot of every 4 m lift.
export const MASONRY_GLSL = `
float pkRun(vec2 p,float wd,float seed){
  float cx=p.x/wd, id=floor(cx), f=fract(cx)-.5;
  float h=pkH1(vec2(id,seed)), len=mix(.5,3.8,pkH1(vec2(id,seed+7.)))*step(.42,h);
  return exp(-f*f*mix(14.,70.,pkH1(vec2(id,seed+3.))))*smoothstep(len,0.,p.y)*h;
}
vec3 pkMasonry(vec2 p,float wy,float px,vec3 grain){
  float far=smoothstep(.02,.10,px);
  float row=floor(p.y/.42), off=pkH1(vec2(row,3.))*.9;
  float bx=(p.x+off)/.9, id=floor(bx);
  float wj=.5+.5*pkH1(vec2(id,row+17.));
  vec2 f=vec2(fract(bx)*.9,fract(p.y/.42)*.42), e=min(f,vec2(.9,.42)-f);
  float edge=min(e.x*mix(.8,1.3,wj),e.y);
  float joint=(1.-smoothstep(.007,.02+px,edge))*(1.-far);
  float h=pkH1(vec2(id,row)), h2=pkH1(vec2(id+5.,row+2.));
  vec4 n1=texture2D(pkNoise,p*.05), n2=texture2D(pkNoise,p*.37+.4);
  vec3 c=mix(vec3(.37,.36,.34),vec3(.44,.42,.38),h);
  c=mix(c,vec3(.42,.37,.33),step(.82,h2)*.5);
  c*=mix(vec3(1.),grain,.14)*(.88+.2*n1.r)*(.94+.12*n2.b);
  #ifdef PK_REAL_masonry
  pkRS ms; float mk=pkmasonry_on;
  if(mk>0.){ ms=pkmasonryPx(p*pkmasonryT+pkHash2(vec2(id,row))*5.3,pkdx*pkmasonryT,pkdy*pkmasonryT,pkVt);
    c=mix(c,ms.col*(.9+.2*h)*mix(1.,ms.ao,.2),mk); }
  #endif
  c*=.80+.26*smoothstep(0.,.07,edge)+.10*(n2.g-.5)*(1.-far);
  float t=fract(wy/4.);
  float foot=smoothstep(.34,0.,t)*(.5+.5*n1.g);
  // (round 7b) water runs down a wall in lines, not clouds: each narrow column of the face may carry a run from
  // the cope, of its own width, strength and length (two widths laid over each other), broken a little by the stone
  float below=(1.-t)*4.;
  float streak=clamp(max(pkRun(vec2(p.x,below),.31,1.),pkRun(vec2(p.x+.13,below),.85,2.)*.85)*(.75+.5*n2.g),0.,1.);
  // (round 7) an old wall is stained from the cope down: black algae runs strongest under the top of each lift,
  // a dark band right under the cope, and the stone a tone darker overall than the fresh scan
  c*=.72*(1.-.6*streak)*(1.-.2*smoothstep(.88,1.,t)*(.4+.6*n2.g)); c*=1.-.24*foot;
  float moss=clamp(foot*smoothstep(.35,.6,n2.g+foot*.3)+joint*smoothstep(.5,.75,n1.b)*.8+streak*smoothstep(.62,.84,n2.r)*.3,0.,1.);
  c=mix(c,vec3(.10,.13,.06)*(.8+.5*n2.b),moss*.6);
  // (round 9) the joints are raked back and lie in shadow: darker than the stone beside them. They were a pale
  // mortar grey, which on the stained wall read as thin white lines drawn over the stone.
  c=mix(c,c*.3+vec3(.012,.012,.011),joint*(1.-moss*.6)*.9);
  vec2 w=vec2(fract(p.x/2.6+.31)-.5,t-.2)*vec2(2.6,4.);
  float hole=pkAA(length(w),.045,px)*(1.-far);
  // the run below each weep hole reaches most of the way to the foot: rust-brown at the pipe, black algae below
  float tear=exp(-w.x*w.x*mix(140.,60.,smoothstep(0.,-1.2,w.y)))*smoothstep(0.,-.05,w.y)*smoothstep(-1.9,-.05,w.y)*(.6+.4*n2.g);
  c=mix(c,mix(vec3(.20,.13,.07),vec3(.06,.065,.05),smoothstep(-.2,-.9,w.y)),tear*.68);
  c=mix(c,vec3(.015),hole);
  pkRough=.86-.18*streak-.16*foot+.08*joint; pkNK=1.15;
  pkMN.xy+=(n2.rg-.5)*.9*(1.-far)-vec2(0.,joint*.4);
  #ifdef PK_REAL_masonry
  if(mk>0.){ pkRough=mix(pkRough,ms.rough-.16*foot,mk*(1.-moss*.5)); pkMN.xy=mix(pkMN.xy,ms.nrm.xy-vec2(0.,joint*.4),mk); }
  #endif
  return c;
}
`;
export const NORMAL_GLSL = `
{ vec3 nW=normalize(pkT*pkMN.x*pkNK+pkB*pkMN.y*pkNK+pkGN*max(pkMN.z,.25));
  nW=normalize(mix(nW,pkWN,pkWK));
  normal=normalize((viewMatrix*vec4(nW,0.)).xyz); }
`;
// For displaced meshes (rock): the relief is laid on the mesh's own interpolated normal mixed with the facet
// normal, so the grid of the mesh does not show as flat triangles.
export const NORMAL_SMOOTH_GLSL = `
{ vec3 sN=normalize((vec4(normal,0.)*viewMatrix).xyz);
  vec3 gS=normalize(mix(pkGN,sN,.7));
  vec3 nW=normalize(pkT*pkMN.x*pkNK+pkB*pkMN.y*pkNK+gS*max(pkMN.z,.25));
  nW=normalize(mix(nW,pkWN,pkWK));
  normal=normalize((viewMatrix*vec4(nW,0.)).xyz); }
`;

// Recently rained ground (tiers that draw the planar mirror, see PEAK_FX.planar): broad damp patches that are
// darker than the dry stone, with the rain water standing in their low middles as shallow puddles.
//   - damp stone: the film follows the grain of the stone, so it keeps a satin sheen (roughness about 0.6) and
//     mirrors nothing but the blurred sky of the image-based light; a rough film at a grazing angle reflects a
//     fraction of what a smooth one would, so a patch reads as wet stone instead of a sheet of white
//   - puddle: a level film (roughness about 0.14) that mirrors the scene of src/pier_mirrors.js on the level the
//     player stands on, through the same split-sum Fresnel the image-based light uses
// With the mirror off the uniform is 0 and the surface is exactly the dry one.
function rainedGround(s) {
  Object.assign(s.uniforms, mirrorUniforms, { nwPlaneY: NW_PLANE });
  s.fragmentShader = s.fragmentShader
    .replace('#include <common>', '#include <common>\nuniform float pierMirrors,nwPlaneY; uniform sampler2D seaReflection; uniform mat4 seaMatrix; float pkWetK=0.,pkPuddle=0.;')
    .replace('#include <roughnessmap_fragment>', `if(pierMirrors>.5&&pkUp>.5){
      float w=texture2D(pkNoise,pkP*.011+.37).g*.7+texture2D(pkNoise,pkP*.05+.11).r*.3;
      pkWetK=smoothstep(.47,.64,w); pkPuddle=smoothstep(.64,.76,w);
      diffuseColor.rgb*=1.-.26*pkWetK-.10*pkPuddle;
      pkRough=mix(mix(pkRough,.56,pkWetK*.85),.14,pkPuddle);
    }
    #include <roughnessmap_fragment>`)
    .replace('#include <opaque_fragment>', `if(pkWetK>.01&&abs(vWPosAO.y-nwPlaneY)<.08){
      vec3 V=normalize(vViewPosition);
      vec4 sc=seaMatrix*vec4(vWPosAO,1.);
      vec3 nW=normalize(inverseTransformDirection(normal,viewMatrix));
      vec2 uv0=sc.xy/sc.w+nW.xz*.012;
      float ign=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
      float spread=mix(.045,.012,pkPuddle); // damp stone smears what it mirrors, a puddle shows it
      vec4 bounce=vec4(0.);
      for(int i=0;i<3;i++) bounce+=texture2D(seaReflection,clamp(uv0+vec2((float(i)-1.)*.3,(float(i)+ign)/3.-.5)*spread,.001,.999));
      bounce/=3.;
      // the film's own Fresnel at the film's roughness: it never reaches the grazing-angle mirror of smooth water
      vec3 fres=EnvironmentBRDF(normal,V,vec3(.02),1.,pkRough);
      float film=pkWetK*mix(.3,1.,pkPuddle)*clamp(bounce.a,0.,1.);
      outgoingLight=mix(outgoingLight,outgoingLight-reflectedLight.indirectSpecular+min(bounce.rgb*.6,vec3(.7))*fres,film);
    }
    #include <opaque_fragment>`);
}

// opts.real: keys of the scanned surfaces the body may sample (src/peak_real_config.js SURFACE_KEYS);
// opts.tri: those keys that also get the triplanar sampler.
export function realGlsl(opts) {
  const keys = opts.real || [];
  if (!keys.length) return '';
  return keys.map((k) => '#define PK_REAL_' + k + '\n').join('') + realDecl(keys) + keys.map(realSample).join('') +
    (keys.includes('granite') ? `const vec2 pkGI=vec2(${GRANITE_FLAGS.inset});\n` : '') +
    (opts.tri || []).map(realTriplanar).join('');
}

export function worldSurface(baseMat, tag, body, opts = {}) {
  const m = baseMat.clone();
  m.name = 'Peak ' + tag;
  const noiseTex = parkNoise();
  const real = realGlsl(opts);
  // the bounce bake (src/gi_albedo.js) would read this material's base map, a stand-in the shader only takes
  // grain from (an orange one under the rock and the walks: their shade came out orange); it is told the
  // mean colour the surface is drawn in instead
  const shown = SURFACES[(opts.real || [])[0]];
  if (shown) m.userData.giAlbedo = [...shown.mean];
  if (opts.far) {
    // beyond the baked volume: same surface without withAO (its clamped border texels would black it out)
    return farSurface(m, tag, (s) => {
      s.uniforms.pkNoise = { value: noiseTex };
      bindSurfaces(s, opts.real || []);
      s.fragmentShader = s.fragmentShader
        .replace('#include <clipping_planes_pars_fragment>', '#include <clipping_planes_pars_fragment>\n' + COMMON_GLSL + real + (opts.masonry ? MASONRY_GLSL : ''))
        .replace('#include <map_fragment>', `pkFrame(vPkFarW);\n{\n${body}\n}`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=clamp(pkRough,.04,1.);')
        .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor=clamp(pkMetal,.0,1.);')
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + (opts.smooth ? NORMAL_SMOOTH_GLSL : NORMAL_GLSL));
    });
  }
  withAO(m, 'pk-' + tag + (real ? '-real' : ''), (s) => {
    s.uniforms.pkNoise = { value: noiseTex };
    bindSurfaces(s, opts.real || []);
    s.fragmentShader = s.fragmentShader
      .replace('#include <clipping_planes_pars_fragment>', '#include <clipping_planes_pars_fragment>\n' + COMMON_GLSL + real + (opts.masonry ? MASONRY_GLSL : ''))
      .replace('#include <map_fragment>', `pkFrame(vWPosAO);\n{\n${body}\n}`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=clamp(pkRough,.04,1.);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor=clamp(pkMetal,.0,1.);')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + (opts.smooth ? NORMAL_SMOOTH_GLSL : NORMAL_GLSL));
    if (opts.emit) {
      s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + opts.emit);
    }
    if (opts.wet) rainedGround(s);
  });
  return m;
}

// 1. Warm HK granite plaza flagstones (0.9 x 0.6 m staggered bond, mica flecks, anti-aliased joints)
export function dryGranitePlaza(M) {
  const scan = M.floor || M.stone;
  const mat = new THREE.MeshStandardMaterial({ map: scan.map, normalMap: scan.normalMap, roughness: 0.80, metalness: 0.0 });
  return worldSurface(mat, 'granite-plaza', `
    if(pkUp<.5){ diffuseColor.rgb=pkMasonry(pkP,vWPosAO.y,pkPx,pkMicro(pkP/1.9,1.9)); } else {
    vec2 unit=vec2(.9,.6);
    vec2 q=pkP/unit; q.x+=.5*mod(floor(q.y),2.);
    vec2 id=floor(q), f=fract(q), e=min(f,1.-f)*unit;
    float far=smoothstep(.02,.10,pkPx);
    float joint=pkAA(min(e.x,e.y),.006,pkPx)*(1.-far);
    float h1=pkH1(id), h2=pkH1(id+7.3);
    vec2 muv=f*unit/1.6; if(h2>.5) muv=muv.yx; muv+=vec2(h1,h2)*3.;
    vec3 grain=pkMicro(muv,1.6);
    vec4 n1=texture2D(pkNoise,pkP*.021), n2=texture2D(pkNoise,pkP*.19+.3), n3=texture2D(pkNoise,pkP*.0071+.17);
    vec3 col=mix(vec3(.41,.39,.36),vec3(.46,.44,.40),smoothstep(.2,.8,h1));
    col=mix(col,vec3(.42,.39,.36),step(.82,h2));
    col*=.86+.26*n1.r; col*=mix(vec3(1.),grain,.85);
    col*=1.-.18*smoothstep(.68,.88,n2.b)*(1.-far);
    #ifdef PK_REAL_granite
    // the scan's own flags (0.6 x 0.9 m, a quarter turned), one picked per flag clear of its joints
    pkRS gs; float gk=pkgranite_on;
    if(gk>0.){ float k=floor(h1*5.999); vec2 cell=vec2(mod(k,3.),floor(k/3.)), ins=pkGI;
      vec2 sc=(1.-2.*ins)/vec2(${GRANITE_FLAGS.cols}.*.6,${GRANITE_FLAGS.rows}.*.9);
      gs=pkgraniteAt((cell+ins+vec2(f.y,f.x)*(1.-2.*ins))/vec2(${GRANITE_FLAGS.cols}.,${GRANITE_FLAGS.rows}.),vec2(pkdx.y,pkdx.x)*sc,vec2(pkdy.y,pkdy.x)*sc);
      col=mix(col,gs.col*(.94+.12*h2)*mix(1.,gs.ao,.5),gk); pkMN.xy=mix(pkMN.xy,gs.nrm.yx,gk); }
    #endif
    // PHOTO-peak: a plaza laid and relaid over decades. One flag in nine is a later replacement (cleaner and
    // a shade off), whole fields differ a little by quarry batch, the lines people walk are worn paler, and
    // old chewing gum dots the ground where they stand about.
    { float h3=pkH1(id+19.7), repl=step(.89,h3);
      col*=mix(1.,mix(.84,1.2,pkH1(id+31.1)),repl*.7);
      col=mix(col,vec3(dot(col,vec3(.3,.59,.11))),repl*.35);
      vec2 fld=floor(pkP/vec2(9.,7.2)); col*=.93+.14*pkH1(fld+4.4);
      float gum=smoothstep(.905,.93,texture2D(pkNoise,pkP*.83+.19).a)*smoothstep(.45,.6,n1.b)*(1.-far);
      col=mix(col,vec3(.07,.068,.066),gum*.7); }
    // trodden lines, old spills, and the patches that stay damp after the morning's rain
    float stain=smoothstep(.5,.78,n1.g)*(.45+.55*n2.r);
    col*=1.-.13*stain;
    float damp=smoothstep(.60,.70,n3.r*.72+n1.b*.28);
    col*=1.-.36*damp;
    float crack=(1.-smoothstep(.0,.010+pkPx*.2,abs(n1.a-.5)))*smoothstep(.6,.8,n3.g)*(1.-far);
    col*=1.-.22*crack;
    col=mix(col,vec3(.13,.12,.11),joint*.78);
    col=mix(col,vec3(.09,.12,.05),joint*smoothstep(.45,.7,n1.b+damp*.3)*.6);
    pkRough=mix(.78+.14*(n2.g-.5)+.08*joint,.2+.2*joint,damp); pkNK=.9*(1.-.6*damp);
    #ifdef PK_REAL_granite
    if(gk>0.) pkRough=mix(pkRough,mix(gs.rough+.08*joint,.2+.2*joint,damp),gk);
    #endif
    pkHgt=(n2.g-.5)*.0014-joint*.004;
    diffuseColor.rgb=col; }
  `, { masonry: true, wet: true, real: ['granite'] });
}

// 2. Dark honed charcoal-granite inlays & terrace copings
export function dryGraniteBand(M) {
  const scan = M.floor || M.stone;
  const mat = new THREE.MeshStandardMaterial({ map: scan.map, normalMap: scan.normalMap, roughness: 0.68, metalness: 0.04 });
  return worldSurface(mat, 'granite-band', `
    vec2 unit=vec2(.6,.6);
    vec2 q=pkP/unit; vec2 id=floor(q), f=fract(q), e=min(f,1.-f)*unit;
    float far=smoothstep(.02,.10,pkPx);
    float joint=pkAA(min(e.x,e.y),.005,pkPx)*(1.-far);
    float h1=pkH1(id+3.1);
    vec3 grain=pkMicro(f*unit/1.3+h1*2.,1.3);
    vec4 nz=texture2D(pkNoise,pkP*.14);
    vec3 col=mix(vec3(.19,.20,.21),vec3(.25,.26,.27),h1)*mix(vec3(1.),grain,.75);
    col*=.88+.24*nz.r;
    #ifdef PK_REAL_granite
    pkRS gs; float gk=pkgranite_on;
    if(gk>0.){ float k=floor(h1*5.999); vec2 cell=vec2(mod(k,3.),floor(k/3.)), ins=pkGI;
      vec2 sc=.45*(1.-2.*ins)/vec2(${GRANITE_FLAGS.cols}.*.6,${GRANITE_FLAGS.rows}.*.6);
      gs=pkgraniteAt((cell+ins+(.275+f*.45)*(1.-2.*ins))/vec2(${GRANITE_FLAGS.cols}.,${GRANITE_FLAGS.rows}.),pkdx*sc,pkdy*sc);
      col=mix(col,gs.col*1.08*(.94+.12*h1),gk); pkMN.xy=mix(pkMN.xy,gs.nrm.xy*.6,gk); }
    #endif
    col=mix(col,vec3(.08,.08,.09),joint*.80);
    pkRough=.62+.14*(nz.g-.5)+.10*joint; pkNK=.7;
    #ifdef PK_REAL_granite
    if(gk>0.) pkRough=mix(pkRough,max(gs.rough,.72)+.1*joint,gk);
    #endif
    pkHgt=(nz.b-.5)*.0008-joint*.003;
    diffuseColor.rgb=col;
  `, { wet: true, real: ['granite'] });
}

// 3. Lugard / Harlech brushed mountain concrete walk with expansion joints & mossy edges
export function dryTrailWalk(M) {
  const scan = M.floor || M.stone;
  const mat = new THREE.MeshStandardMaterial({ map: scan.map, normalMap: scan.normalMap, roughness: 0.86, metalness: 0.0 });
  return worldSurface(mat, 'trail-walk', `
    if(pkUp<.5){ diffuseColor.rgb=pkMasonry(pkP,vWPosAO.y,pkPx,pkMicro(pkP/1.9,1.9)); } else {
    vec2 unit=vec2(1.8,1.2);
    vec2 q=pkP/unit; vec2 id=floor(q), f=fract(q), e=min(f,1.-f)*unit;
    float far=smoothstep(.02,.11,pkPx);
    float joint=pkAA(min(e.x,e.y),.005,pkPx)*(1.-far);
    vec3 grain=pkMicro(pkP/2.1,2.1);
    vec4 n1=texture2D(pkNoise,pkP*.031), n2=texture2D(pkNoise,pkP*.27+.4);
    float bay=pkH1(id);
    vec3 col=mix(vec3(.39,.37,.33),vec3(.45,.41,.35),n1.r)*mix(vec3(1.),grain,.80)*(.9+.16*bay);
    col=mix(col,col*vec3(.78,.79,.82),step(.86,bay));
    #ifdef PK_REAL_walk
    pkRS ws; float wk=pkwalk_on;
    if(wk>0.){ ws=pkwalkHex(pkP*pkwalkT,pkdx*pkwalkT,pkdy*pkwalkT);
      // round 4: the scan's trowel swirls at full strength read as a printed pattern; a third of their relief stays
      col=mix(col,ws.col*(.92+.14*bay)*mix(1.,ws.ao,.3),wk); pkMN.xy=mix(pkMN.xy,ws.nrm.xy*.35,wk); }
    #endif
    float moss=joint*smoothstep(.54,.78,n2.g)+smoothstep(.66,.86,n1.g)*smoothstep(.52,.78,n2.r)*.35;
    float crack=(1.-smoothstep(.0,.009+pkPx*.2,abs(n1.a-.5)))*smoothstep(.6,.8,n1.b)*(1.-far);
    float leaf=smoothstep(.80,.86,n2.a)*smoothstep(.5,.8,n1.g)*(1.-far);
    col=mix(col,vec3(.13,.18,.07),moss*.65);
    col=mix(col,vec3(.17,.14,.09),leaf*.28); // round 4: at .5 the fallen-leaf stains read as ochre paint blots on the walk
    col*=1.-.25*crack;
    col=mix(col,vec3(.16,.15,.13),joint*.72);
    pkRough=.84+.10*(n2.b-.5); pkNK=.85;
    #ifdef PK_REAL_walk
    if(wk>0.) pkRough=mix(pkRough,ws.rough,wk);
    #endif
    pkHgt=(n2.g-.5)*.0014-joint*.003;
    diffuseColor.rgb=col; }
  `, { masonry: true, real: ['walk'] });
}

// 4. Weathered Peak Road asphalt with darker tar-patch repairs & aggregate grain
export function weatheredAsphalt(M) {
  const scan = M.asphalt || M.floor;
  const mat = new THREE.MeshStandardMaterial({ map: scan.map, normalMap: scan.normalMap, roughness: 0.88, metalness: 0.0 });
  return worldSurface(mat, 'asphalt', `
    float far=smoothstep(.02,.12,pkPx);
    vec3 grain=pkMicro(pkP/1.8,1.8);
    vec4 n1=texture2D(pkNoise,pkP*.018), n2=texture2D(pkNoise,pkP*.11+.2), n3=texture2D(pkNoise,pkP*1.3);
    vec3 col=vec3(.33,.335,.34)*mix(vec3(1.),grain,.90)*(.82+.34*n1.r);
    #ifdef PK_REAL_asphalt
    pkRS as; float ak=pkasphalt_on;
    if(ak>0.){ as=pkasphaltHex(pkP*pkasphaltT,pkdx*pkasphaltT,pkdy*pkasphaltT);
      col=mix(col,as.col*(.86+.28*n1.r)*mix(1.,as.ao,.6),ak); pkMN.xy=mix(pkMN.xy,as.nrm.xy,ak); }
    #endif
    float patchMask=smoothstep(.64,.72,n1.g*.65+n2.r*.35);
    col=mix(col,vec3(.05,.052,.055)*(.88+.24*n3.b),patchMask*.6);
    // wheel tracks polished paler along the lanes (3.75 m lanes), oil dark between them
    { float lane=fract(pkP.y/3.75), tr=max(exp(-pow((lane-.27)*9.,2.)),exp(-pow((lane-.73)*9.,2.)));
      col*=1.+.16*tr*(.6+.8*n1.b)-.1*exp(-pow((lane-.5)*11.,2.))*n2.g; }
    float seam=pkAA(abs(fract(pkP.x/3.75)-.5)*3.75,.012,pkPx)*(1.-far)*smoothstep(.3,.7,n2.b);
    col=mix(col,vec3(.03,.031,.034),seam*.65);
    pkRough=.86-.16*patchMask+.08*(n3.b-.5); pkNK=1.1;
    #ifdef PK_REAL_asphalt
    if(ak>0.) pkRough=mix(pkRough,as.rough-.16*patchMask,ak);
    #endif
    pkHgt=(n3.b-.5)*.0016+patchMask*.0015;
    diffuseColor.rgb=col;
  `, { wet: true, real: ['asphalt'] });
}

// 5. Cast concrete retaining wall with shuttering seams, tie holes, rain streaks, weep holes & wall-foot grime
export function stainedRetainWall(M) {
  const scan = M.stone || M.wall || M.floor;
  const mat = new THREE.MeshStandardMaterial({ map: scan.map, normalMap: scan.normalMap, roughness: 0.86, metalness: 0.0 });
  return worldSurface(mat, 'retain-wall', `
    float far=smoothstep(.02,.12,pkPx);
    vec3 grain=pkMicro(pkP/2.4+.15,2.4);
    vec4 n1=texture2D(pkNoise,pkP*.045), n2=texture2D(pkNoise,pkP*.29+.6);
    vec2 pq=pkP/vec2(2.4,1.2), pf=fract(pq), pe=min(pf,1.-pf)*vec2(2.4,1.2);
    float seam=pkAA(min(pe.x,pe.y),.004,pkPx)*(1.-far);
    vec2 tq=abs(fract(pkP/.60)-.5)*.60;
    float ties=pkAA(length(tq),.013,pkPx)*(1.-far)*(1.-pkUp);
    vec3 col=vec3(.41,.395,.37)*mix(vec3(1.),grain,.92)*(.84+.30*n1.r)*(.92+.16*pkH1(floor(pq)));
    #ifdef PK_REAL_concrete
    // one cast panel (2.4 x 1.2 m shutter) is one stretch of the scan, each panel from elsewhere in it
    pkRS cs; float ck=pkconcrete_on;
    if(ck>0.){ cs=pkconcretePx(pkP*pkconcreteT+pkHash2(floor(pq))*4.1,pkdx*pkconcreteT,pkdy*pkconcreteT,pkVt);
      col=mix(col,cs.col*(.94+.12*pkH1(floor(pq)))*mix(1.,cs.ao,.25),ck); pkMN.xy=mix(pkMN.xy,cs.nrm.xy,ck); }
    #endif
    // Vertical rain streaks + heavy wall-foot grime & moss along every 4 m terrace base
    float t=fract(vWPosAO.y/4.0)*(1.-pkUp)+pkUp;
    float streak=smoothstep(.46,.80,texture2D(pkNoise,vec2(pkP.x*.35,pkP.y*.02)).g)*(1.-pkUp);
    float foot=smoothstep(.32,0.,t)*(.55+.45*n1.g)*(1.-pkUp);
    col*=1.-.34*streak; col*=1.-.38*foot;
    float moss=clamp(foot*smoothstep(.38,.62,n2.g+foot*.25)+streak*smoothstep(.60,.82,n2.g)*.35,0.,1.);
    col=mix(col,vec3(.09,.13,.04),moss*.80);
    // Drainage weep holes every 2.6 m along terrace walls
    vec2 w=vec2(fract(pkP.x/2.6+.31)-.5,t-.16)*vec2(2.6,4.0);
    float hole=pkAA(length(w),.042,pkPx)*(1.-far)*(1.-pkUp);
    float tear=exp(-w.x*w.x*160.)*smoothstep(0.,-.05,w.y)*smoothstep(-.68,-.05,w.y)*(.6+.4*n2.g)*(1.-pkUp);
    col=mix(col,vec3(.32,.15,.06),tear*.55);
    col=mix(col,vec3(.02),hole);
    col*=1.-.45*seam; col=mix(col,vec3(.04),ties*.75);
    pkRough=.84-.22*streak-.20*foot+.10*(n2.b-.5); pkNK=1.1;
    #ifdef PK_REAL_concrete
    if(ck>0.) pkRough=mix(pkRough,cs.rough-.22*streak-.20*foot,ck);
    #endif
    pkHgt=(n2.b-.5)*.0015-seam*.003-ties*.005-hole*.02;
    diffuseColor.rgb=col;
  `, { real: ['concrete'] });
}

// 5b. Coursed granite masonry retaining wall (terrace lifts along Findlay and the summit edge)
export function masonryWall(M) {
  const scan = M.stone || M.wall || M.floor;
  const mat = new THREE.MeshStandardMaterial({ map: scan.map, normalMap: scan.normalMap, roughness: 0.86, metalness: 0.0 });
  return worldSurface(mat, 'masonry-wall', `
    if(pkUp>.5){ vec3 g2=pkMicro(pkP/1.9,1.9); vec4 nz=texture2D(pkNoise,pkP*.14);
      diffuseColor.rgb=vec3(.36,.35,.33)*mix(vec3(1.),g2,.8)*(.85+.3*nz.r); pkRough=.8;
      #ifdef PK_REAL_masonry
      if(pkmasonry_on>0.){ pkRS ms=pkmasonryAt(pkP*pkmasonryT,pkdx*pkmasonryT,pkdy*pkmasonryT);
        diffuseColor.rgb=mix(diffuseColor.rgb,ms.col*(.85+.3*nz.r)*mix(1.,ms.ao,.25),pkmasonry_on);
        pkRough=mix(pkRough,ms.rough,pkmasonry_on); pkMN.xy=mix(pkMN.xy,ms.nrm.xy,pkmasonry_on); }
      #endif
    }
    else diffuseColor.rgb=pkMasonry(pkP,vWPosAO.y,pkPx,pkMicro(pkP/1.9,1.9));
  `, { masonry: true, real: ['masonry'] });
}

// 6. Painted HK railings & roadside barriers (off-white or municipal green enamel with chalking & joint wear)
export function paintedRailing(M, r, g, b, tag = 'rail') {
  const scan = M.paint ? M.paint(0.5, 0.5, 0.5) : M.floor;
  const mat = new THREE.MeshStandardMaterial({ map: scan.map, normalMap: scan.normalMap, color: srgb(r, g, b), roughness: 0.48, metalness: 0.18 });
  const m = worldSurface(mat, 'painted-railing', `
    vec4 n1=texture2D(pkNoise,pkP*.18), n2=texture2D(pkNoise,pkP*1.2+.3);
    float chalk=smoothstep(.35,.75,n1.r)*(.16+.24*pkUp);
    vec3 col=mix(diffuseColor.rgb,vec3(dot(diffuseColor.rgb,vec3(.3,.6,.1)))*1.1+.04,chalk);
    col*=.86+.26*n1.g;
    float chip=smoothstep(.16,.07,n2.a)*smoothstep(.55,.78,n1.g);
    col=mix(col,vec3(.24,.12,.06),chip*.55);
    pkRough=mix(.42+.14*n2.b+.18*chalk,.82,chip); pkMetal=mix(.22,.05,chip); pkNK=.45;
    pkHgt=(n2.b-.5)*.0004-chip*.001;
    diffuseColor.rgb=col;
  `);
  m.name = 'Peak ' + tag;
  return m;
}

// 6b. Painted tongue-and-groove boarding of the plaza kiosks (PHOTO-peak: the kiosk walls were one flat slate
// panel): vertical boards 0.14 m wide with a V groove between them, each board its own shade of the paint,
// brush drag down the grain, chalked and scuffed toward the foot, dust in the grooves.
export function kioskBoarding(M, r, g, b) {
  // no base map: a scan's own plank or tile lines would cross the boards
  const mat = new THREE.MeshStandardMaterial({ color: srgb(r, g, b), roughness: 0.5, metalness: 0.0 });
  const m = worldSurface(mat, 'kiosk-boards', `
    float far=smoothstep(.01,.06,pkPx);
    float bx=pkP.x/.14, id=floor(bx), f=fract(bx);
    float groove=(1.-smoothstep(.0,.07+pkPx*4.,min(f,1.-f)))*(1.-far)*(1.-pkUp);
    vec4 n1=texture2D(pkNoise,vec2(pkP.x*.9,pkP.y*.07)), n2=texture2D(pkNoise,pkP*.23+.4);
    vec3 grain=vec3(.82+.36*texture2D(pkNoise,vec2(pkP.x*3.1,pkP.y*.37)).g); // brush drag down the board
    vec3 col=diffuseColor.rgb*(.82+.3*pkH1(vec2(id,3.)))*mix(vec3(1.),grain,.3)*(.9+.2*n1.r);
    float t=clamp(vWPosAO.y-floor(vWPosAO.y/4.)*4.,0.,4.);
    float foot=smoothstep(.7,0.,t)*(.5+.5*n2.g)*(1.-pkUp);
    float chalk=smoothstep(.45,.8,n2.r)*.22;
    col=mix(col,vec3(dot(col,vec3(.3,.6,.1)))*1.25+.02,chalk);
    col=mix(col,vec3(.16,.14,.11),foot*.45);
    col*=1.-.55*groove;
    pkRough=.46+.2*chalk+.3*foot+.2*groove+.1*(n1.g-.5); pkNK=.5;
    pkMN.x+=(f<.5?1.:-1.)*groove*.9;
    diffuseColor.rgb=col;
  `);
  m.name = 'Peak kiosk-boards';
  return m;
}

// 7. Standing-seam architectural metal canopies & tram shed roofing
export function canopyMetal(M, r, g, b, tag = 'canopy-metal') {
  const scan = M.floor;
  const mat = new THREE.MeshStandardMaterial({ map: scan.map, normalMap: scan.normalMap, color: srgb(r, g, b), roughness: 0.36, metalness: 0.68 });
  const m = worldSurface(mat, 'canopy-metal', `
    float far=smoothstep(.02,.12,pkPx);
    vec4 n1=texture2D(pkNoise,pkP*.11), n2=texture2D(pkNoise,pkP*.75);
    float rib=pkAA(abs(fract(pkP.x/.45)-.5)*.45,.018,pkPx)*(1.-far);
    float streak=smoothstep(.52,.82,texture2D(pkNoise,vec2(pkP.x*.4,pkP.y*.06)).g);
    vec3 col=diffuseColor.rgb*(.84+.28*n1.r)*(1.-.26*rib)*(1.-.20*streak);
    pkRough=.32+.12*(n2.b-.5)+.24*streak; pkMetal=.68*(1.-.45*streak); pkNK=.35;
    pkHgt=rib*.004+(n2.b-.5)*.0004;
    diffuseColor.rgb=col;
  `);
  m.name = 'Peak ' + tag;
  return m;
}

// 8. Hong Kong ceramic/porcelain tiled building fronts with mortar grid & wall-foot grime
export function tiledFacade(M, r, g, b, tag = 'tile-facade') {
  const scan = M.plaster || M.wall || M.floor;
  const mat = new THREE.MeshStandardMaterial({ map: scan.map, normalMap: scan.normalMap, color: srgb(r, g, b), roughness: 0.56, metalness: 0.04 });
  return worldSurface(mat, tag, `
    float far=smoothstep(.02,.10,pkPx);
    vec2 unit=vec2(.36,.18);
    vec2 q=pkP/unit; q.x+=.5*mod(floor(q.y),2.);
    vec2 id=floor(q), f=fract(q), e=min(f,1.-f)*unit;
    float joint=pkAA(min(e.x,e.y),.004,pkPx)*(1.-far);
    float h=pkH1(id);
    vec3 grain=pkMicro(pkP/1.8,1.8);
    vec4 n1=texture2D(pkNoise,pkP*.065), n2=texture2D(pkNoise,pkP*.31+.2);
    vec3 col=diffuseColor.rgb*(.88+.22*h)*(.88+.24*n1.r)*mix(vec3(1.),grain,.45);
    float t=fract(vWPosAO.y/4.0)*(1.-pkUp)+pkUp;
    float foot=smoothstep(.26,0.,t)*(.5+.5*n2.g)*(1.-pkUp);
    float streak=smoothstep(.55,.85,texture2D(pkNoise,vec2(pkP.x*.45,pkP.y*.03)).g)*(1.-pkUp);
    col*=1.-.32*foot; col*=1.-.22*streak;
    col=mix(col,vec3(.18,.17,.15),joint*.72);
    pkRough=.50+.14*(h-.5)+.28*foot+.16*joint; pkNK=.4;
    pkHgt=-joint*.0025+(h-.5)*.0005;
    diffuseColor.rgb=col;
  `);
}

// 9. Fractured HK granite rock-cut face (Lugard uphill cuts, Tram Gorge, Hairpin core)
export function rockCutMaterial(M, far = false) {
  const scan = M.stone || M.floor;
  const mat = new THREE.MeshStandardMaterial({ map: scan.map, normalMap: scan.normalMap, roughness: 0.92, metalness: 0.0 });
  return worldSurface(mat, far ? 'rock-cut-far' : 'rock-cut', `
    vec3 grain=pkMicro(pkP/2.8,2.8);
    vec4 n1=texture2D(pkNoise,pkP*.04), n2=texture2D(pkNoise,vec2(pkP.x*.12,pkP.y*.38+.3)), n3=texture2D(pkNoise,pkP*.011);
    float strata=smoothstep(.28,.72,n2.r*.6+n2.g*.4);
    float cleft=smoothstep(.68,.90,n2.a)*smoothstep(.35,.75,n1.b);
    vec3 col=mix(vec3(.24,.24,.23),vec3(.31,.30,.28),strata)*mix(vec3(1.),grain*vec3(.8,.85,.95),.7)*(.82+.3*n1.r);
    #ifdef PK_REAL_rock
    // the scan, projected three ways on the mesh's smoothed normal so the facets of the skin do not show
    pkRS rs; float rk=pkrock_on;
    if(rk>0.){ vec3 sN=normalize((vec4(vNormal,0.)*viewMatrix).xyz); vec3 gS=normalize(mix(pkGN,sN,.7));
      rs=pkrockTri(pkPos,gS,pkdPx,pkdPy,pkV);
      col=mix(col,rs.col*(.92+.16*strata)*mix(1.,rs.ao,.45),rk); pkWN=rs.nrm; pkWK=rk; }
    #endif
    // (round 9) the scan's lichen is one scale: over a few metres the face is in turn clean pale stone, grey
    // weathered stone and stone the lichen has taken, as a cut that dries unevenly is
    { vec4 mac=texture2D(pkNoise,pkP*.21+.37); float lum=dot(col,vec3(.3,.59,.11));
      col=mix(col,vec3(lum)*vec3(1.08,1.04,.98),smoothstep(.42,.7,mac.r)*.6);
      col*=mix(.74,1.16,smoothstep(.25,.75,mac.g*.6+n1.b*.4)); }
    col=mix(col,vec3(.27,.23,.18),smoothstep(.66,.88,n3.g)*.22);
    float steepK=1.-smoothstep(.12,.4,abs(pkGN.y));
    float streak=smoothstep(.55,.8,texture2D(pkNoise,vec2(pkP.x*.09,pkP.y*.012)).r)*(1.-pkUp)*steepK;
    col*=1.-.3*streak;
    float up=smoothstep(.5,.85,abs(pkGN.y));
    float moss=max(smoothstep(.42,.72,n1.g*.7+n3.r*.5)*smoothstep(.25,.75,pkUp+.35*n3.b),up*smoothstep(.5,.78,n1.g+n3.b*.4)*.45);
    // ledges and slopes too gentle to stay bare hold soil, grass and fern
    float ledge=smoothstep(.3,.55,abs(pkGN.y))*smoothstep(.42,.7,n1.a+n3.b*.3);
    col*=1.-.3*smoothstep(.3,.6,abs(pkGN.y))*(1.-pkUp*.5); // a ledge holds dirt and stays damp
    col=mix(col,mix(vec3(.085,.07,.052),vec3(.05,.065,.032),smoothstep(.35,.7,n1.g))*(.7+.6*n2.b),ledge*.45);
    // a shelf wide enough to stand on holds a pocket of soil and moss whatever the noise says
    col=mix(col,mix(vec3(.075,.062,.045),vec3(.045,.062,.028),smoothstep(.3,.7,n2.b))*(.8+.5*n1.r),smoothstep(.75,.95,pkGN.y)*.7);
    col=mix(col,vec3(.04,.058,.026)*(.75+.6*n2.b)*(.8+.4*n3.r),moss*.75);
    col*=1.-.26*cleft;
    // bedding: dark partings every 1.1 m (matching the ledges of the cut) and alternating beds of paler stone
    float bedY=pkP.y+(n1.r-.5)*.5+pkP.x*.035, bed=fract(bedY/1.1), side=1.-pkUp;
    float parting=smoothstep(.0,.05,bed)*(1.-smoothstep(.06,.16,bed))*side;
    col*=mix(1.,.95+.08*smoothstep(.35,.65,fract(bedY/2.2+n3.g*.4)),side*(1.-moss));
    col*=1.-.2*parting*(1.-moss*.6)*smoothstep(.35,.6,n3.a);
    // black lichen and seepage: the dark weathering crust an old cut wears, heaviest under the ledges
    { float crust=smoothstep(.5,.78,n3.b*.6+n1.r*.4)*side; col=mix(col,col*vec3(.42,.43,.45),crust*.7); }
    // fracture relief: two noise channels stand in for the slope of the broken face, the partings undercut
    vec4 n4=n2.gbar;
    pkMN.xy+=(n4.rg-.5)*1.5+(n1.gb-.5)*.9-vec2(0.,parting*.8)*side;
    col*=.86+.3*n4.b;
    pkRough=.90+.06*(n2.b-.5); pkNK=1.2;
    #ifdef PK_REAL_rock
    if(rk>0.){ pkRough=mix(pkRough,rs.rough,rk*(1.-moss*.6)); pkWK=rk*(1.-.5*moss)*(1.-.6*ledge); }
    #endif
    pkHgt=(n2.g-.5)*.012-cleft*.012-parting*.01;
    diffuseColor.rgb=col;
  `, { far, smooth: true, real: ['rock'], tri: ['rock'] });
}

// 10. Sprayed-concrete cut slope with soil-nail heads (round 4: it was a pale green wire grid with white plates,
// which read as a drawn pattern from the road). A Hong Kong roadside slope is grey shotcrete sprayed in lumpy
// lifts: dark runs from the crest and below each weep pipe, algae where the water sits, an earth wash, and
// square concrete nail heads in staggered rows that weather with the face (a shade lighter, a shadow under the
// lower lip, a stain below). The wire net over it is a faint dark diamond from a few metres and gone beyond.
export function slopeNettingMaterial(M) {
  const scan = M.stone || M.floor;
  const mat = new THREE.MeshStandardMaterial({ map: scan.map, normalMap: scan.normalMap, roughness: 0.88, metalness: 0 });
  return worldSurface(mat, 'slope-net', `
    float far=smoothstep(.02,.12,pkPx);
    vec3 grain=pkMicro(pkP/2.2,2.2);
    vec4 n1=texture2D(pkNoise,pkP*.08), n2=texture2D(pkNoise,pkP*.36), n3=texture2D(pkNoise,vec2(pkP.x*.31,pkP.y*.021));
    vec3 shot=vec3(.33,.32,.295)*mix(vec3(1.),grain,.85)*(.80+.34*n1.r);
    #ifdef PK_REAL_concrete
    pkRS cs; float ck=pkconcrete_on;
    if(ck>0.){ cs=pkconcretePx(pkP*pkconcreteT,pkdx*pkconcreteT,pkdy*pkconcreteT,pkVt);
      shot=mix(shot,cs.col*(.78+.36*n1.r)*mix(1.,cs.ao,.3),ck); pkMN.xy=mix(pkMN.xy,cs.nrm.xy*1.25,ck); }
    #endif
    float run=smoothstep(.48,.84,n3.g), alg=smoothstep(.56,.82,n1.g+.22*run);
    shot*=1.-.30*run;
    shot=mix(shot,vec3(.20,.145,.095)*(.8+.4*n2.r),smoothstep(.60,.86,n1.b)*.26);
    shot=mix(shot,vec3(.075,.10,.045)*(.7+.6*n2.b),alg*.52);
    // soil-nail heads: 0.3 m square, rows 1.6 m apart, every other row shifted half a bay
    float rowN=floor(pkP.y/1.6);
    vec2 ap=vec2((fract(pkP.x/2.+.5*mod(rowN,2.))-.5)*2.,(fract(pkP.y/1.6)-.5)*1.6);
    float hd=max(abs(ap.x),abs(ap.y)), head=1.-smoothstep(.15,.155+pkPx,hd);
    float lip=(1.-smoothstep(.0,.05,abs(ap.y+.17)))*step(abs(ap.x),.16)*(1.-head);
    float tear=exp(-ap.x*ap.x*70.)*step(ap.y,-.15)*smoothstep(-.78,-.15,ap.y)*(.5+.5*n2.g);
    // weep pipes midway between the heads, each with its run
    vec2 wp=vec2((fract(pkP.x/2.+.5*mod(rowN,2.)+.5)-.5)*2.,(fract(pkP.y/1.6)-.5)*1.6-.3);
    float hole=pkAA(length(wp),.04,pkPx)*(1.-far);
    float wrun=exp(-wp.x*wp.x*110.)*step(wp.y,0.)*smoothstep(-1.,0.,wp.y)*(.45+.55*n2.b);
    vec3 col=mix(shot,shot*1.16+vec3(.012),head*.8);
    col*=1.-.42*lip; col=mix(col,vec3(.17,.12,.075),tear*.42); col=mix(col,vec3(.06,.075,.04),wrun*.5);
    col=mix(col,vec3(.015),hole);
    vec2 muv=vec2(pkP.x+pkP.y, pkP.x-pkP.y)/.16, mf=abs(fract(muv)-.5)*.16;
    float wire=pkAA(min(mf.x,mf.y),.003,pkPx)*(1.-smoothstep(.004,.02,pkPx))*(1.-head);
    col=mix(col,col*.5,wire*.6);
    pkRough=.9-.16*run-.1*alg; pkMetal=0.; pkNK=1.1;
    pkHgt=head*.02+(n2.b-.5)*.004+(n1.r-.5)*.006-hole*.02;
    diffuseColor.rgb=col;
  `, { real: ['concrete'] });
}

// Warm inhabited shopfront backing behind breakable glass panes (generic shelving & warm depth, zero brand text)
export function shopfrontInteriorMaterial(M) {
  const scan = M.plaster || M.floor;
  const mat = new THREE.MeshStandardMaterial({ map: scan.map, roughness: 0.65, metalness: 0.0 });
  return worldSurface(mat, 'shop-interior', `
    vec2 q=pkP/vec2(1.4,2.8);
    vec2 id=floor(q), f=fract(q);
    float shelf=step(.12,abs(fract(pkP.y/.48)-.5));
    float item=step(.28,pkH1(floor(pkP*vec2(5.5,2.1))));
    vec4 nz=texture2D(pkNoise,pkP*.3);
    vec3 warm=mix(vec3(.24,.18,.13),vec3(.48,.38,.27),shelf*item);
    warm*=.78+.36*pkH1(id);
    float mullion=pkAA(min(f.x,1.-f.x)*1.4,.035,pkPx);
    diffuseColor.rgb=mix(warm,vec3(.10,.10,.11),mullion);
    pkRough=.65+.15*nz.b; pkHgt=0.;
  `, { emit: 'totalEmissiveRadiance+=diffuseColor.rgb*.95;' });
}

// Aerial perspective of the backdrop (PHOTO-peak): the humid air between the summit and the harbour. The far
// surfaces fade into the scene's own fog colour (so every weather and the night carry it) with the distance
// through the air, which is densest at sea level; a little of the sun's light is scattered toward the eye
// when looking its way. The photographed sky ends in the same fog colour at the horizon, so the sea, the far
// shore and the ridges meet it without an edge. Values: PEAK_HAZE in src/peak_hill_config.js.
const hz = (v) => v.toFixed(7);
export const FAR_HAZE_GLSL = `
#ifdef USE_FOG
{ vec3 hzRay=vPkFarW-cameraPosition; float hzD=length(hzRay);
  float hzH=max(0.,.5*(vPkFarW.y+cameraPosition.y)-(${hz(PEAK_HILL.harbourY)}));
  float hzT=exp(-hzD*${hz(PEAK_HAZE.density)}*exp(-hzH/${hz(PEAK_HAZE.scaleHeight)}));
  vec3 hzC=fogColor*vec3(${PEAK_HAZE.tint.map((v) => hz(v * PEAK_HAZE.level)).join(',')});
  #if NUM_DIR_LIGHTS > 0
  hzC+=directionalLights[0].color*(${hz(PEAK_HAZE.sun)}*pow(max(dot(normalize(-vViewPosition),directionalLights[0].direction),0.),4.));
  #endif
  gl_FragColor.rgb=mix(hzC,gl_FragColor.rgb,hzT); }
#endif`;

// Lightweight world-position shader hook for distant backdrop materials (skips withAO / giVol so out-of-bounds
// texels never smear across 4 km harbour/skyline views and saves fragment texture lookups on tablet).
export function farSurface(m, tag, compile) {
  m.customProgramCacheKey = () => 'pk-far-' + tag;
  m.userData.noShadow = true;
  m.userData.noReceiveShadow = true;
  m.userData.noAOMesh = true;
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vPkFarW;')
      .replace('#include <project_vertex>', 'vPkFarW = (modelMatrix * vec4(transformed, 1.0)).xyz;\n#include <project_vertex>');
    s.fragmentShader = s.fragmentShader
      .replace('#include <clipping_planes_pars_fragment>', '#include <clipping_planes_pars_fragment>\nvarying vec3 vPkFarW;');
    compile(s);
    s.fragmentShader = s.fragmentShader.replace('#include <fog_fragment>', FAR_HAZE_GLSL + '\n#include <fog_fragment>');
  };
  return m;
}

// Victoria Harbour & South China Sea water sheet
export function harbourWaterMaterial(M) {
  const waves = M.water?.normalMap || null;
  const noiseTex = parkNoise();
  const m = farSurface(new THREE.MeshStandardMaterial({
    color: srgb(0.06, 0.18, 0.27), // (0.085, 0.23, 0.33 until round 9) round 7: the harbour is blue-green water under a clear sky, not a mirror of the haze
    normalMap: waves,
    roughness: 0.34,
    metalness: 0.06,
    envMapIntensity: 0.26, // (0.42 mirrored the white horizon: from the summit the harbour was a pale strip)
  }), 'harbour', (s) => {
    s.uniforms.pkNoise = { value: noiseTex };
    s.fragmentShader = s.fragmentShader
      .replace('#include <clipping_planes_pars_fragment>', '#include <clipping_planes_pars_fragment>\nuniform sampler2D pkNoise;')
      .replace('#include <map_fragment>', '#include <map_fragment>\n{ vec4 w=texture2D(pkNoise,vPkFarW.xz*.0012), w2=texture2D(pkNoise,vPkFarW.xz*.00031+.4);\n  float slick=smoothstep(.52,.7,w2.g*.7+w.b*.3);\n  float gust=smoothstep(.3,.7,texture2D(pkNoise,vPkFarW.xz*.0046+.2).a*.6+w.g*.4);\n  diffuseColor.rgb*=(.7+.5*w.r)*mix(.78,1.1,gust)*mix(1.,1.35,slick); pkSlick=slick; }')
      .replace('#include <common>', '#include <common>\nfloat pkSlick=0.;')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=mix(.42,.16,pkSlick);');
  });
  m.name = 'Peak Harbour';
  return m;
}
