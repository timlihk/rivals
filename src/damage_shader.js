// The look of building damage, built from shader functions (no textures): one MeshStandardMaterial patched so
// each instanced quad draws one mark (src/damage_view.js). Everything is computed per pixel in the mark's own
// frame (metres about the crater centre, u along the face, v up it) and in absolute face coordinates (brick
// courses and tiles stay aligned with the wall). Per damage class (DAMAGE.classes):
//   render   plaster broken away in chunky islands, brick and mortar beneath, a lighter fresh-broken lip
//   brick    bricks knocked out (dark holes), broken faces fresh orange, cracks stepping along the mortar
//   concrete a spalled pit with exposed aggregate, chipped fresh rim
//   metal    paint scorched and blistered, burnt off to dull steel at the heart (no dent), soot
//   wood     a charred hole, splinters along the grain, char fading to brown
//   paving   a shallow crater of broken slabs, scorched sub-base, a raised lip, thrown dirt and stones
//   ground   an earth crater, a lumpy rim, thrown clods, scorched grass
//   tile     tiles gone to grey adhesive with trowel ridges, cracked tiles, open grout
// Shared: irregular edges, radial cracks, soot that climbs a wall, shrapnel pocks; kind chip (sustained fire)
// draws only the broken core and its dust; kind soot draws the scorch and the pocks. The height of each pixel
// bends the normal (screen-space derivatives), deep parts lose ambient light, the lit side of a lip catches the
// sun and the other side does not, and every pixel takes the scene's shadows like any other surface.
// DMG_LITE (low / tablet tiers): fewer noise octaves, no cellular aggregate.
import { DAMAGE } from './config_damage.js';

// the coverage-mask atlas (src/damage_view.js): one MASK_N square per instance slot, MASK_TILES across
export const MASK_N = DAMAGE.skin.mask, MASK_SLOTS = 2 * Math.max(...Object.values(DAMAGE.marks.show));
export const MASK_TILES = Math.ceil(Math.sqrt(MASK_SLOTS)), MASK_SIZE = MASK_TILES * MASK_N;

export const DMG_VERT_HEAD = /* glsl */`
attribute vec4 aDmgRect;
attribute vec4 aDmgInfo;
attribute float aDmgFade;
varying vec2 vDmgP;
varying vec2 vDmgA;
varying vec4 vDmgI;
varying float vDmgF;
varying float vDmgW;
varying vec3 vDmgU;
varying vec3 vDmgV;
varying vec3 vDmgM;
`;
export const DMG_VERT_BODY = /* glsl */`
vec2 dmgP=mix(aDmgRect.xy,aDmgRect.zw,position.xy+.5);
vec3 transformed=vec3(dmgP,.0);
vDmgP=dmgP;
vec3 dmgC=instanceMatrix[3].xyz;
vDmgA=vec2(dot(dmgC,instanceMatrix[0].xyz),dot(dmgC,instanceMatrix[1].xyz))+dmgP;
vDmgI=aDmgInfo;
vDmgF=aDmgFade;
vDmgM=vec3(position.xy+.5,float(gl_InstanceID)); // coverage-mask coordinates and slot (src/damage_view.js)
vDmgW=step(.9,instanceMatrix[1].y);
vDmgU=normalize((modelViewMatrix*instanceMatrix*vec4(1.,.0,.0,.0)).xyz);
vDmgV=normalize((modelViewMatrix*instanceMatrix*vec4(.0,1.,.0,.0)).xyz);
`;

// after project_vertex: the quad moves toward the camera along the view ray (same pixels, nearer depth), so a
// band or pilaster a few cm proud of the wall plane does not hide the mark (src/config_damage.js marks.pull)
export const DMG_VERT_PULL = /* glsl */`
mvPosition.xyz-=normalize(mvPosition.xyz)*min(${DAMAGE.marks.pull.toFixed(3)},.5*length(mvPosition.xyz));
gl_Position=projectionMatrix*mvPosition;
`;

