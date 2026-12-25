// Central's vertical exteriors: one world-space program for every wall of the city (no UVs, two texture
// samples at most, Lambert sun and shadow). Each storey is a grid with real depth: the frame or wall is the
// front plane, the glass sits behind it, and the view ray is carried through the opening, so mullions, jambs
// and sills show their side faces, throw the sun's shadow onto the glass and slide against the rooms behind
// (ceilings with light fittings, partitions, desks, blinds; shops with their shelves). Glass mirrors the
// map's own sky plate, pane by pane with a little tilt, or the block across the street below the skyline.
import { finiteGuard } from './shader_finite.js';
import * as THREE from 'three';
import { WX_UNIFORMS } from './weather_surface.js';
import { HK_PRINCES, HK_LOOK, USE } from './hk_config.js';
import { HK_DEAD_U, HK_DEAD_GLSL } from './hk_surface.js';
import { centralSky, CENTRAL_SUN } from './hk_sky.js';
import { airU } from './pier_air.js';
import { centralShafts, shaftU } from './hk_materials.js';
import { shopFns, shopFront, shopInside, SHOP } from './hk_shopfront.js';
import { splitShopBand } from './hk_cladding_split.js';

// Fascia lettering: ten invented, generic trades (a word for what is sold, never a business name).
export const TRADES = [['書 店', 'BOOKS'], ['茶 室', 'TEA'], ['藝 廊', 'GALLERY'], ['藥 房', 'PHARMACY'], ['咖 啡', 'CAFE'], ['鐘 錶', 'WATCHES'], ['餅 店', 'BAKERY'], ['麵 家', 'NOODLES'], ['洋 服', 'TAILOR'], ['銀 行', 'BANK']];
let labels = null;
function labelTexture() {
  if (labels || typeof document === 'undefined') return labels;
  const c = document.createElement('canvas'); c.width = 2560; c.height = 64;
  const x = c.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, c.width, c.height);
  x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle';
  TRADES.forEach(([zh, en], i) => {
    x.font = '600 34px "PingFang HK","PingFang SC","Hiragino Sans GB","Microsoft JhengHei","Noto Sans CJK TC",sans-serif'; x.fillText(zh, i * 256 + 78, 33, 110);
    x.font = '600 ' + (en.length > 7 ? 22 : 27) + 'px "Helvetica Neue",Arial,sans-serif'; x.fillText(en, i * 256 + 186, 34, 118);
  });
  labels = new THREE.CanvasTexture(c); labels.anisotropy = 4;
  return labels;
}
export const claddingUniforms = { hkTime: WX_UNIFORMS.wxTime, hkLabels: { value: null }, hkRooms: { value: 1 }, hkKit: { value: 0 }, hkFarDetail: { value: 1 }, hkPlate: centralSky.plate, hkSun: { value: CENTRAL_SUN } };

