// Planted and painted surfaces of Headland Park (shader bodies, see src/oceanpark_surface.js).
import { OP_REAL_GRASS, OP_REAL_PAINT, OP_REAL_PAINT_ROUGH, OP_REAL_PAINT_DECL } from './oceanpark_real_glsl.js';


// Mown park lawn after rain: patches of growth and wear, the grain of the blades, clover, dew. Desktop tiers
// add the tufts: clumps a hand's width across with dark gaps between them, in drifts, and dry straw on the crowns.
export const grass = `
opFrame(vWPosAO);
vec2 gp=vWPosAO.xz;
float far=smoothstep(.02,.12,opPx);
vec4 ga=texture2D(opNoise,gp*.017), gb=texture2D(opNoise,gp*.13+.4), gc=texture2D(opNoise,gp*1.1);
vec3 col=mix(vec3(.050,.095,.022),vec3(.105,.165,.040),smoothstep(.25,.75,ga.r*.55+gb.g*.45));
col=mix(col,vec3(.175,.180,.066),smoothstep(.50,.84,gb.r)*.55);
col*=.72+.56*texture2D(opNoise,gp*.0051+.3).g;
float worn=smoothstep(.72,.88,ga.g*.5+gb.r*.5);
col=mix(col,vec3(.125,.098,.060),worn*.75);
float b1=texture2D(opNoise,vec2(gp.x*8.3+gc.g*1.7,gp.y*2.1)).b, b2=texture2D(opNoise,vec2(gp.x*1.9,gp.y*9.1+gc.r*1.7)).b;
float blades=mix(.5,b1*.55+b2*.55,(1.-far)*(1.-worn*.7));
col*=.50+1.02*blades;
float clover=smoothstep(.13,.05,texture2D(opNoise,gp*3.7).a)*smoothstep(.62,.8,gb.g)*(1.-far);
col=mix(col,vec3(.42,.44,.36),clover*.55);
// low sun through the blades
vec3 toEye=normalize(cameraPosition-vWPosAO);
float back=pow(max(dot(-toEye,opSun),0.),3.)*(1.-worn);
col*=1.+.55*back; col+=vec3(.020,.034,.004)*back;
opRough=.88-.22*smoothstep(.45,.7,ga.r); opNK=0.;
opHgt=(blades-.5)*.022*(1.-far)+(gb.g-.5)*.03;
if(opFine>.5){
  float tuft=smoothstep(.30,.72,gc.g*.62+texture2D(opNoise,gp*.41+.7).r*.38);
  col*=mix(.66,1.22,tuft)*(1.-worn*.6);
  float straw=smoothstep(.70,.90,texture2D(opNoise,gp*2.3+.13).b)*smoothstep(.45,.75,gb.r)*.5;
  col=mix(col,vec3(.30,.27,.13),straw);
  opHgt+=(tuft-.5)*.035;
  opRough-=.10*tuft*(1.-far);
}
${OP_REAL_GRASS}
// the lawn as turf (src/turf.js): patchy tone, a ragged bare band at its edges and round what stands on it, trodden paths
{ float bare; col=turfShade(col,gp,ga,gb,gc,bare);
  opRough=mix(opRough,.96,bare); opMN=mix(opMN,vec3(0.,0.,1.),bare*.7); opHgt=mix(opHgt,(gc.b-.5)*.012,bare); }
diffuseColor.rgb=col;
`;

// Painted steel and timber of kiosks, canopies and rides: the colour is the material's own. Sun-chalked
// upper faces, rain runs on the sides, chips to primer and rust where the scan's rust mask and the world
// patch agree (the same scan as the game's paint, read in world metres).
export const paint = `
opFrame(vWPosAO);
float far=smoothstep(.02,.11,opPx);
vec2 gx=dFdx(opP),gy=dFdy(opP);
vec4 scan=textureGrad(map,opP,gx,gy);
#ifdef USE_NORMALMAP
opMN=textureGrad(normalMap,opP,gx,gy).xyz*2.-1.;
#endif
vec3 col=diffuseColor.rgb;
float cloth=step(vMapUv.x,-900.);                       // pennants (src/oceanpark_festive.js): clean dyed cloth
${OP_REAL_PAINT_DECL}${OP_REAL_PAINT}
vec4 nz=texture2D(opNoise,opP*2.3), nl=texture2D(opNoise,(opP+vWPosAO.zx*.3)*.12);
float lum=dot(col,vec3(.3,.6,.1));
float chalk=smoothstep(.30,.72,nl.r)*(.22+.30*opUp);
col=mix(col,vec3(lum)*1.08+.045,chalk);
col*=.86+.24*nl.g;
float streak=smoothstep(.50,.82,texture2D(opNoise,vec2(opP.x*2.6,opP.y*.07)).g)*(1.-opUp);
col*=1.-.30*streak;
float patchK=smoothstep(.42,.68,texture2D(opNoise,(opP+3.)*.085).r);
patchK*=1.-cloth;
float rust=scan.a*patchK*.9;
float chip=smoothstep(.15,.06,nz.a)*smoothstep(.50,.74,nl.g)*(1.-far)*patchK;
col=mix(col,scan.rgb,rust);
col=mix(col,mix(vec3(.30,.31,.30),vec3(.17,.075,.032),smoothstep(.4,.6,nz.g)),chip*.85);
float dirt=texture2D(opNoise,opP*.6).g;
col*=1.-.18*smoothstep(.55,.8,dirt);
float wetTop=opUp*opOpen(vWPosAO)*smoothstep(.35,.6,nl.r);
opRough=mix(.40+.16*nz.g+.22*chalk,.86,max(rust,chip))-.22*wetTop; opMetal=0.; opNK=.8;
opHgt=-chip*.0012+(nz.b-.5)*.00025;
${OP_REAL_PAINT_ROUGH}
diffuseColor.rgb=col;
`;

// Hot-dip galvanised railings, posts and frames: a soft metallic grey, dulled by salt air, white bloom
// and the first brown at welds and feet. Desktop tiers add the rain runs and the sheen of the spangle.
export const galv = `
opFrame(vWPosAO);
float far=smoothstep(.02,.11,opPx);
vec3 gq=vWPosAO*vec3(1.,1.,1.);
vec4 nz=texture2D(opNoise,(opP+gq.zx*.37)*3.1), nl=texture2D(opNoise,(opP+gq.zx*.21)*.23);
vec3 col=diffuseColor.rgb*vec3(.82,.84,.86);
// weathered zinc: soft 2-3 cm mottling and a fine frost where the spangle has dulled (never a dot pattern)
float spangle=nz.g*.62+nz.b*.38;
col*=.86+.20*spangle*(1.-far)+.12*(nl.r-.5);
float bloom=smoothstep(.56,.82,nl.g);
col=mix(col,vec3(.62,.63,.62),bloom*.42);
float rust=smoothstep(.74,.9,nl.r*.6+nz.g*.4);
col=mix(col,vec3(.24,.115,.05),rust*.7);
opMetal=.82*(1.-bloom*.6)*(1.-rust); opRough=.36+.20*bloom+.42*rust+.10*(nz.g-.5); opNK=0.;
opHgt=(nz.g-.5)*.0003;
if(opFine>.5){
  // rain runs down the uprights; what is left of the spangle shows in the sheen
  float run=smoothstep(.48,.86,texture2D(opNoise,vec2(opP.x*2.2,opP.y*.045)).g)*(1.-opUp);
  col*=1.-.16*run; opRough+=.10*run-.10*(spangle-.5)*(1.-far);
}
diffuseColor.rgb=col;
`;