const NOISE = /* glsl */`
// 1 - smoothstep (the fall-off written everywhere below)
float dmF(float a,float b,float x){return 1.-smoothstep(a,b,x);}
float dmH21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float dmVN(vec2 p){
  vec2 i=floor(p),f=fract(p);
  f=f*f*(3.-2.*f);
  return mix(mix(dmH21(i),dmH21(i+vec2(1.,.0)),f.x),mix(dmH21(i+vec2(.0,1.)),dmH21(i+vec2(1.,1.)),f.x),f.y);
}
// two octaves: the large-scale patchiness of soot (most of a mark's area)
float dmFbm2(vec2 p){return(.5*dmVN(p)+.25*dmVN(p*2.07+17.1))*1.33;}
float dmFbm(vec2 p){
  float a=.5,s=.0;
#ifdef DMG_LITE
  for(int i=0;i<2;i++){s+=a*dmVN(p);p=p*2.07+17.1;a*=.5;}
  return s*1.33;
#else
  for(int i=0;i<4;i++){s+=a*dmVN(p);p=p*2.07+17.1;a*=.5;}
  return s*1.07;
#endif
}
// cellular noise: x nearest distance, y gap to the second nearest (0 on a cell edge), z the cell's hash
vec3 dmVor(vec2 p){
  vec2 i=floor(p),f=fract(p);
  float d1=8.,d2=8.,id=.0;
  for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){
    vec2 g=vec2(float(x),float(y));
    vec2 o=vec2(dmH21(i+g),dmH21(i+g+31.7));
    vec2 r=g+o-f;
    float d=dot(r,r);
    if(d<d1){d2=d1;d1=d;id=dmH21(i+g+7.3);}else if(d<d2)d2=d;
  }
  return vec3(sqrt(d1),sqrt(d2)-sqrt(d1),id);
}
`;