const cache = new WeakMap(), plainCache = new WeakMap();
const vertex = `
attribute vec4 hk;
varying vec4 vInfo;
varying vec3 vPoint, vFace;
`;
const fragment = `
varying vec4 vInfo;
varying vec3 vPoint, vFace;
uniform sampler2D stoneMap, hkPlate;
uniform vec3 wxFillCol, hkSun;
uniform float hkRooms, hkFarDetail, hkTime, wxWet, wxRain; uniform sampler2D hkLabels, wxCover; uniform vec4 wxCoverXf;` + HK_DEAD_GLSL + `
float noiseCell(vec2 c) {
  vec3 p = fract(vec3(c.xyx)*vec3(.1031,.1030,.0973));
  p += dot(p,p.yzx+33.33);
  return fract((p.x+p.y)*p.z);
}
float vnoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(noiseCell(i),noiseCell(i+vec2(1,0)),f.x),mix(noiseCell(i+vec2(0,1)),noiseCell(i+1.),f.x),f.y);}
// A stocked shop wall: boards every 0.42 m, goods of mixed width, height and colour standing on them
// (spines, boxes, jars: no lettering), a plain frieze above 2.5 m. p in metres on the wall, id per shop.
vec3 shopStock(vec2 p, float id, float wide, float rowH) {
  if (p.y>2.52) return mix(vec3(.50,.46,.40),vec3(.30,.33,.36),step(.5,fract(id*3.7)));
  float big = 1.+2.2*step(.45,fract(id*2.9))*fract(id*6.1), fw = max(fwidth(p.x),fwidth(p.y));
  p.x /= big;
  float row = floor(p.y/rowH), fy = fract(p.y/rowH);
  float kind = noiseCell(vec2(row,id*7.3));
  float wdt = wide>0. ? wide : mix(.045,.19,kind*kind), col = floor(p.x/wdt), fx = fract(p.x/wdt);
  float h = noiseCell(vec2(col+row*31.,id));
  vec3 wood = mix(vec3(.19,.13,.085),vec3(.42,.40,.37),step(.6,fract(id*5.3)));
  if (fy<.075 || fract(p.x/1.35)<.022) return wood;
  float tall = .45+.5*noiseCell(vec2(col*1.7,row+id*3.));
  if (fy>.075+.9*tall || h<.12) return wood*.32;
  vec3 a = .5+.5*cos(6.2831*(h*1.7+id+vec3(0.,.33,.67)));
  vec3 tone = mix(vec3(.62,.54,.44),vec3(.45,.50,.55),fract(id*4.3));
  a = mix(tone,a,.16+.3*fract(id*9.1))*mix(.3,.8,noiseCell(vec2(col,row*3.+id)));
  a *= .72+.28*smoothstep(0.,.12,fx)*smoothstep(1.,.88,fx);
  return mix(a,tone*.42,smoothstep(.02,.07,fw/big));
}
// What stands against a shop's walls, by trade (the trade is the fascia's: 0 books, 1 tea, 2 gallery).
vec3 shopShelf(vec2 p, float id, float trade) {
  if (trade<.5) return shopStock(p,id,0.,.42);
  if (trade<1.5) { // tea: dark timber, rows of tins with a pale label panel, a band of drawers below
    if (p.y<.85) { vec2 d = abs(fract(p/vec2(.42,.28))-.5); return vec3(.17,.10,.055)*(1.-.5*step(.44,max(d.x,d.y)))+vec3(.3,.25,.12)*step(length(d),.05); }
    vec3 c = shopStock(p,id+3.,.24,.5);
    vec2 f = fract(vec2(p.x/.24,p.y/.5));
    c = mix(vec3(.15,.085,.045),c*vec3(1.,.72,.45),step(.2,dot(c,vec3(.33))));
    return mix(c,vec3(.62,.56,.42),step(abs(f.x-.5),.22)*step(abs(f.y-.42),.1)*step(.2,dot(c,vec3(.33))));
  }
  if (trade>2.5) {
    if (trade<3.5) return mix(vec3(.84,.87,.89),shopStock(p,id+1.,.085,.3),.5)*step(p.y,2.6)+vec3(.80,.84,.86)*step(2.6,p.y);          // pharmacy: white shelving, small packs
    if (trade<4.5) { // cafe: a menu board without words over shelves of cups and a timber counter
      if (p.y>2.05) return vec3(.045,.05,.05)+vec3(.5,.48,.4)*step(abs(fract(p.y/.11)-.5),.12)*step(noiseCell(vec2(floor(p.y/.11),floor(p.x/.8)+id)),.7)*step(.08,fract(p.x/.8))*step(fract(p.x/.8),.75);
      if (p.y<1.08) return vec3(.26,.16,.09)*(.8+.3*step(.5,fract(p.x/.14)));
      return mix(vec3(.2,.13,.08),shopStock(p,id+5.,.12,.34)*vec3(1.,.9,.75),.8);
    }
    if (trade<5.5) { // watches: dark cloth, small lit cases
      vec2 c2 = abs(fract(p/vec2(.62,.52))-.5); float cas = step(c2.x,.36)*step(c2.y,.3)*step(.5,p.y)*step(p.y,2.4);
      vec3 inC = vec3(.9,.8,.58)*(.55+.45*step(.5,noiseCell(floor(p/vec2(.62,.52))+id)))*(1.-.5*step(abs(c2.x-.17),.035)*step(c2.y,.12));
      return mix(vec3(.05,.045,.05),inC,cas);
    }
    if (trade<6.5) return mix(vec3(.30,.19,.10),shopStock(p,id+7.,.3,.38)*vec3(1.15,.8,.42)+vec3(.12,.07,.02),step(p.y,2.3)*.9);                 // bakery: racks of loaves
    if (trade<7.5) { // noodles: tiled dado, a dark red wall with pale price slips (blank)
      if (p.y<1.35) { vec2 t2 = abs(fract(p/.15)-.5); return vec3(.80,.81,.78)*(1.-.35*step(.46,max(t2.x,t2.y))); }
      return mix(vec3(.32,.07,.05),vec3(.86,.80,.62),step(abs(fract(p.x/.24)-.5),.3)*step(1.6,p.y)*step(p.y,2.35)*step(.35,noiseCell(vec2(floor(p.x/.24),id))));
    }
    if (trade<8.5) return mix(vec3(.25,.26,.30),shopStock(p,id+9.,.15,.95),.35)*vec3(.9,.95,1.1);                                             // tailor: bolts of cloth
    // bank-style hall: timber counter, glazed screens, pale stone above
    if (p.y<1.1) return vec3(.20,.12,.07)*(.8+.25*step(.04,fract(p.x/1.2)));
    if (p.y<2.2) return mix(vec3(.36,.44,.48),vec3(.10,.10,.10),step(abs(fract(p.x/1.2)-.5),.03)+step(2.14,p.y));
    return vec3(.66,.65,.62)*(1.-.3*step(abs(fract(p.x/1.2)-.5),.01));
  }
  // gallery: warm architectural plaster wall with soft spot-lit framed tonal works and dark skirting
  if (p.y<.12) return vec3(.06);
  float cellW = 2.3, cid = floor(p.x/cellW); vec2 q = vec2(fract(p.x/cellW)*cellW-cellW*.5,p.y-1.55);
  float h1 = noiseCell(vec2(cid,id)), h2 = noiseCell(vec2(cid+9.,id*3.));
  vec2 hf = vec2(.46+.36*h1,.38+.28*h2); vec2 e = abs(q)-hf;
  float wash = (.62+.38*smoothstep(2.9,1.2,p.y))*(.58+.42*exp(-q.x*q.x*1.1));
  vec3 wall = vec3(.46,.44,.41)*wash;
  if (max(e.x,e.y)>.045) return wall*(1.-.3*smoothstep(.25,0.,max(e.x,e.y)-.045)*step(q.y,0.));
  if (max(e.x,e.y)>0.) return vec3(.05,.04,.035);
  if (max(e.x,e.y)>-.085) return vec3(.66,.64,.60)*(.8+.2*wash);
  vec3 t0 = mix(vec3(.14,.17,.21),vec3(.24,.20,.16),h1), t1 = mix(vec3(.56,.52,.44),vec3(.36,.32,.28),h2);
  float grad = smoothstep(-.6,.7,q.y/hf.y+.25*(vnoise(q*5.+h1*9.)-.5));
  float stroke = .85+.3*vnoise(q*vec2(9.,14.)+h2*7.);
  return mix(t0,t1,grad)*stroke*(.75+.25*wash);
}
float box(float x,float lo,float hi,float aa){return clamp((x-lo)/aa+.5,0.,1.)*clamp((hi-x)/aa+.5,0.,1.);}
float line(float d,float w,float aa){return 1.-smoothstep(w,w+aa,abs(d));}
` + shopFns;
const SLAB1 = HK_PRINCES.slab[1].toFixed(2);
const HAZE = HK_LOOK.hazeScale.toFixed(1); // m: the height at which the haze has thinned to 1/e of its street-level density
const surface = `
float night = clamp(wxFillCol.r*4.,0.,1.);
vec3 hkN = normalize(vFace), hkEye = normalize(cameraPosition-vPoint);
vec3 hkSpec = vec3(0.), hkIn = vec3(0.), hkAmb = vec3(.15,.2,.3), hkDirt = vec3(0.), hkGnd = vec3(0.); float hkLow = 0.;
float hkSelf = 1.;
float hkFar = 0.;
if (abs(hkN.y)<0.2) {
  vec2 T = vec2(hkN.z,-hkN.x);
  float u = dot(vPoint.xz,T), y = vPoint.y-vInfo.w;
  float style = mod(vInfo.x,8.), useClass = floor(vInfo.x/8.), seed = vInfo.y;
  float b1 = noiseCell(vec2(seed,1.7)), b2 = noiseCell(vec2(seed,5.3)), b3 = noiseCell(vec2(seed,9.1));
  bool glassy = style<.5, gallery = useClass==${USE.arcade.toFixed(1)};
  float shopY = gallery && y>=${SLAB1} ? y-${SLAB1} : y;
#ifdef HK_PLAIN
  const bool shop = false; // the walls above the shop band (src/hk_cladding_split.js): the shop code compiles out
#else
  bool shop = shopY>=0. && shopY<4.6 && vInfo.w==0. && style<3. && (useClass<4.5 || gallery);
#endif
  // view ray and sun in wall space: x along the wall, y up, z into (ray) / out of (sun) the wall
  vec3 rd = vec3(-dot(hkEye.xz,T),-hkEye.y,max(dot(hkEye,hkN),.06));
  vec3 sl = vec3(dot(hkSun.xz,T),hkSun.y,dot(hkSun,hkN));
  // the storey grid: bay width W, frame hf-width m, sill and head of the opening, glass set back by g
  float FH = max(vInfo.z,2.5), W, m, sill, head, g, spandrel = 0.;
  float yy = y, gv = floor(b3*3.);
  W *= mix(.8,1.3,fract(seed*7.31)); FH *= mix(.9,1.14,fract(seed*3.17)); // no two towers share a module
  if (shop) { FH = 4.6; yy = shopY; W = 5.4; m = .11; sill = .34; head = 3.32; g = .09; }
  else if (glassy) { W = gv<.5 ? 1.2+b2*.4 : gv<1.5 ? 1.65+b2*.5 : 1.9+b2*.65; m = gv>1.5 ? .028 : .045; sill = .03; head = FH-.03; g = gv>1.5 ? .07 : .14; spandrel = gv<.5 ? .82 : gv<1.5 ? 1.15 : .55; }
  else if (style<1.5) { W = 1.35+(b2-.5)*.42; m = .04; sill = FH*(.25+.08*b1); head = FH*.88; g = .16; }
  else if (style<2.5) { W = 2.7+b2*.7; m = W*.21; sill = FH*.31; head = FH*.83; g = .2; }
  else if (style<3.5) { W = 3.6; m = 1.08; sill = FH*.22; head = FH*.78; g = .38; }
  else { W = 4.; m = 3.; sill = FH; head = FH; g = .01; }
  float us = u+(shop && hkKit>.5 ? 0. : b1*37.), bay = floor(us/W), cu = us-bay*W, fl = floor(yy/FH), cy = yy-fl*FH;
  float aa = max(fwidth(u),fwidth(vPoint.y))+1e-4;
  hkFar = smoothstep(.22,.75,aa/min(W,FH)); float share = (W-2.*m)/W*(head-sill)/FH;
  { float ay = fwidth(vPoint.y)+1e-4; share = mix(share,mix(box(cy,sill,head,ay)*(W-2.*m)/W,share,smoothstep(.3,.9,ay/FH)),hkKit); } // Central: the storey bands outlast the bays with distance
  float refuge = glassy ? step(6.,fl)*step(mod(fl+floor(b2*5.),13.+floor(b1*5.)),.5) : 0.;
  float open = box(cu,m,W-m,aa)*box(cy,sill,head,aa)*(1.-refuge);
  vec2 hit = vec2(cu,cy)+rd.xy/rd.z*g*(1.-hkFar);
  float inX = box(hit.x,m,W-m,aa), inY = box(hit.y,sill,head,aa);
  float onGlass = mix(open*inX*inY,share,hkFar);
  open = mix(open,share,hkFar);
  float fin = 0., finLit = 0.;
  if (hkKit>.5 && glassy && !shop && b1>.35) { // fins standing off the mullions: they hide the far part of each bay from the side
    float fd = mix(.16,.42,b2), cov = abs(rd.x)/rd.z*fd, du = rd.x>0. ? cu : W-cu;
    fin = mix(step(du,cov)*(1.-refuge),min(cov/W,.85),hkFar); finLit = step(0.,-rd.x*sl.x)*step(0.,sl.z+.3);
    open *= 1.-fin; onGlass *= 1.-fin;
  }
  float reveal = max(open-onGlass,0.);
  bool jamb = inX<inY;
  float revLit = jamb ? step(0.,-rd.x*sl.x) : step(rd.y,0.);
  vec2 sc = hit+sl.xy/max(sl.z,.08)*g;
  float inSun = mix(box(sc.x,m,W-m,aa+.012)*box(sc.y,sill,head,aa+.012),.75,hkFar);
  hkSelf = mix(mix(1.,mix(revLit,inSun,onGlass/max(open,1e-3)),open),.25+.75*finLit,fin);
  // ---- front plane: cladding, frames, stains
  float floorTone = noiseCell(vec2(fl,seed));
  vec3 wall = vColor.rgb*(.86+.14*floorTone);
  vec3 frameC = mix(vec3(.105,.11,.115),vec3(.46,.47,.48),step(.62,b2));
  if (hkKit>.5 && glassy) frameC = b1>.82 ? vec3(.66,.65,.62) : b1<.14 ? vColor.rgb*.5+.04 : frameC; // a few towers in pale stone fins, a few with frames in the glass's own anodised colour
  if (glassy) wall = mix(frameC*(1.-.3*refuge*step(.45,fract(cy*7.))),frameC*(.75+.5*finLit),fin);
  else {
    float run = smoothstep(.45,.85,vnoise(vec2(us*2.2,y*.11)+seed))*(.5+.5*vnoise(vec2(us*7.,y*.5)));
    float under = box(cu,m-.05,W-m+.05,aa)*smoothstep(sill,sill-1.2,cy)*step(cy,sill)*noiseCell(vec2(bay,fl+seed*.7));
    wall *= mix(.82,1.06,vnoise(vec2(us,y)*.35+seed))*(1.-.22*run)*(1.-.42*under*(1.-hkFar));
    if (hkKit>.5) { float sk = smoothstep(.35,.8,vnoise(vec2(us*11.,fl*3.+seed)))*smoothstep(sill-1.6,sill,cy)*step(cy,sill)*box(cu,m-.1,W-m+.1,aa)+.6*smoothstep(.3,0.,FH-cy)*smoothstep(.4,.8,vnoise(vec2(us*6.,fl+seed))); wall *= 1.-.3*sk*(1.-hkFar)-.16*smoothstep(.45,.9,vnoise(vec2(us*.9,y*.05)+seed)); }
    if (style<1.5) wall *= 1.-.25*line(cy-sill+.04,.012,aa)*(1.-hkFar);
    if (style>1.5 && style<2.5) wall = mix(wall,wall*1.12,box(cu,m-.08,W-m+.08,aa)*line(cy-sill+.05,.045,aa)*(1.-hkFar));
  }
  if (vPoint.y<32. && !glassy) {
    vec2 panel = vec2(u/1.4+mod(floor(y/.72),2.)*.5,y/.72);
    float seam = max(line(fract(panel.x+.5)-.5,.006,aa/1.4),line(fract(panel.y+.5)-.5,.012,aa/.72))*(1.-hkFar);
    wall *= (.80+.32*texture2D(stoneMap,vec2(u,y)*.38).g)*(1.-.38*seam);
  }
  if (hkKit>.5 && style>2.5 && style<3.5) {
    float rowA = floor(y/.52); vec2 asB = vec2(u/1.1+.5*mod(rowA,2.),y/.52), af = fract(asB);
    float aj = min(min(af.x,1.-af.x)*1.1,min(af.y,1.-af.y)*.52), ashFade = 1.-hkFar;
    vec3 ashTint = mix(vec3(.98,.92,.83),vec3(.88,.87,.87),noiseCell(floor(asB)+seed));
    wall *= mix(vec3(1.),ashTint*(1.-.28*(1.-smoothstep(.005,.005+aa,aj))),ashFade);
    wall *= 1.-.28*smoothstep(.32,0.,FH-cy)*ashFade-.18*smoothstep(.24,0.,cy)*ashFade;
    wall *= mix(1.,.86,smoothstep(4.5,0.,y)*(.5+.5*vnoise(vec2(u*2.1,y*2.))));
    if (dot(hkSun,hkN)<.15) wall *= mix(vec3(1.06,1.01,.93),vec3(1.),night);
  }
  if (style>3.5) wall *= (.8+.28*vnoise(vec2(u*1.7,y*.22)))*(1.-.22*smoothstep(.7,.95,vnoise(vec2(u*9.,y*.6))));
  if (hkKit>.5 && style>3.5 && vPoint.y<4. && y<4. && abs(seed-77.)>.5) { // low walls of the square's basins: coursed stone, splashed at the foot, no brighter than granite is
    float rowB = floor(y/.4); vec2 gB = vec2(u/.8+.5*mod(rowB,2.),y/.4), fB = fract(gB); float jB = min(min(fB.x,1.-fB.x)*.8,min(fB.y,1.-fB.y)*.4);
    wall = mix(wall,vec3(dot(wall,vec3(.33))),.5)*(.96+.26*noiseCell(floor(gB)+seed))*(1.-.5*(1.-smoothstep(.004,.004+aa,jB))*(1.-hkFar));
    hkLow = 1.;
    wall *= (1.-.3*exp(-max(y,0.)*2.5)*(.4+.6*vnoise(vec2(u*1.3,2.))))*(1.-.2*smoothstep(.5,.85,vnoise(vec2(u*3.,y*.4)+seed)));
  }
  if (style>3.5 && abs(seed-78.)<.5) wall *= (.45+.55*smoothstep(.0,.6,fract(vPoint.y/.3)))*(1.-.5*line(fract(u/2.4)-.5,.02,aa/2.4)); // roof plant behind louvres
  if (vPoint.y<.5 && vInfo.w==0.) wall *= mix(vec3(.42,.43,.44),vec3(1.),smoothstep(.3,.5,vPoint.y));
  if (shop) {
    vec3 hkPier = wall;
    wall = vec3(.085,.088,.092);
    float fascia = box(cy,3.5,4.14,aa);
    if (fascia>.01) {
      float sid = noiseCell(vec2(bay,seed)), su = (cu-.35)/(W-.7);
      float pal = noiseCell(vec2(bay*3.7,seed+5.));
      vec3 hue = pal<.2 ? vec3(.92,.86,.70) : pal<.36 ? vec3(.62,.13,.10) : pal<.52 ? vec3(.10,.30,.27) : pal<.66 ? vec3(.10,.14,.26) : pal<.8 ? vec3(.80,.62,.16) : vec3(.07,.07,.075);
      float face = box(cu,.35,W-.35,aa)*box(cy,3.56,4.08,aa);
      float shut = step(noiseCell(vec2(bay*5.1,seed+9.)),mix(.13,${SHOP.shut},hkKit));
      float lettering = texture2D(hkLabels,vec2((floor(sid*10.)+.04+.92*clamp(su,0.,1.))/10.,.5+.46*clamp((cy-3.82)/.26,-1.,1.))).r;
      float fv = noiseCell(vec2(bay*4.1,seed+7.)), ink = smoothstep(.12,.36,lettering)*(1.-hkFar), pale = step(.5,dot(hue,vec3(.33)));
      vec3 glow = mix(hue,pale>.5 ? vec3(.12,.10,.08) : vec3(.98,.95,.86),ink);
      if (fv<.4 || hkKit<.5) { wall = mix(wall,glow*.5,face*fascia); hkIn += glow*face*fascia*(.42+.9*night)*(1.-.85*shut); } // a lit box
      else if (fv<.7) { // a painted board (brushed or boarded) washed by a trough lamp along its top
        float wash = smoothstep(3.5,4.08,cy), grain = fv<.55 ? .85+.3*vnoise(vec2(cu*2.,cy*60.)) : .8+.2*step(.08,fract(cu/.14));
        wall = mix(wall,glow*grain*(.2+.4*wash),face*fascia); hkIn += glow*face*fascia*wash*wash*(.12+.5*night);
        wall = mix(wall,vec3(.3),box(cy,4.08,4.13,aa)*face); hkIn += vec3(1.,.9,.7)*box(cy,4.065,4.085,aa)*face*(.5+night)*(1.-shut);
      } else { // a dark panel carrying tube letters, with their glow on it
        float tube = ink*(1.-smoothstep(.5,.8,lettering));
        if (hkKit>.5 && noiseCell(vec2(bay*7.7,seed+3.))>.6) tube *= .3+.7*step(.22,fract(sin(floor(hkTime*11.)*12.9898+bay)*43758.5)); // a tube on its way out
        vec3 tc = pale>.5 ? vec3(1.,.86,.6) : hue*2.2+.12;
        wall = mix(wall,vec3(.028)+tc*tube*.4,face*fascia); hkIn += tc*(tube*1.5+.1*smoothstep(0.,.3,lettering))*face*fascia*(.6+.9*night)*(1.-.85*shut);
      }
    }
    if (hkKit>.5 && cy<sill) { // stall riser: small glazed tiles, polished stone or timber panels; a metal kick plate and threshold at the door
      float rv = noiseCell(vec2(bay*2.3,seed+2.)), dr = step(3.6,cu);
      vec3 hue2 = rv<.5 ? vec3(.10,.26,.24) : vec3(.42,.09,.07);
      vec3 rs = rv<.36 ? mix(vec3(.07),hue2*(.8+.4*noiseCell(floor(vec2(cu/.15,cy/.113)))),box(fract(cu/.15),.07,.93,aa/.15)*box(fract(cy/.113),.09,.91,aa/.113))
        : rv<.7 ? vec3(.05,.052,.055)+.1*smoothstep(.55,.9,vnoise(vec2(cu,cy)*14.)) : vec3(.19,.1,.05)*(.7+.3*vnoise(vec2(cu*3.,cy*50.)))*(.55+.45*box(fract(cu/.9),.1,.9,aa/.9)*box(cy,.06,.28,aa));
      wall = mix(rs,vec3(.3,.3,.31)*(.8+.3*vnoise(vec2(cu*90.,cy*4.))),dr); wall = mix(wall,vec3(.5),dr*step(cy,.03));
      wall *= .45+.55*smoothstep(0.,.22,cy);
    }
    if (hkKit>.5 && cy>head && cy<3.5) wall = vec3(.16,.165,.17)*(.75+.25*step(.3,fract(cy/.06)))*(1.-.6*line(cy-3.345,.006,aa)); // the shutter box
    float sub = min(abs(cu-1.8),abs(cu-3.6)), door = step(3.6,cu);
    float bars = max(max(line(sub,.022,aa),hkKit*line(cu-3.6,.045,aa)),door*max(line(cu-4.5,.02,aa),line(cy-2.36,.02+.01*hkKit,aa))); // mullions, the door frame, meeting stiles, transom
    onGlass *= 1.-bars; reveal *= 1.-bars;
    float handle = door*box(abs(cu-4.5),.05,.085,aa)*box(cy,.9,1.4,aa)*open;
    wall = mix(wall,vec3(.62,.56,.42),handle); onGlass *= 1.-handle;
` + shopFront + `
  }
  // ---- glass: the room behind it and the world in front of it
  float pane = noiseCell(vec2(bay+seed*.37,fl*1.31+seed)), pane2 = noiseCell(vec2(bay*1.73+4.1,fl+seed*.53));
  vec3 inside = vec3(0.);
  if (onGlass>.003) {
    float ug = us+hit.x-cu;
    float RW = shop ? W : W*(2.+floor(noiseCell(vec2(fl,seed+3.1))*3.));
    float rid = floor(ug/RW), ru = ug-rid*RW;
    float office = noiseCell(vec2(rid,fl+seed)), tenant = noiseCell(vec2(floor(rid/4.)+seed*3.,floor(fl/3.)+seed)), lit = shop ? .45+.55*step(.3,office) : step(mix(.56,.36,night),mix(fract(office*7.13),tenant,.62));
    vec3 lightC = shop ? (useClass>1.5 && useClass<2.5 ? vec3(1.,.78,.5) : useClass>2.5 && useClass<3.5 ? vec3(.84,.92,1.) : vec3(1.,.93,.80))
      : mix(vec3(1.,.87,.68),vec3(.84,.93,1.),step(.45,fract(office*3.7)));
    float dayIn = (1.-night)*(.5+.9*inSun*step(.05,sl.z));
    float backing = step(hit.y,sill+spandrel)*step(.5,spandrel);
    if (!shop && fl>6. && mod(fl+floor(seed*13.),19.)<1.) backing = 1.; // a plant floor: louvres, no rooms
    if (backing>.5) inside = vColor.rgb*vec3(.10,.11,.12)*(1.+dayIn);
    else if (shop && hkKit>.5) {
` + shopInside + `
    }
    else if (shop && noiseCell(vec2(bay*5.1,seed+9.))<.13) { // a closed unit: the roller shutter is down
      float sl = fract(hit.y/.085);
      inside = vec3(.105,.11,.115)*(.62+.38*smoothstep(0.,.5,sl)*smoothstep(1.,.6,sl))*(.8+.3*noiseCell(vec2(floor(hit.y/.085),bay)))*(1.+dayIn)*step(.12,hit.y)+vec3(.03)*step(hit.y,.12);
    }
    else if (hkRooms>.5 && hkFar<.98) {
      float trade = floor(noiseCell(vec2(bay,seed))*10.);
      float D = shop ? 4.2+1.6*trade : 4.+3.*office, CH = shop ? 3.42 : FH-.5;
      vec3 o = vec3(ru,hit.y,0.);
      float tb = D/rd.z, tx = ((rd.x>0. ? RW : 0.)-o.x)/(rd.x>=0.?max(rd.x,1e-4):min(rd.x,-1e-4)), ty = ((rd.y>0. ? CH : 0.)-o.y)/(rd.y>=0.?max(rd.y,1e-4):min(rd.y,-1e-4));
      float t = max(min(tb,min(tx,ty)),0.); vec3 q = o+rd*t; vec3 c; float em = 0.;
      if (o.y>=CH) { c = vec3(.05); q.z = D; }
      else if (t==ty) {
        if (rd.y>0.) { vec2 lf = abs(fract(vec2(q.x/1.8,q.z/2.4))-.5); em = step(lf.x,.17)*step(lf.y,.38); if (hkKit>.5 && !shop) { float fk = noiseCell(vec2(rid*1.7+3.,fl+seed)); lf = abs(fract(vec2(q.x/(1.2+1.5*fk),q.z/(1.5+2.2*fract(fk*7.))))-.5); em = step(lf.x,.08+.14*fract(fk*3.))*step(lf.y,.2+.24*fract(fk*5.))*step(.18,fk)*(.45+.55*fract(fk*11.)); } c = shop ? vec3(.5,.49,.46) : vec3(.70,.70,.68); }
        else if (shop) c = mix(vec3(.20,.15,.11),vec3(.30,.30,.31),step(.5,fract((bay+seed)*5.3)))*(.8+.3*step(.5,fract(q.x/.9))*step(.5,fract((bay+seed)*5.3)));
        else c = mix(vec3(.10,.10,.12),vec3(.22,.18,.14),noiseCell(vec2(rid,seed+fl*3.)));
      } else if (t==tx) c = shop ? shopShelf(vec2(q.z,q.y),bay+seed,trade)*.8 : vec3(.56,.56,.54);
      else if (shop) c = shopShelf(vec2(q.x,q.y),bay*1.3+seed+2.,trade);
      else {
        c = mix(vec3(.64,.62,.58),vec3(.34,.26,.20),step(.7,noiseCell(vec2(rid*3.1,fl+7.))));
        float cab = step(q.y,1.+1.1*noiseCell(vec2(floor(q.x/1.1)+rid*7.,fl)))*step(.45,noiseCell(vec2(floor(q.x/1.1),rid+fl)));
        c = mix(c,c*.45,cab);
      }
      float tz = (shop ? 1.4 : 2.1)/rd.z;
      if (tz<t) {
        vec3 dq = o+rd*tz; float cell = dq.x/1.5, dk = noiseCell(vec2(floor(cell)+rid*3.,fl+seed));
        float top = shop ? .55+.5*step(.5,dk) : .74+.52*step(.55,dk)*step(.3,fract(cell))*step(fract(cell),.62);
        if (dq.y<top && (!shop || (fract(cell)<.55 && dk>.35))) { c = shop ? (dq.y>top-.3 ? shopShelf(vec2(dq.x*.6,dq.y-top+.42*3.),bay+seed+4.,min(trade,1.)) : vec3(.22,.19,.16)) : vec3(.065,.068,.075); em = 0.; q.z = dq.z; }
      }
      if (shop && hkKit>.5 && ru<3.55) { // the window display, 0.5 m deep: goods standing on a deck, each with its own height, a shade under them
        float td = .5/rd.z, tp = rd.y<0. ? (.6-o.y)/rd.y : -1.; vec3 dq = o+rd*td;
        float gx = dq.x/.42, gh = noiseCell(vec2(floor(gx)+bay*7.,seed+11.)), top = .7+.8*gh, fx = fract(gx);
        if (tp>0. && tp<td) { vec3 dt = o+rd*tp; float sx = fract(dt.x/.42), sh = noiseCell(vec2(floor(dt.x/.42)+bay*7.,seed+11.));
          c = vec3(.5,.47,.42)*(1.-.5*step(.3,sh)*box(sx,.1,.9,.1)*smoothstep(.2,.5,dt.z)); em = 0.; q.z = dt.z; }
        else if (dq.y<.6) { c = vec3(.3,.28,.25); em = 0.; q.z = .5; }
        else if (dq.y<top && gh>.3 && fx>.16 && fx<.84) {
          vec3 gc = .2+.65*fract(vec3(gh*7.1,gh*13.3,gh*5.7)); gc = mix(vec3(dot(gc,vec3(.33))),gc,.3)*vec3(.8,.76,.7);
          c = gc*(.75+.25*smoothstep(.16,.4,fx))*(1.-.35*smoothstep(.6,.84,fx)); c = mix(c,vec3(.9,.88,.8),box(dq.y,top-.34,top-.2,.01)*box(fx,.26,.74,.02)*step(.55,gh)); em = 0.; q.z = .5; }
      }
      float L = lit*(shop ? .9 : hkKit>.5 ? .5+.45*noiseCell(vec2(rid+7.,fl*1.3+seed)) : .95)*(1.-.5*q.z/D)+.2*exp(-q.z*.55)*dayIn;
      bool amber = (trade>.5 && trade<1.5) || (trade>3.5 && trade<4.5) || (trade>5.5 && trade<7.5);
      vec3 warm = shop ? (amber ? vec3(1.,.76,.47) : trade<.5 || (trade>4.5 && trade<5.5) || trade>7.5 && trade<8.5 ? vec3(1.,.95,.86) : vec3(.94,.98,1.)) : vec3(1.);
      inside = (c*L*lightC+em*lit*lightC*(shop ? .9 : 1.5))*warm;
      float drop = step(.4,office)*pane2*.75;
      float blind = shop ? 0. : step(1.-drop,(hit.y-sill)/(head-sill));
      vec3 slat = vec3(.60,.58,.53)*(.86+.14*step(.5,fract(hit.y*16.))*(1.-smoothstep(.004,.02,aa)));
      inside = mix(inside,slat*(.13+.45*dayIn+.3*lit)*mix(1.,.48,hkKit),blind);
      // far field (Central): a floor whose blinds are drawn reads as a paler band, so a tower too far for its bays
      // is striped floor by floor instead of one tone
      float hkFb = (hkKit>.5 && hkFarDetail>.5) ? smoothstep(.5,.8,noiseCell(vec2(fl*1.31,seed+5.)))*hkFar : 0.;
      inside = mix(inside,mix((lit*.3+.05)*lightC,vec3(.60,.58,.53)*(.13+.45*dayIn),hkFb),hkFar);
    } else inside = (lit*(.22+.25*(hit.y-sill)/(head-sill))+.045)*lightC;
    vec3 tint = glassy ? vColor.rgb/max(max(vColor.r,vColor.g),max(vColor.b,.02))*.78 : vec3(.70,.77,.79);
    if (hkKit>.5 && !glassy && !shop) tint = b3<.3 ? vec3(.74,.62,.44) : b3<.55 ? vec3(.56,.74,.70) : b3<.75 ? vec3(.52,.62,.80) : tint; // slab blocks: bronze, green or blue glazing, or clear
    vec3 Nj = normalize(hkN+(vec3(T.x,0.,T.y)*(pane-.5)*.03+vec3(0.,(pane2-.5)*.02,0.))*(1.-hkFar)*(1.-.72*hkKit));
    vec3 R = reflect(-hkEye,Nj);
    float elev = R.y/max(length(R.xz),1e-3), azR = atan(R.z,R.x), blk = floor(azR*5.+seed*.1);
    float skyline = (22.+125.*noiseCell(vec2(blk,7.3))-vPoint.y)/58.;
    if (hkKit>.5) { blk = floor(azR*13.+seed*.1); skyline = (14.+70.*vnoise(vec2(azR*2.3+seed*.05,1.))+70.*noiseCell(vec2(blk,7.3))*step(.45,noiseCell(vec2(blk,1.9)))-vPoint.y)/58.; }
    float skyVis = smoothstep(skyline-.03,skyline+.03,elev);
    vec3 sky = textureLod(hkPlate,vec2(azR*.159154943+.5,asin(clamp(R.y,-1.,1.))*.318309886+.5),1.+3.*hkFar).rgb;
    vec3 city = mix(vec3(.08,.095,.12),vec3(.38,.31,.23),smoothstep(-.15,.25,-sl.z)*(.45+.55*noiseCell(vec2(blk,3.))));
    city *= .70+.30*step(.35,fract(elev*14.+blk*.37))*step(.18,fract(azR*33.))*(1.-hkFar);
    vec3 refl = mix(mix(city,vec3(.30,.32,.35),.22),sky,skyVis);
    refl += vec3(9.,6.5,3.6)*pow(max(dot(R,hkSun),0.),hkKit>.5 ? 140. : 28.)*step(hkKit>.5 ? .25 : .7,pane)*skyVis; // a few panes catch the sun
    float hkOpenGlass = smoothstep(-.3,-.05,vPoint.y-texture2D(wxCover,(vPoint.xz+hkN.xz*.45-wxCoverXf.xy)*wxCoverXf.zw).r);
    if (shop && hkKit>.5) { // shop glass shows the street in front of it when outdoors; indoor lobby shops stay free of sky/clouds
      float skyS, gndS; vec3 st3 = shopStreet(vPoint,R,hkN,T,seed,smoothstep(.0,.3,-sl.z),gallery ? 1. : 0.,skyS,gndS);
      refl = mix(st3,sky+vec3(9.,6.5,3.6)*pow(max(dot(R,hkSun),0.),140.),skyS);
      refl = mix(vec3(.045,.042,.038),refl,hkOpenGlass);
      hkGnd = st3*gndS*hkSun.y/max(sl.z,.2)*hkOpenGlass;
    } else {
      refl = mix(vec3(.055,.06,.065),refl,smoothstep(-.14,.0,R.y));
      refl = mix(vec3(.045,.042,.038),refl,hkOpenGlass);
    }
    if (hkKit>.5 && !shop) { // the coating: each tower's glass returns the sky in its own colour and depth, so no two stand alike
      float cl = max(vColor.r,max(vColor.g,vColor.b));
      refl *= glassy ? mix(vec3(1.),tint*1.282,.66)*mix(.46,1.06,smoothstep(.04,.68,cl)) : mix(vec3(1.),tint*1.25,.5)*mix(.7,1.,b2);
    }
    refl *= mix(1.,.14,night);
    if (hkKit>.5 && hkFarDetail>.5 && hkFar>.01) refl *= 1.+hkFar*(.56*vnoise(vec2(us*.09,y*.05)+seed*7.)-.28); // far field (Central): patches of panes sit a hair differently and take a different part of the sky
    float F0 = glassy ? .09+.16*b3 : shop && hkKit>.5 ? .13 : .055, F = F0+(1.-F0)*pow(clamp(1.-dot(hkEye,Nj),0.,1.),5.);
    if (hkKit>.5 && glassy && !shop) { float dg = smoothstep(.5,.9,vnoise(vec2(us*1.1,y*.045)+seed))*.4+.3*smoothstep(.5,.0,cy-sill)*vnoise(vec2(us*4.,fl+seed)); refl *= 1.-dg; hkDirt = vec3(.11,.105,.095)*dg; }
    hkSpec = refl*F*onGlass; hkGnd *= F*onGlass*(1.-night);
    hkIn += inside*tint*(1.-F)*onGlass*(shop ? (hkKit>.5 ? mix(.78,1.28,night) : 1.+.5*night) : 1.);
  }
  vec3 side = (glassy || shop ? frameC : wall)*.72;
  diffuseColor.rgb = mix(mix(wall,side,reveal/max(1.-onGlass,1e-3)),vec3(.03,.032,.034)+hkDirt,onGlass);
  // sky light down in the canyon, and the warm bounce of the sunlit side of the street
  float up = smoothstep(0.,48.,vPoint.y);
  hkAmb = hkAmb*mix(.60,1.,up)+vec3(.13,.10,.065)*(1.-up)*(.35+.65*smoothstep(.1,-.3,sl.z));
  if (hkKit>.5) {
    hkAmb = vec3(.11,.16,.26)*mix(.60,1.,up)+vec3(.28,.19,.10)*exp(-max(vPoint.y,0.)*.24)*(.32+.68*smoothstep(-.35,.35,-sl.z))*(1.-night);
  }
} else {
  // roofs and canopies: standing seams, dirt that the rain has run down the fall, a wet sheen of sky
  float aa = max(fwidth(vPoint.x),fwidth(vPoint.z))+1e-4, slope = 1.-abs(hkN.y);
  float seamU = abs(hkN.x)>abs(hkN.z) ? vPoint.z : vPoint.x;
  float seam = line(fract(seamU/.6)-.5,.012,aa/.6)*step(.05,slope)*(1.-smoothstep(.05,.3,aa));
  float grime = vnoise(vec2(seamU*3.,vPoint.y*1.4+dot(vPoint.xz,hkN.xz)*.4))*.5+.5*vnoise(vPoint.xz*.35);
  diffuseColor.rgb *= (.62+.42*grime)*(1.-.35*seam);
  if (hkKit>.5 && hkN.y>.15 && abs(vInfo.y-77.)>.5) diffuseColor.rgb *= mix(1.,.58,smoothstep(.05,.30,slope));
  if (hkKit>.5 && hkN.y>.95 && vPoint.y<4. && abs(vInfo.y-77.)>.5) { // the tops of the square's basins: laid stone slabs, worn and stained
    vec2 gT = vPoint.xz/vec2(.9,.6); gT.x += .5*mod(floor(gT.y),2.); vec2 fT = fract(gT), eT = min(fT,1.-fT)*vec2(.9,.6);
    float lumT = dot(diffuseColor.rgb,vec3(.33)), jT = min(eT.x,eT.y);
    diffuseColor.rgb = mix(diffuseColor.rgb,vec3(lumT),.5)*mix(1.,.24,smoothstep(.08,.34,lumT))*(.8+.32*noiseCell(floor(gT)+3.))*(1.-.5*(1.-smoothstep(.004,.004+aa,jT))*(1.-smoothstep(.05,.3,aa)));
    diffuseColor.rgb *= (1.-.16*(1.-smoothstep(.004,.035,jT))*(1.-smoothstep(.05,.3,aa)))*(1.-.35*smoothstep(.45,.8,vnoise(vPoint.xz*.8)));
    hkLow = 1.;
  }
  if (hkN.y<-.5) { // soffits: metal ceiling tiles
    vec2 tile = abs(fract(vPoint.xz/1.2)-.5)*1.2;
    vec3 soffitCol = hkKit>.5 ? vec3(.34,.32,.30) : vec3(.36,.37,.38);
    diffuseColor.rgb = soffitCol*(.85+.25*grime)*(1.-.5*line(min(tile.x,tile.y),.008,aa)*(1.-smoothstep(.05,.3,aa)));
    vec2 lg = abs(fract(vPoint.xz/2.4)-.5)*2.4; // recessed downlights
    float hi = step(14.,vPoint.y);
    if (hkKit>.5) {
      float dl = length(lg);
      hkSpec += vec3(1.,.86,.62)*(.75*smoothstep(.20+.08*hi,.03+.03*hi,dl)+.18*exp(-dl*2.6));
      hkAmb = mix(vec3(.32,.25,.19),vec3(.16,.155,.15),clamp(wxWet*.25,0.,1.));
    } else {
      hkSpec += vec3(1.,.9,.72)*hkLampAlive(vPoint)*(1.1*step(length(lg),.085+.1*hi)+.1*exp(-length(lg)*5.));
    }
    vec2 cof = abs(fract(vPoint.xz/4.8)-.5)*4.8; // coffers between downstand beams, a darker field in each
    diffuseColor.rgb *= mix(1.,.55,step(min(cof.x,cof.y),.2))*(.8+.35*smoothstep(.2,1.4,min(cof.x,cof.y)));
    diffuseColor.rgb += hi*(hkKit>.5 ? vec3(.02,.018,.015) : vec3(.05,.045,.035));
  }
  if (abs(vInfo.y-77.)<.5) { // stretched fabric canopy: welded seams, a scallop of sag between the frames, daylight through it
    float pan = abs(fract(seamU/1.5)-.5), weld = line(pan,.012,aa/1.5)*(1.-smoothstep(.05,.3,aa));
    float stainF = smoothstep(.55,.9,vnoise(vec2(seamU*6.,vPoint.y*2.+dot(vPoint.xz,hkN.xz)*.8)))*.3+.25*smoothstep(.5,.0,pan)*vnoise(vPoint.xz*.9);
    float weave = hkKit>.5 ? (.96+.08*vnoise(vPoint.xz*28.))*(1.-.18*smoothstep(.18,.0,pan))*mix(1.,.76,wxRain) : 1.;
    diffuseColor.rgb = vec3(.80,.79,.74)*(.78+.22*grime)*(1.-.22*weld)*(.84+.3*pan)*(1.-stainF)*mix(vec3(1.),vec3(.93,.95,.86),stainF*2.)*weave;
    if (hkN.y<0.) {
      float under = (.34+.5*pan)*(1.-.5*weld)*(1.-night);
      hkSpec = hkKit>.5 ? mix(vec3(1.,.9,.72),vec3(.32,.36,.42),wxRain)*under*mix(1.,.32,wxRain)*(.45+.4*vnoise(vPoint.xz*.6))*(1.-.5*line(fract(seamU/1.5)-.5,.03,aa/1.5)) : vec3(1.,.9,.72)*under;
    }
  }
  float hkOpenSheen = smoothstep(-.3,-.05,vPoint.y-texture2D(wxCover,(vPoint.xz+hkN.xz*.45-wxCoverXf.xy)*wxCoverXf.zw).r);
  vec3 R = reflect(-hkEye,hkN);
  vec3 sky = textureLod(hkPlate,vec2(atan(R.z,R.x)*.159154943+.5,asin(clamp(R.y,-1.,1.))*.318309886+.5),4.).rgb;
  vec3 sheen = sky*(.03+.97*pow(clamp(1.-dot(hkEye,hkN),0.,1.),5.))*.55*step(0.,hkN.y)*(1.-night)*hkOpenSheen;
  hkSpec = hkKit>.5 ? hkSpec*.6+sheen : sheen; // Central keeps the soffit lamps and the daylight through the cloth
}
hkAmb = mix(hkAmb,vec3(.045,.052,.074),night);
if (hkKit>.5 && wxWet>.01 && hkFar<.92) {
  float wxRoofC = texture2D(wxCover,(vPoint.xz+hkN.xz*.45-wxCoverXf.xy)*wxCoverXf.zw).r;
  float wxOpenC = smoothstep(-.3,-.05,vPoint.y-wxRoofC);
  float upW = clamp(hkN.y,0.,1.), wallW = 1.-abs(hkN.y);
  vec2 wsW = vec2(vPoint.x+vPoint.z,vPoint.y);
  float laneW = vnoise(vec2(wsW.x*5.2,vPoint.y*.42+2.)), thinW = vnoise(vec2(wsW.x*21.,vPoint.y*1.2));
  float streakW = wallW*smoothstep(.46,.74,laneW+.25*(thinW-.5));
  float splashW = wallW*(1.-smoothstep(.18,.55,vPoint.y-.12*(laneW-.5)))*step(-.1,vPoint.y);
  float flatW = smoothstep(.45,.9,upW);
  float filmW = wxWet*wxOpenC*max(flatW,max(splashW*.92,streakW*(.35+.55*wxWet)));
  diffuseColor.rgb = mix(diffuseColor.rgb,diffuseColor.rgb*(.58+.40*diffuseColor.rgb),filmW);
  if (wallW>.5) {
    vec3 Rw = reflect(-hkEye,hkN);
    vec3 skyW = textureLod(hkPlate,vec2(atan(Rw.z,Rw.x)*.159154943+.5,asin(clamp(Rw.y,-1.,1.))*.318309886+.5),4.).rgb;
    float Fw = .03+.97*pow(clamp(1.-dot(hkEye,hkN),0.,1.),5.), runoff = .20+.12*step(mod(vInfo.x,8.),.5);
    hkSpec += skyW*Fw*runoff*filmW*(1.-night);
  } else if (hkN.y>.45) {
    hkSpec *= 1.+.9*wxWet*wxOpenC;
  }
}
`;
const compose = `
{
  vec3 hkSunE = reflectedLight.directDiffuse/max(diffuseColor.rgb,vec3(1e-3));
  hkSpec = min(hkSpec,vec3(mix(1.1,48.,smoothstep(.0,.3,dot(hkSunE,vec3(.33))))));
  reflectedLight.directDiffuse *= hkSelf;
  reflectedLight.indirectDiffuse += diffuseColor.rgb*hkAmb;
  totalEmissiveRadiance += hkSpec+hkIn+hkGnd*hkSunE;
}
#include <aomap_fragment>`;
// The shop-front kit is fixed per map, so it is compiled in as a constant: a map without it (School) does not carry
// the kit's code (shop interiors, street reflections, fascia kit), which the compiler drops. Same picture; on Apple
// GPUs the unused code still cost School about a third of its frame at high.
export const kitShader = (fs, kit) => '#define hkKit ' + (kit ? '1.0' : '0.0') + '\n' + fs;
// plain: the program without shop fronts, for the walls above the shop band (src/hk_cladding_split.js)
export function centralMaterial(M, plain = false) {
  claddingUniforms.hkKit.value = M.hkCentral ? 1 : 0; // Central's shop-front kit; other maps that borrow this program keep the plain fronts
  const C = plain ? plainCache : cache;
  if (C.has(M)) return C.get(M);
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  mat.name = 'Central cladding';
  mat.userData.depthPrepass = true; // src/render_prepass.js: hidden walls are not shaded
  mat.onBeforeCompile = shader => {
    claddingUniforms.hkLabels.value = labelTexture();
    Object.assign(shader.uniforms, claddingUniforms, airU, shaftU, HK_DEAD_U);
    shader.uniforms.stoneMap = { value: M.stone.map };
    shader.uniforms.wxFillCol = WX_UNIFORMS.wxFillCol;
    shader.uniforms.wxWet = WX_UNIFORMS.wxWet;
    shader.uniforms.wxRain = WX_UNIFORMS.wxRain;
    shader.uniforms.wxCover = WX_UNIFORMS.wxCover;
    shader.uniforms.wxCoverXf = WX_UNIFORMS.wxCoverXf;
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\n'+vertex)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPoint=position; vFace=normal; vInfo=hk;');
    shader.fragmentShader = (plain ? '#define HK_PLAIN\n' : '') + kitShader(shader.fragmentShader, claddingUniforms.hkKit.value > .5).replace('void main() {', fragment+centralShafts+'\nvoid main() {')
      .replace('#include <color_fragment>', '#include <color_fragment>\n'+surface)
      .replace('#include <aomap_fragment>', compose)
      .replace('#include <fog_fragment>', 'if(hkLow>.5)gl_FragColor.rgb/=1.+1.5*dot(gl_FragColor.rgb,vec3(.33)); // low stone in the low sun keeps its face\n#ifdef FOG_EXP2\n{ // Central: the haze lies low. Its density thins with height (scale ' + HAZE + ' m), so the optical depth of a ray that climbs to a tower\'s upper floors is a fraction of the street-level one and the far skyline keeps its structure instead of going flat; at street level this is the scene\'s own FogExp2.\n  float hkY0=max(cameraPosition.y,0.), hkY1=max(vPoint.y,0.), hkDy=hkY1-hkY0;\n  float hkHf=hkDy>.01?' + HAZE + '*(exp(-hkY0/' + HAZE + ')-exp(-hkY1/' + HAZE + '))/hkDy:exp(-hkY0/' + HAZE + ');\n  float hkFd=fogDensity*vFogDepth*mix(1.,hkHf,hkKit);\n  gl_FragColor.rgb=mix(gl_FragColor.rgb,fogColor,1.-exp(-hkFd*hkFd));\n}\n#else\n#include <fog_fragment>\n#endif\ngl_FragColor.rgb+=saltAir(normalize(vPoint-cameraPosition),length(vViewPosition));');
    shader.fragmentShader = finiteGuard(shader.fragmentShader); // src/shader_finite.js: a wall seen edge on from above
  };
  mat.customProgramCacheKey = () => 'central-cladding-33-k' + (claddingUniforms.hkKit.value > .5 ? 1 : 0) + (plain ? '-plain' : '');
  C.set(M,mat);
  return mat;
}

// Adds cladding geometry to WorldBuilder b: the shop band with the full program, the rest with the plain one.
// The split of a cached geometry (Central's city façades persist across loads) is kept with it; every add gets
// fresh geometries over the same arrays, as src/hk_geo.js shareGeo does.
const splits = new WeakMap();
const fresh = (src) => { const g = new THREE.BufferGeometry(); for (const [k, a] of Object.entries(src.attributes)) g.setAttribute(k, new THREE.BufferAttribute(a.array, a.itemSize)); return g; };
export function addCladding(b, M, geo) {
  let S = splits.get(geo);
  if (!S) { S = splitShopBand(geo); splits.set(geo, S); }
  if (S.band) b.add(centralMaterial(M), fresh(S.band));
  if (S.rest) b.add(centralMaterial(M, true), fresh(S.rest));
}
