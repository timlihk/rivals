// Materials of The Peak's backdrop (world-space, no UVs, filtered so nothing shimmers at 1-5 km):
//   canopyHill   the wooded hillside: tree crowns from the tiling cell noise, lit by a bump from their shape,
//                dark gaps between them, species tints, granite on the steepest faces, and street blocks on
//                the flat waterfront land (attribute aLand)
//   cityFacade   towers of Central, the Mid-Levels and Kowloon from the façade batch attributes (colour and
//                hk = style, seed, floor height, base y): curtain walls, ribbon windows, residential punched
//                windows and stone fronts, every grid box-filtered against the pixel footprint
import * as THREE from 'three';
import { parkNoise } from './oceanpark_noise.js';
import { farSurface, realGlsl } from './peak_materials.js';
import { bindSurfaces } from './peak_real_state.js';
import { WX_UNIFORMS } from './weather_surface.js';
import { PEAK_CITY_NIGHT as CN } from './config_night.js';

// The city's paint (PHOTO-peak): share of the palette's saturation kept, albedo scale, light left at street level.
// Round 7: shadeShare of the towers stand partly in a neighbour's shadow (up to shadeTop metres up the wall, at
// shadeLevel of the light with a blue cast): the far meshes take no shadow map, and a city lit evenly from the
// street to the roof read as a model in fog. glassDark scales the curtain walls (from above they mirror the
// darker sky and the streets, not the horizon).
// Against "small flat-shaded pastel boxes": albedo 0.8 -> 0.6 and glassDark 0.62 -> 0.5 (a city
// under a midday sun is darker than the sky behind it), larger window openings on the painted towers, and
// sideShade: the level a wall turned away from the sun falls to, with a blue cast (the far meshes are lit by the
// same high ambient as the play area, which left a tower's four sides nearly one tone).
export const FAR_CITY = Object.freeze({ saturation: 0.66, albedo: 0.6, streetShade: 0.4, streetTop: 95,
  shadeShare: 0.62, shadeTop: 150, shadeLevel: 0.4, glassDark: 0.5, sideShade: 0.5 });

const PULSE = `
float pkInt(float x,float d){return floor(x)*d+max(fract(x)-(1.-d),0.);}
float pkBox(float x,float w,float d){w=max(w,1e-3);return (pkInt(x+.5*w,d)-pkInt(x-.5*w,d))/w;}
float pkHash3(vec3 p){return fract(sin(dot(p,vec3(12.9898,78.233,37.719)))*43758.5453);}
`;