// One mark: colour (linear), coverage, height (m, 0 = the wall), roughness, metalness, ambient occlusion.
const MODEL = /* glsl */`
struct DmgOut{vec3 col;float a;float h;float rough;float metal;float ao;float lit;};

// thin lines radiating from the centre: isolines of a noise on the direction, wandering with the radius
float dmCracks(vec2 q,float r,vec2 so,float len0,float w){
  vec2 dir=q/max(r,1e-4);
  float n=dmVN(dir*2.6+so+vec2(r*.55,-r*.35));
  float d=abs(n-.5);
  float fw=fwidth(n);
  float line=dmF(fw*.6,fw*1.4+w,d);
  float len=len0+1.3*dmVN(dir*1.7+so.yx);
  return line*(dmF(len*.7,len,r));
}
// small branching cracks near the rim
float dmCracks2(vec2 q,float r,vec2 so,float w){
  vec2 dir=q/max(r,1e-4);
  float n=dmVN(dir*6.3+so*1.3+vec2(r*1.6));
  float d=abs(n-.5),fw=fwidth(n);
  return(dmF(fw*.6,fw*1.3+w,d))*(dmF(.9,1.6,r))*step(.45,dmVN(q*2.2+so));
}
// the rubble that stays round a crater: angular lumps of 4-12 cm on a jittered 11 cm grid, denser near the rim,
// each with a raised, faceted top (height bends the normal so they catch the light) and a contact shadow.
// x coverage (shadow included), y height, z shade (below 0.5: the shadow round a lump)
vec3 dmStones(vec2 a,vec2 so,float r,float rn,float blast){
  vec2 gc=floor(a*9.),gf=fract(a*9.)-.5;
  vec2 go=vec2(dmH21(gc+so),dmH21(gc.yx+so.yx))-.5;
  float h1=dmH21(gc*1.7+3.1),ang=h1*6.283;
  float gr=.18+.26*dmH21(gc+11.3);
  vec2 d2=mat2(cos(ang),-sin(ang),sin(ang),cos(ang))*(gf-go*.4)/gr;
  float d=max(max(abs(d2.x)*1.05,abs(d2.y)*(1.25+.4*h1)),.78*length(d2)+.18*abs(d2.x+d2.y));
  float dens=(dmF(1.15,2.1,r))*smoothstep(.92,1.1,rn);
  float pick=step(1.-.5*dens,dmH21(gc+7.7))*blast;
  float on=(dmF(.85,1.,d))*pick;
  float sh=(dmF(1.,1.35,d))*(1.-on)*pick;
  float top=1.-d*d*.6;
  return vec3(max(on,sh*.6),on*gr*.11*top,mix(.3,(.7+.5*dmH21(gc+2.3))*(.75+.25*top),on));
}
// running-bond brick on absolute face coordinates: x brick-local [0,1]^2, y brick hash, z mortar (1 in a joint)
vec3 dmBrick(vec2 a){
  float row=floor(a.y/.075);
  float x=a.x/.225+mod(row,2.)*.5;
  float col=floor(x);
  vec2 f=vec2(fract(x)*.225,fract(a.y/.075)*.075);
  float m=min(min(f.x,.225-f.x),min(f.y,.075-f.y));
  float mortar=dmF(.0035,.006,m);
  return vec3(dmH21(vec2(col,row)+.37),dmH21(vec2(row,col)*1.31),mortar);
}
// shrapnel pocks scattered round a burst: 1 in a pit
float dmPocks(vec2 p,float r,vec2 so,float density){
#ifdef DMG_LITE
  return .0;
#else
  vec3 c=dmVor(p*9.+so);
  float keep=step(1.-density,c.z);
  return keep*(dmF(.06,.12,c.x));
#endif
}

DmgOut dmgEval(vec2 p,vec2 a,vec4 info,float wall){
  DmgOut o;
  float R=max(info.x,.02),cls=floor(info.y+.5),kind=floor(info.z+.5),seed=info.w;
  vec2 so=vec2(fract(seed*.00731)*91.,fract(seed*.00317)*57.);
  vec2 q=p/R;
  float r=length(q);
  float blast=kind<.5?1.:.0,chip=(kind>.5&&kind<1.5)?1.:.0,sootOnly=kind>1.5?1.:.0;
  // irregular outline of the broken core
  // (its widest reach is 1.15: past r 1.7 it cannot matter, so the noise is not paid for there)
  float bnd=r>1.7?1.:.8+(dmFbm(q*1.9+so)-.5)*.55+(dmVN(q*8.5+so*1.7)-.5)*.14;
  if(chip>.5)bnd=.75+(dmFbm(q*3.1+so)-.5)*.7;
  float rn=r/bnd;
  // soot: climbs a wall, lies round on a floor, patchy
  vec2 qs=vec2(q.x,q.y>.0?q.y*mix(1.,.7,wall):q.y*mix(1.,1.6,wall));
  float rs=length(qs);
  float sootExt=sootOnly>.5?1.6:1.7; // with the noise below it is under 1% past rs 1.85 (DAMAGE.blast.wall)
  vec2 sdir=q/max(r,1e-4);
  float streak=.62+.38*dmVN(sdir*4.5+so+vec2(.0,r*.25));
  float sootFall=dmF(.2,sootExt,rs*(.85+.3*dmVN(sdir*2.+so.yx)));
  // a smoke stain: graded from the rim, patchy, never a solid black cap
  float soot=pow(sootFall,1.5)*(.3+.7*dmFbm2(q*1.6+so*.3))*streak*(1.-chip)*1.15;
  soot=clamp(soot,.0,.78);
  // cracks beyond the core
  // a few short cracks out of the broken edge: each 5-22 cm (shorter on a floor), 2-6 mm wide and tapering,
  // in some directions only; hairlines branch right at the rim
  float crk=.0;
  float rm=max(r-bnd,.0)*R;
  if(chip<.5&&sootOnly<.5&&rm<.23){ // (no crack is longer than 0.22 m: skipped past that)
    float L=(.05+.17*dmVN(sdir*3.1+so.yx))*mix(.6,1.,wall);
    float taper=dmF(.0,L,rm);
    float wv=(.0025+.004*dmVN(q*7.+so))/max(R,.2)*taper;
    crk=dmCracks(q,r,so,99.,wv)*taper*step(.6,dmVN(sdir*4.+so));
    crk=max(crk,.55*dmCracks2(q,r,so,wv*.5)*(dmF(.0,.1,rm)));
    crk*=step(1.,rn);
  }else if(chip>.5){
    crk=dmCracks2(q*1.3,r*1.3,so,.004)*step(1.,rn)*.6;
  }
  float pock=(cls==6.||cls==4.||r>2.4||rn<.95)?.0:dmPocks(p/max(R,.25)*.8,r,so,chip>.5?.0:(sootOnly>.5?.22:.14))
    *smoothstep(.95,1.2,rn)*(dmF(1.3,1.9,r));
  // defaults: soot and cracks over the untouched surface
  vec3 sootCol=vec3(.028,.024,.02);
  // cracks darken the surface (a shadowed groove), they are not drawn black
  o.col=sootCol;o.a=max(soot,crk*.4);o.h=-.003*crk;o.rough=.95;o.metal=.0;o.ao=1.;o.lit=1.;
  if(crk>.01)o.col=mix(sootCol,vec3(.1,.095,.088),crk*(1.-soot));
  if(pock>.01){o.col=mix(o.col,vec3(.08,.075,.07),pock);o.a=max(o.a,pock*.9);o.h-=.006*pock;}
  float scorch=blast*(dmF(.05,1.15,r))*(.6+.4*dmFbm(q*3.+so));
  float cav=dmF(.0,.95,rn); // 1 at the heart of the crater
  float core=dmF(.985,1.015,rn);
  if(sootOnly>.5)core=.0;
  float lip=(1.-core)*(dmF(1.,1.07+.03*dmVN(q*20.),rn))*(1.-sootOnly);
  float depthK=clamp(R/.6,.25,1.4);
  // past its broken core a render, concrete or metal mark is only soot, cracks and pocks: the material model
  // (cellular noise, bricks, aggregate) runs only where it can show (most of each quad is outside it)
  bool far=(cls==.0||cls==2.||cls==3.)?rn>1.15:(cls==1.?r>1.6:false);
  if(far){
    o.lit=.0; // soot, cracks and pocks only: dark and matte, shaded by the cheap path (DMG_FRAG_UNLIT)
  }else if(cls==.0||cls==1.){
    // ---------------- plaster render over brick, bare brick
    vec3 b=dmBrick(a);
    vec3 brickC=mix(vec3(.27,.085,.045),vec3(.43,.15,.075),b.x)*(.82+.35*dmVN(a*55.));
    vec3 mortarC=vec3(.33,.31,.27)*(.8+.4*dmVN(a*90.));
    float isle=1.;
    float missing=core;
    float plasterT=.0;
    if(cls==.0){
      // plaster comes away in chunks: each cell of a coarse cellular pattern has its own edge
#ifdef DMG_LITE
      float cellK=dmVN(q*3.+so);
#else
      float cellK=dmVor(q*3.+so).z;
#endif
      float rn2=r/(bnd*(.82+.5*cellK));
      missing=max(core,dmF(.985,1.015,rn2))*(1.-sootOnly);
      lip=(1.-missing)*(dmF(1.,1.06+.04*dmVN(q*24.),rn2))*(1.-sootOnly);
      plasterT=chip>.5?.012:.022;
      isle=missing;
    }
    // bricks knocked out near the centre: dark cavities; broken ones show fresh orange
    float knock=(cls==1.?.62:.4)*(dmF(.15,.85,r))*blast;
    float gone=step(b.y,knock)*(1.-b.z);
    float broken=step(b.y,knock*2.1)*(1.-gone)*(1.-b.z)*(blast+chip*.6);
    float frac=dmFbm(a*24.+so);
    vec3 inner=mix(brickC,vec3(.46,.19,.085)*(.7+.6*frac),broken*.85);
    inner=mix(inner,mortarC*.85,b.z);
    // a knocked-out brick shows the course behind it, deep in shadow
    inner=mix(inner,brickC*.32*(.7+.6*dmVN(a*40.)),gone);
    // a chip in render shows fresh plaster first, brick only at its heart
    if(cls==.0&&chip>.5){
      float deep=dmF(.2,.55,rn*(.8+.4*dmVN(q*6.+so)));
      inner=mix(vec3(.43,.41,.37)*(.8+.4*dmVN(q*18.)),inner,deep*step(2.,info.x*20.));
    }
    // plaster dust settles on what is exposed
    // dust from the broken plaster settles, mostly low in the crater
    float dust=(cls==.0?.35:.15)*dmVN(a*30.+so)*(.5+.5*smoothstep(.3,-.7,q.y));
    inner=mix(inner,vec3(.5,.47,.42),dust);
    inner*=1.-.3*cav;
    inner=mix(inner,sootCol*2.5,scorch*.78);
    float hIn=-plasterT-.008*b.z-.06*gone*depthK-.01*broken*frac-.004*dmVN(a*140.)-.02*cav*depthK;
    float hEdge=-plasterT*(dmF(.0,1.,lip));
    vec3 lipC=cls==.0?vec3(.5,.48,.43)*(.85+.3*dmVN(q*30.)):vec3(.42,.17,.08);
    float inA=cls==.0?missing:core;
    o.col=mix(o.col,lipC*mix(1.,.35,soot*.6),lip);
    o.a=max(o.a,lip);
    o.h=mix(o.h,hEdge,lip);
    o.col=mix(o.col,inner,inA);
    o.a=mix(o.a,1.,inA);
    o.h=mix(o.h,hIn,inA);
    o.rough=mix(.95,.92,inA);

    if(cls==1.){
      // outside the core: cracks run along the mortar in steps
      float joint=b.z*step(dmH21(floor(a/vec2(.1125,.075))+so),.45)*(dmF(.0,.3,rm))*(1.-core)*blast;
      o.col=mix(o.col,vec3(.08,.075,.07),joint);
      o.a=max(o.a,joint*.6);
      o.h-=.006*joint;
    }
  }else if(cls==2.){
    // ---------------- concrete / stone: a spalled pit with exposed aggregate
    float depth=(chip>.5?.012:.05*depthK);
    float bowl=pow(clamp(1.-rn*rn,.0,1.),.6);
    float hIn=-depth*bowl-.01*dmFbm(q*6.+so)*depthK;
#ifdef DMG_LITE
    float stone=step(.55,dmVN(a*40.));float sid=dmVN(a*40.+3.1);
#else
    vec3 v=dmVor(a*26.+so);
    float stone=smoothstep(.04,.09,v.y)*step(.2,v.z);float sid=v.z;
#endif
    vec3 cement=vec3(.47,.45,.42)*(.85+.3*dmVN(a*80.));
    vec3 agg=mix(vec3(.22,.21,.2),vec3(.48,.42,.34),sid)*(.8+.4*dmH21(vec2(sid*91.)));
    vec3 inner=mix(cement,agg,stone*.85);
    hIn+=.003*stone;
    inner*=1.-.25*cav;
    inner=mix(inner,sootCol*2.5,scorch*.75);
    vec3 lipC=vec3(.42,.41,.39)*(.85+.3*dmVN(q*30.));
    o.col=mix(o.col,lipC*mix(1.,.4,soot*.6),lip);
    o.a=max(o.a,lip);
    o.h=mix(o.h,-.004*lip,lip);
    o.col=mix(o.col,inner,core);o.a=mix(o.a,1.,core);o.h=mix(o.h,hIn,core);
    o.rough=.93;o.metal=.0;

  }else if(cls==3.){
    // ---------------- metal: no dent (corrugated and thin sheet would not read): paint scorched and blistered,
    // burnt off to dark, dull steel at the heart with a faint heat tint
    float bare=(dmF(.45,.7,rn))*(1.-chip*.6);
    float burnt=(dmF(.95,1.18,rn))*(1.-sootOnly);
    float blN=dmVN(q*26.+so),blister=smoothstep(.55,.7,blN)*burnt*(1.-bare);
    vec3 steel=mix(vec3(.09,.085,.08),vec3(.1,.09,.11),smoothstep(.3,.6,rn))*(.75+.5*dmVN(q*40.));
    steel=mix(steel,vec3(.13,.1,.07),smoothstep(.55,.7,rn)*.6);
    vec3 paint=mix(vec3(.03,.022,.016),vec3(.085,.065,.05),smoothstep(.75,1.12,rn))*(.75+.5*dmVN(q*22.));
    paint=mix(paint,vec3(.16,.08,.04),step(.72,dmVN(q*9.+so))*smoothstep(.7,1.,rn)*.35); // rust bloom
    paint=mix(paint,paint*2.2,blister*smoothstep(.6,.75,blN)); // the top of a blister catches the light
    vec3 c=mix(paint,steel,bare);
    o.col=mix(o.col,c,burnt);o.a=max(o.a,burnt);o.h=mix(o.h,.002*blister,burnt);
    o.rough=mix(.95,mix(.9,.65,bare),burnt);o.metal=.4*bare*burnt;
    o.ao=1.-.15*blister;
    if(chip>.5){float spot=dmF(.4,.6,rn);o.col=mix(o.col,vec3(.32,.32,.34),spot);o.metal=max(o.metal,spot*.9);o.rough=mix(o.rough,.35,spot);o.a=max(o.a,spot);}
  }else if(cls==4.){
    // ---------------- timber: a charred, splintered hole
    vec2 g=wall>.5?vec2(q.x,q.y):vec2(q.y,q.x); // grain runs up a wall (v), along u on a floor
    float hole=dmF(.5,.56,rn);
    float spl=dmVN(vec2(g.x*9.,g.y*1.1)+so);
    float splinter=step(rn,.62+.75*spl*spl)*(1.-hole)*(1.-sootOnly)*(1.-chip*.4);
    float charK=dmF(.7,1.7,rn);
#ifdef DMG_LITE
    float alli=dmVN(q*14.);
#else
    float alli=dmVor(q*9.+so).y;
#endif
    vec3 charC=vec3(.012,.01,.009)+vec3(.03,.025,.02)*smoothstep(.0,.08,alli);
    vec3 raw=vec3(.46,.33,.19)*(.75+.5*dmVN(vec2(g.x*40.,g.y*3.)));
    vec3 c=mix(raw,charC,smoothstep(.55,1.05,rn)*blast*.8);
    float dim=charK*blast*(1.-splinter);
    o.col=mix(o.col,mix(vec3(.12,.07,.035),charC,charK),dim);o.a=max(o.a,dim*.92);
    o.col=mix(o.col,c,splinter);o.a=max(o.a,splinter);o.h=mix(o.h,.002*spl,splinter);
    o.col=mix(o.col,charC*.6,hole);o.a=max(o.a,hole);o.h=mix(o.h,-.04*depthK,hole);
    o.ao=1.-.6*hole;o.rough=.9;
  }else if(cls==5.||cls==7.){
    // ---------------- paving / asphalt, tiles: a shallow crater of broken slabs, thrown dirt
    float depth=(chip>.5?.01:.085*depthK);
    float bowl=clamp(1.-rn*rn,.0,1.);
    float rim=smoothstep(.85,1.,rn)*(dmF(1.,1.25,rn));
#ifdef DMG_LITE
    vec3 v=vec3(dmVN(q*3.4+so),.2,dmVN(q*3.4+so+7.));
    float gap=.0;
#else
    vec3 v=dmVor(q*3.4+so);
    float gap=dmF(.015,.045,v.y);
#endif
    float tilt=(v.z-.5)*.045*depthK;
    float hIn=-depth*bowl+tilt*bowl-.02*gap*depthK;
    // broken slab pieces: fresh fracture faces are lighter than the weathered top, the tilt catches the sun
    vec3 slab=vec3(.3,.28,.255)*(.6+.8*v.z)*(.75+.5*dmVN(a*40.+so));
    slab=mix(slab,vec3(.36,.34,.31),(dmF(.03,.07,v.y))*(1.-gap)*step(.5,v.z));
    if(cls==7.){
      // tiles gone: adhesive with trowel ridges
      float ridge=.5+.5*sin((a.x+a.y)*140.+dmVN(a*8.)*3.);
      slab=mix(vec3(.27,.26,.24),vec3(.2,.195,.185),ridge);
      hIn+=.0015*ridge;
    }
    float sub=(dmF(.25,.5,rn))*blast;
    // sub-base: sand and gravel under the slabs
    vec3 base=mix(vec3(.2,.17,.13),vec3(.32,.3,.27),step(.6,dmVN(a*90.)))*(.7+.6*dmVN(q*25.+so));
    vec3 inner=mix(slab,base,sub);
    inner=mix(inner,vec3(.02),gap*.9);
    inner=mix(inner,sootCol*3.,scorch*.3*(.3+.7*v.z));
    hIn-=.02*sub*depthK;
    // dirt thrown out
    vec2 dir=q/max(r,1e-4);
    float dirtN=dmVN(q*13.+so)*(.7+.3*dmVN(dir*5.+so.yx));
    float dirt=step(mix(.58,.92,clamp((r-.9)/1.6,.0,1.)),dirtN)*step(.9,rn)*(dmF(1.6,2.5,r))*blast;
    o.col=mix(o.col,vec3(.13,.1,.07)*(.7+.6*dirtN),dirt);o.a=max(o.a,dirt*.95);o.h+=.006*dirt;
    // ejecta: pale crushed stone and dust thrown round the rim, the ring that reads from across a street
    float ej=smoothstep(.92,1.05,rn)*(dmF(1.2,1.9,r*(.9+.25*dmVN(dir*3.7+so))))*blast;
    ej*=.45+.55*dmVN(q*9.+so.yx);
    vec3 st=dmStones(a,so,r,rn,blast);
    o.col=mix(o.col,vec3(.3,.28,.25)*(.7+.5*dmVN(q*23.)),ej*.7);
    vec3 stC=mix(vec3(.1,.095,.085),vec3(.26,.24,.21),dmH21(floor(a*9.)+so))*(.6+.5*dmVN(a*70.));
    o.col=mix(o.col,stC*st.z*1.4,st.x);o.a=max(o.a,max(ej*.7,st.x));o.h+=.004*ej+st.y*1.4;
    o.col=mix(o.col,inner,core);o.a=mix(o.a,1.,core);o.h=mix(o.h,hIn,core)+.012*rim*depthK*blast;
    if(cls==7.&&chip<.5){
      // tiles round the crater: cracked along their own lines, grout opened
      vec2 t=fract(a/.3)*.3;
      float grout=dmF(.002,.004,min(min(t.x,.3-t.x),min(t.y,.3-t.y)));
      float near=(dmF(1.,1.8,r))*(1.-core);
      o.col=mix(o.col,vec3(.04),grout*near);o.a=max(o.a,grout*near*.8);
    }
    o.ao=mix(1.,.45+.55*(1.-gap),core);o.rough=.95;
  }else{
    // ---------------- earth: a crater, lumpy rim, clods, scorched grass
    float depth=(chip>.5?.02:.1*depthK);
    float bowl=clamp(1.-rn*rn,.0,1.);
    float rim=smoothstep(.8,1.,rn)*(dmF(1.,1.4,rn));
    float lump=dmFbm(q*5.+so);
    float hIn=-depth*bowl+.02*lump*depthK;
    vec3 earth=mix(vec3(.045,.032,.02),vec3(.13,.09,.055),smoothstep(.2,.95,rn))*(.75+.5*lump);
    earth*=mix(1.,.4,scorch);
    vec2 dir=q/max(r,1e-4);
    float clodN=dmVN(q*11.+so);
    float clod=step(mix(.55,.9,clamp((r-.9)/1.5,.0,1.)),clodN)*step(.95,rn)*(dmF(1.7,2.5,r))*blast;
    float burn=(dmF(.9,2.3,r*(.85+.3*dmVN(dir*3.+so))))*blast;
    o.col=mix(o.col,vec3(.03,.022,.012),burn);o.a=max(o.a,burn*.85);
    o.col=mix(o.col,vec3(.1,.07,.045)*(.7+.6*clodN),clod);o.a=max(o.a,clod);o.h+=.012*clod;
    float ej=smoothstep(.95,1.08,rn)*(dmF(1.25,2.,r*(.9+.25*dmVN(dir*3.7+so))))*blast*(.4+.6*dmVN(q*8.+so.yx));
    o.col=mix(o.col,vec3(.3,.24,.17)*(.8+.4*lump),ej*.8);o.a=max(o.a,ej*.75);o.h+=.01*ej;
    vec3 st=dmStones(a,so,r,rn,blast);
    o.col=mix(o.col,vec3(.36,.3,.22)*st.z,st.x);o.a=max(o.a,st.x);o.h+=st.y;
    float rimA=rim*blast;
    o.col=mix(o.col,vec3(.1,.075,.05)*(.8+.4*lump),rimA);o.a=max(o.a,rimA);o.h+=.03*rimA*depthK;
    o.col=mix(o.col,earth,core);o.a=mix(o.a,1.,core);o.h=mix(o.h,hIn,core);
    o.ao=mix(1.,.65,core*bowl);o.rough=1.;
  }
  // deep parts see less of the sky; shallow chips barely change
  o.ao=min(o.ao,1.-.5*clamp(-o.h/.1,.0,1.));
  return o;
}
`;