const CANOPY = `
  vec2 wp=vPkFarW.xz;
  vec3 nW=normalize((vec4(normal,0.)*viewMatrix).xyz);
  float fp=length(fwidth(wp));
  vec2 wgx=dFdx(wp), wgy=dFdy(wp);
  float bumpK=1.-smoothstep(1.2,5.,fp);
  const float e=.8;
  vec2 s1=wp/61., s2=vec2(wp.y,-wp.x)/43.+.37;
  float h1=texture2D(pkNoise,s1).a, h2=texture2D(pkNoise,s2).a;
  float h1x=texture2D(pkNoise,s1+vec2(e/61.,0.)).a, h1z=texture2D(pkNoise,s1+vec2(0.,e/61.)).a;
  float h2x=texture2D(pkNoise,s2+vec2(0.,-e/43.)).a, h2z=texture2D(pkNoise,s2+vec2(e/43.,0.)).a;
  float c1=1.-smoothstep(.05,.72,h1), c2=1.-smoothstep(.05,.72,h2);
  float crown=max(c1,c2*.9);
  vec2 g=vec2((h1-h1x)+(h2-h2x)*.9,(h1-h1z)+(h2-h2z)*.9)/e*3.2*bumpK;
  vec4 sp=texture2D(pkNoise,wp/37.+.61), big=texture2D(pkNoise,wp/520.);
  vec4 mid=texture2D(pkNoise,wp/173.+.21);
  vec3 veg=vColor.rgb*(.82+.36*big.r);
  // stands of different woodland (pale shrubland on the spurs, dark evergreen in the gullies) and the
  // shade the gullies hold in the afternoon
  veg=mix(veg,veg*vec3(1.28,1.2,.8),smoothstep(.55,.75,mid.b)*.7);
  veg=mix(veg,veg*vec3(.6,.74,.7),smoothstep(.5,.25,mid.r)*.75);
  veg*=mix(.7,1.12,smoothstep(.2,.7,mid.g));
  veg=mix(veg,veg*vec3(1.35,1.22,.72),smoothstep(.55,.8,sp.r)*.8);
  veg=mix(veg,veg*vec3(.72,.86,.8),smoothstep(.6,.85,sp.g)*.6);
  // far slopes (the ridges behind Kowloon, the island's flanks): beyond the crowns' bump the hillside was one flat
  // tone, a cut-out. Spurs and gullies from the large noise turn the normal, so the sun models them, and the
  // gullies hold darker, bluer woodland.
  { float farK=smoothstep(2.5,9.,fp)*(1.-clamp(vPkLand,0.,1.));
    vec2 q=wp/640.; const float e2=.012;
    float r0=texture2D(pkNoise,q).g+.5*texture2D(pkNoise,q*2.3+.4).r;
    float rx=texture2D(pkNoise,q+vec2(e2,0.)).g+.5*texture2D(pkNoise,(q+vec2(e2,0.))*2.3+.4).r;
    float rz=texture2D(pkNoise,q+vec2(0.,e2)).g+.5*texture2D(pkNoise,(q+vec2(0.,e2))*2.3+.4).r;
    g+=vec2(r0-rx,r0-rz)/e2*.065*farK;
    veg*=mix(vec3(1.),mix(vec3(.62,.72,.8),vec3(1.16,1.12,.94),smoothstep(.45,1.05,r0)),farK); }
  float shade=mix(.42,1.18,mix(.62,crown,bumpK*.9+.1));
  veg*=shade;
  float steep=smoothstep(.6,.38,nW.y)*smoothstep(.35,.65,big.g+sp.b*.3);
  vec3 rock=vec3(.21,.19,.16)*(.7+.6*sp.b);
  vec3 col=mix(veg,rock,steep*.85);
  // close to the walks the ground under the trees is leaf litter, moss and low growth, not a green sheet
  { float nearK=1.-smoothstep(.04,.5,fp); vec4 lt=texture2D(pkNoise,wp/2.7);
    vec3 litter=mix(vec3(.16,.12,.08),vec3(.096,.136,.056),smoothstep(.35,.65,lt.r))*(.55+.9*lt.g);
    #ifdef PK_REAL_litter
    // the scanned woodland floor (leaf litter over soil), hex-tiled, with the old patches of moss kept as a tint
    if(pklitter_on>0.&&nearK>.01){ pkRS ls=pklitterHex(wp*pklitterT,wgx*pklitterT,wgy*pklitterT);
      vec3 sc=ls.col*mix(1.,ls.ao,.7)*mix(vec3(1.),vec3(.75,1.15,.7),smoothstep(.45,.7,lt.r)*.6);
      litter=mix(litter,sc,pklitter_on); g=mix(g,ls.nrm.xy*.6,pklitter_on*nearK); }
    #endif
    // under a closed canopy the floor is in deep shade: the gaps between the crowns read as depth, not as a grey bank
    // (round 7) and the sun reaches it only as flecks: this surface takes no shadow map, so the canopy's shade is
    // drawn here, broad and soft, with small bright patches where a gap lets the light down
    float fleck=smoothstep(.6,.78,lt.b*.6+texture2D(pkNoise,wp/9.3+.17).g*.4);
    col=mix(col,litter*vec3(.42,.5,.38)*mix(.4,1.25,fleck),nearK*.92); }
  // a few landslip scars: pale soil running downhill
  col=mix(col,vec3(.34,.27,.19)*(.8+.4*sp.b),smoothstep(.8,.9,mid.a)*smoothstep(.55,.8,big.b)*.7);
  float urb=clamp(vPkLand,0.,1.);
  if(urb>.01){
    vec2 cell=floor(wp/vec2(62.,41.));
    float street=max(pkBox(wp.x/62.,fp/62.,.14),pkBox(wp.y/41.,fp/41.,.2));
    float park=step(.86,pkHash3(vec3(cell,4.)));
    vec3 blk=vec3(.135,.13,.12)*(.75+.5*pkHash3(vec3(cell,1.)));
    blk=mix(blk,vec3(.04,.065,.028),park);
    col=mix(col,mix(blk,vec3(.07,.07,.075),street),urb);
    g*=1.-urb;
  }
  diffuseColor.rgb=col;
  pkGrad=g;
`;

export function canopyHillMaterial() {
  const noiseTex = parkNoise();
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.93, metalness: 0.0 });
  m.name = 'Peak Canopy Hill';
  return farSurface(m, 'canopy-hill', (s) => {
    s.uniforms.pkNoise = { value: noiseTex };
    bindSurfaces(s, ['litter']);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aLand;\nvarying float vPkLand;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPkLand=aLand;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D pkNoise;\nvarying float vPkLand;\nvec2 pkGrad=vec2(0.);' + PULSE + realGlsl({ real: ['litter'] }))
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        { vec3 nW=normalize((vec4(normal,0.)*viewMatrix).xyz);
          nW=normalize(nW+vec3(pkGrad.x,0.,pkGrad.y)*(.4+.6*nW.y));
          normal=normalize((viewMatrix*vec4(nW,0.)).xyz); }`)
      // the canopy needs the interpolated normal, so it runs after normal_fragment_begin (diffuseColor is read
      // only by the lights further down)
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n{' + CANOPY + '}');
  });
}

const FACADE = `
  vec3 N=normalize(cross(dFdx(vPkFarW),dFdy(vPkFarW)));
  float wall=1.-step(.7,abs(N.y));
  float u=abs(N.x)>abs(N.z)?vPkFarW.z:vPkFarW.x;
  float y=vPkFarW.y-vPkHk.w;
  float st=mod(vPkHk.x,8.)+.5;
  float fl=max(vPkHk.z,2.6);
  vec2 fw=fwidth(vec2(u,y))+1e-3;
  // one building, one character: how mirror-like its glass is, its bay, the depth of its spandrel
  float bh=pkHash3(vec3(vPkHk.y,3.,1.)), bh2=pkHash3(vec3(vPkHk.y,7.,2.));
  float glass=0.,bay=0.,colW=1.5;
  if(st>6.){
    glass=0.;
  }else if(st<1.){
    colW=mix(1.3,3.2,bh2);
    glass=(1.-pkBox(u/colW,fw.x/colW,.07))*(1.-pkBox(y/fl,fw.y/fl,mix(.16,.42,bh)));
    bay=pkBox(u/(colW*6.),fw.x/(colW*6.),.08)*step(.6,bh2);
  }else if(st<2.){
    colW=1.8;
    glass=pkBox(y/fl+.2,fw.y/fl,mix(.4,.6,bh))*(1.-pkBox(u/colW,fw.x/colW,.07));
  }else if(st<3.){
    colW=2.4;
    glass=pkBox(y/fl+.1,fw.y/fl,.56)*pkBox(u/colW,fw.x/colW,.7);
    bay=pkBox(u/10.5,fw.x/10.5,.16);
  }else{
    colW=3.3;
    glass=pkBox(y/fl+.15,fw.y/fl,.56)*pkBox(u/colW,fw.x/colW,.52);
  }
  float fine=1.-smoothstep(.25,.9,max(fw.x/colW,fw.y/fl));
  float hsh=pkHash3(vec3(floor(u/colW),floor(y/fl),vPkHk.y));
  float floorH=pkHash3(vec3(floor(y/fl),vPkHk.y,7.));
  vec3 tintC=vColor.rgb;
  float mirror=step(.5,bh);
  vec3 glassC=st<1.?tintC*mix(.8,1.5,mirror)*(.8+.3*mix(.5,hsh,fine)):vec3(.035,.05,.065)+tintC*.05;
  glassC*=.9+.2*mix(.5,floorH,fine);
  vec3 wallC=st<1.?mix(tintC*.4,vec3(.5,.5,.48),step(.72,bh2)):tintC*(.9+.14*mix(.5,floorH,fine));
  wallC*=1.-.32*bay;
  // weathering: rain streaks down the painted blocks, a darker foot, a pale band of plant floors
  float streak=pkHash3(vec3(floor(u/5.),vPkHk.y,5.));
  if(st>1.&&st<6.) wallC*=1.-.16*step(.6,streak)*smoothstep(0.,60.,y+20.);
  float grime=smoothstep(40.,0.,y)*.14;
  vec3 col=mix(wallC,glassC,glass*wall)*(1.-grime);
  vec3 roof=mix(vec3(.2,.2,.19),vec3(.25,.3,.24),step(.8,bh))*(.7+.5*pkHash3(vec3(floor(vPkFarW.xz/3.),vPkHk.y)));
  if(st>6.) roof=tintC*.9;
  col=mix(roof,col,wall);
  // a real city seen from a hill is mostly weathered concrete and grey glass: the paint and the tints are kept
  // as a hint, and the towers darken toward the street where their neighbours shade them
  col=mix(vec3(dot(col,vec3(.3,.59,.11))),col,${FAR_CITY.saturation.toFixed(2)})*${FAR_CITY.albedo.toFixed(2)};
  col*=mix(1.,${FAR_CITY.glassDark.toFixed(2)},glass*wall*step(st,1.));
  col*=mix(${FAR_CITY.streetShade.toFixed(2)},1.,smoothstep(0.,${FAR_CITY.streetTop.toFixed(1)},y))*(.86+.28*pkHash3(vec3(vPkHk.y,5.,9.)));
  // the shadow a neighbour throws up this tower's wall: one height per face of each building
  { float fh=pkHash3(vec3(vPkHk.y,floor(N.x*1.5+.5)+3.*floor(N.z*1.5+.5),17.));
    float top=(fh-${(1 - FAR_CITY.shadeShare).toFixed(2)})*${(FAR_CITY.shadeTop / FAR_CITY.shadeShare).toFixed(1)};
    float inSh=wall*(1.-smoothstep(top-4.,top+4.,y));
    col*=mix(vec3(1.),vec3(.86,.95,1.16)*${FAR_CITY.shadeLevel.toFixed(2)},inSh); }
  #if NUM_DIR_LIGHTS > 0
  { vec3 sunW=normalize((vec4(directionalLights[0].direction,0.)*viewMatrix).xyz);
    col*=mix(vec3(.86,.95,1.16)*${FAR_CITY.sideShade.toFixed(2)},vec3(1.),mix(1.,smoothstep(-.15,.3,dot(N,sunW)),wall)); }
  #endif
  diffuseColor.rgb=col;
  pkR=mix(.85,mix(.82,st<1.?mix(.3,.14,mirror):.22,glass),wall);
  pkM=wall*glass*(st<1.?mix(.2,.55,mirror):.25);
  // night (the weather's lamp colour): a hashed share of the windows lit, whole office floors at a time,
  // warm flats and cool offices; beyond the window grid's resolution the average share glows
  { float night=clamp(wxLampCol.g*.5,0.,1.);
    // PHOTO-peak: a window is about one pixel from the summit, so the lit windows are hashed on a grid no finer
    // than the pixel (each pixel is one window or one clump of them, never an averaged stripe): the city reads
    // as points of light. Offices light whole stretches of a floor, flats one window here and there.
    vec2 cs=vec2(colW,fl)*max(vec2(1.),ceil(fw/vec2(colW,fl)*.7));
    vec2 ci=floor(vec2(u,y)/cs);
    float wh=pkHash3(vec3(ci,vPkHk.y+3.)), bayH=pkHash3(vec3(floor(ci.x/4.),ci.y,vPkHk.y+9.));
    float share=${CN.share.toFixed(3)}*(.55+.9*pkHash3(vec3(vPkHk.y,11.,4.)));
    float on=st<1.5?step(1.-share*1.25,bayH)*step(.25,wh):step(1.-share,wh);
    vec3 wc=mix(vec3(${CN.warm.join(',')}),vec3(${CN.cool.join(',')}),step(.55,bh2)*step(st,1.5));
    wc=mix(wc,vec3(1.,.55,.2),step(.82,wh)*.6);                       // tungsten rooms
    vec3 sign=mix(vec3(1.,.12,.1),mix(vec3(.1,.8,1.),vec3(.2,1.,.4),step(.5,bh)),step(.45,bh2));
    wc=mix(wc,sign*1.6,step(.985,pkHash3(vec3(ci.yx,vPkHk.y+21.)))); // a neon sign or an LED screen now and then
    // near the pixel limit the window fills less of its cell: keep the light per lit pixel, not per area
    float cover=mix(1.,clamp(1.6*(colW*fl)/(cs.x*cs.y)+.5,0.,1.),1.-fine);
    float glassK=mix(.55,glass,fine);
    pkGlow=wc*glassK*wall*on*cover*night*${CN.level.toFixed(3)}*(.6+.9*wh);
    // the streets: sodium light in the haze between the towers, strongest at their feet
    pkGlow+=vec3(1.,.55,.22)*wall*night*${(CN.street ?? 0.1).toFixed(3)}*smoothstep(45.,0.,y); }
`;

export function cityFacadeMaterial() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0.0, envMapIntensity: 0.55 });
  m.name = 'Peak City Facade';
  return farSurface(m, 'city-facade', (s) => {
    s.uniforms.wxLampCol = WX_UNIFORMS.wxLampCol; // night: lit windows (zero by day)
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 hk;\nvarying vec4 vPkHk;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPkHk=hk;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec4 vPkHk;\nuniform vec3 wxLampCol;\nvec3 pkGlow=vec3(0.);\nfloat pkR=.8,pkM=0.;' + PULSE)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=pkGlow;')
      .replace('#include <color_fragment>', '#include <color_fragment>\n{' + FACADE + '}')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=pkR;')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor=pkM;');
  });
}