export const DMG_FRAG_HEAD = /* glsl */`
varying vec2 vDmgP;
varying vec2 vDmgA;
varying vec4 vDmgI;
varying float vDmgF;
varying float vDmgW;
varying vec3 vDmgU;
varying vec3 vDmgV;
varying vec3 vDmgM;
uniform float uDmgBump;
uniform sampler2D uDmgMask;
${NOISE}
${MODEL}
`;
export const DMG_FRAG_MAP = /* glsl */`
// coverage: only where the mark's own surface is what is seen (not glass, openings, proud or recessed parts)
float dmgSlot=floor(vDmgM.z+.5);
vec2 dmgTile=vec2(mod(dmgSlot,${MASK_TILES}.0),floor(dmgSlot/${MASK_TILES}.0));
float dmgCov=smoothstep(.3,.7,texture2D(uDmgMask,(dmgTile*${MASK_N}.0+.5+vDmgM.xy*(${MASK_N}.0-1.))/${MASK_SIZE}.0).r);
if(dmgCov<.004)discard;
{ // past everything a mark draws (soot's reach on a wall, stones' on a floor): nothing to shade
  vec2 dq=vDmgP/max(vDmgI.x,.02);
  float drs=length(vec2(dq.x,dq.y>.0?dq.y*mix(1.,.7,vDmgW):dq.y*mix(1.,1.6,vDmgW)));
  if(min(length(dq),drs)>mix(2.25,1.88,vDmgW))discard; // (soot past rs 1.85 is under 1%)
}
DmgOut dmgO=dmgEval(vDmgP,vDmgA,vDmgI,vDmgW);
diffuseColor.rgb=dmgO.col;
vec2 dmgE=abs(vDmgM.xy-.5)*2.;
diffuseColor.a=clamp(dmgO.a,.0,1.)*vDmgF*dmgCov*(dmF(.9,1.,max(dmgE.x,dmgE.y)));
if(diffuseColor.a<.004)discard;
`;
// The full light loop (and the GI body chained after it) runs only where a mark shows its own material; soot,
// cracks and pocks past the crater (most of each quad, and where marks overlap) are dark and matte, so they take
// the ambient and sky light alone: the bulk of the marks' cost where they pile up (DAMAGE budget, +0.5 ms).
export const DMG_LIT_OPEN = 'if (dmgO.lit > 0.5) {\n';
export const DMG_FRAG_UNLIT = /* glsl */`
}else{
  vec3 dmgIrr=ambientLightColor;
  #if NUM_HEMI_LIGHTS > 0
  for(int i=0;i<NUM_HEMI_LIGHTS;i++)dmgIrr+=getHemisphereLightIrradiance(hemisphereLights[i],normal);
  #endif
  #ifdef GI_HOOKED
  // indoors the cheap path darkens and loses outdoor fog like the wall under it (src/gi_shader.js)
  if(giMode>.5){giVSurf=giSurfVis(vWPosAO,normalize(inverseTransformDirection(normal,viewMatrix)));dmgIrr*=giVSurf+(1.-giVSurf)*giAmb;}
  #endif
  #if NUM_DIR_LIGHTS > 0
  dmgIrr+=directionalLights[0].color*max(dot(normal,directionalLights[0].direction),.0);
  #endif
  reflectedLight.indirectDiffuse=dmgIrr*BRDF_Lambert(diffuseColor.rgb);
}
`;
export const DMG_FRAG_ROUGH = /* glsl */`
roughnessFactor = dmgO.rough;
`;
export const DMG_FRAG_METAL = /* glsl */`
metalnessFactor = dmgO.metal;
`;
// the height's slope in the face frame from its screen derivatives, bending the normal
export const DMG_FRAG_NORMAL = /* glsl */`
{
  vec2 dpx=dFdx(vDmgP),dpy=dFdy(vDmgP);
  float hx=dFdx(dmgO.h),hy=dFdy(dmgO.h);
  float det=dpx.x*dpy.y-dpx.y*dpy.x;
  if(abs(det)>1e-12){
    vec2 g=vec2(hx*dpy.y-hy*dpx.y,hy*dpx.x-hx*dpy.x)/det;
    g=clamp(g*uDmgBump,vec2(-6.),vec2(6.));
    normal=normalize(normal-g.x*vDmgU-g.y*vDmgV);
  }
}
`;
export const DMG_FRAG_AO = /* glsl */`
reflectedLight.indirectDiffuse*=dmgO.ao;
// soot and char are matte: a black dielectric would otherwise mirror the sky as a blue sheen and read as no
// darkening at all; bare metal keeps its reflection
float dmgDark=mix(smoothstep(.015,.2,max(max(dmgO.col.r,dmgO.col.g),dmgO.col.b)),1.,dmgO.metal);
reflectedLight.indirectSpecular*=dmgO.ao*mix(.12,1.,dmgDark);
reflectedLight.indirectSpecular*=mix(1.,.4,dmgO.metal*step(.35,dmgO.rough)); // a burnt dent mirrors little sky; scraped steel does
reflectedLight.directSpecular*=mix(.3,1.,dmgDark);
reflectedLight.directDiffuse*=mix(1.,dmgO.ao,.5);
`;
