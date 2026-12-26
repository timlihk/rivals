// What time has done to Old Town's finishes, as GLSL for the surface programs in town_surface.js.
// Everything is a function of the world position, so it lines up across wall sections and paving plates
// and costs no geometry. `coat` (broad wash), `coatUV` and the pn / wxNoise fields are in scope.

// Street layout the wear follows (metres): the main street runs along x between the kerbs at z = +-5, the two
// lanes along z between x = +-21 and +-29, and the piazza fills |x| < 10, |z| < 14.
import * as THREE from 'three';
import { TOWN_SUN } from './town_sun.js';
import { wetSurfaceU } from './wet_surfaces.js';
import { TOWN_RENDER, renderMask, renderCoat } from './town_render.js';

const STREET = { half: 5, laneIn: 21, laneOut: 29, laneMid: 25, piazzaX: 10 };
const CHANNEL = 0.47; // width of the kerb channel: three courses of setts laid along the kerb
// Brick bond (metres): 8 bricks along a 2.4 m tile, 23 courses up it; the same grid the plate is laid on
// (src/town_surface.js RECIPES.brick) and the high-tier joints and face relief are drawn on (`brickHistory`).
export const BRICK = { size: 2.4, cols: 8, rows: 23, joint: 0.0042, arris: 0.013 };
const f = (n) => n.toFixed(2);
const mm = (n) => n.toFixed(4);

// How much fine work the tier can afford: 1 high and ultra, 0.5 tablet and medium, 0 low. Set every frame by
// the paving and surface batches before they draw (src/town_surface.js, src/town_landscape.js).
export const townU = {
  townDetail: { value: 1 },
  townWet: { value: new THREE.Vector2(0, 1) }, // x: residual damp in clear weather, y: sun factor through weather
  townFog: { value: new THREE.Color(0xdcc2a3) },
};
export const detailOf = (quality) => (quality === 'low' ? 0 : quality === 'tablet' || quality === 'medium' ? 0.5 : 1);
export function syncTownU() {
  const game = globalThis.__game;
  townU.townDetail.value = detailOf(game?.qualityLevel);
  townU.townWet.value.set(game?.lighting?.daylight?.damp || 0, game?.weather?.p?.sun ?? 1);
  if (game?.scene?.fog?.color) townU.townFog.value.copy(game.scene.fog.color);
  wetSurfaceU.wetSurface.value.set(0, townU.townDetail.value > 0.9 ? 1 : 0);
}

// Paving, before the plates are read: which way the courses run, relaid patches, and relief near the camera.
// Setts cross the carriageway and three courses follow each kerb as a channel; a patch is laid the other way in
// other stone. Within a few metres the view ray is walked down into the height channel of the relief plate
// (six steps on the high tiers, one on the tablet); beyond that the normal alone carries the relief.
export const pavingTop = (depth) => `
    vec2 tg=vWPosAO.xz; float tLevel=step(abs(vWPosAO.y),.2), tH=.5;
    float tMain=step(${f(STREET.piazzaX)},abs(tg.x)), tLane=step(${f(STREET.half)},abs(tg.y));
    float tz=abs(tg.y), tx=abs(abs(tg.x)-${f(STREET.laneMid)});
    float tEdge=min(mix(9.,abs(tz-${f(STREET.half)}),tMain),mix(9.,abs(tx-4.),tLane));
    float tRoadX=tMain*step(tz,${f(STREET.half)}), tRoadZ=tLane*step(tx,4.)*(1.-tRoadX);
    float tRoad=max(tRoadX,tRoadZ)*tLevel, tChannel=step(tEdge,${f(CHANNEL)})*tRoad;
    vec2 tpc=tg*vec2(.083,.127)+3.7, tpi=floor(tpc);
    vec2 tpe=(vec2(.1+.3*ph(tpi+7.),.1+.3*ph(tpi+13.))-abs(fract(tpc)-.5-(vec2(ph(tpi+3.),ph(tpi+5.))-.5)*.3))/vec2(.083,.127);
    float tPd=min(tpe.x,tpe.y), tPatch=step(.6,ph(tpi))*step(0.,tPd)*tLevel;
    float tSwap=abs((tRoadX*(1.-tChannel)+tRoadZ*tChannel)*tLevel-tPatch);
    vec2 tDx=dFdx(vMapUv), tDy=dFdy(vMapUv), tUv=vMapUv;
    if(tSwap>.5){tUv=tUv.yx; tDx=tDx.yx; tDy=tDy.yx;}
    tUv+=tPatch*(vec2(.37,.61)+ph(tpi+29.));
    float tNear=tLevel*(1.-smoothstep(6.,12.,length(vWPosAO-cameraPosition)));
    if(townDetail>.25 && tNear>.01){
      vec3 tV=normalize(cameraPosition-vWPosAO);
      mat2 tP=mat2(dFdx(tg),dFdy(tg));
      if(abs(determinant(tP))>1e-10){
        vec2 dir=-(mat2(dFdx(vMapUv),dFdy(vMapUv))*inverse(tP)*(tV.xz/max(tV.y,.2)))*${depth.toFixed(4)}*tNear;
        if(tSwap>.5)dir=dir.yx;
        if(townDetail>.9){
          vec2 du=dir/6., u=tUv; float t=0., hd=1.-textureGrad(normalMap,u,tDx,tDy).b;
          for(int i=0;i<6;i++){ if(t>=hd)break; u+=du; t+=1./6.; hd=1.-textureGrad(normalMap,u,tDx,tDy).b; }
          float a=hd-t, b0=(1.-textureGrad(normalMap,u-du,tDx,tDy).b)-(t-1./6.);
          tUv=mix(u,u-du,clamp(a/(a-b0-1e-5),0.,1.));
        } else tUv+=dir*(1.-textureGrad(normalMap,tUv,tDx,tDy).b)*.7;
      }
    }`;

// Paving, after the colour plate: dirt and damp lying in the gutters, wheel-polished bands, dust drifted to the
// foot of walls and props (src/town_settle.js), a few low spots that stay damp and catch the sky, the other
// stone of a relaid patch with its dark perimeter joint, and the course line where the channel meets the road.
export const pavingHistory = `
    float tFine=pn(tg*2.3+7.);
    float tGutter=(1.-smoothstep(.03,.5+1.3*coat,tEdge))*tLevel;
    float tTrack=tMain*step(tz,${f(STREET.half)})*(exp(-8.*(tz-1.05)*(tz-1.05))+exp(-8.*(tz-3.1)*(tz-3.1)))
      +tLane*step(tx,4.)*(exp(-8.*(tx-.95)*(tx-.95))+exp(-8.*(tx-2.75)*(tx-2.75)));
    tTrack=clamp(tTrack,0.,1.)*(.35+.65*coat)*tLevel;
    float tLow=smoothstep(.6,.7,pn(tg*.17+3.)*.8+tFine*.2)*(.3+.7*tGutter)*tLevel;
    vec4 tSet=texture2D(townSettle,(tg-townSettleBox.xy)*townSettleBox.zw); float tCrev=tSet.r;
    float tDrift=smoothstep(.42,.95,tCrev*(.62+.7*tFine))*tLevel;
    diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*mix(vec3(.8,.84,.9),vec3(1.12,.98,.84),ph(tpi+17.)),tPatch);
    diffuseColor.rgb*=1.-.45*tPatch*(1.-smoothstep(0.,.03,tPd));
    diffuseColor.rgb*=1.-.3*tRoad*(1.-smoothstep(0.,.025,abs(tEdge-${f(CHANNEL)})));
    diffuseColor.rgb*=(1.-tGutter*(.3+.3*tFine))*(1.+.2*tTrack)*(1.-.46*tLow);
    // the kerb's arris, worn pale and nicked by a century of wheels
    diffuseColor.rgb*=1.+.3*(1.-smoothstep(.012,.06,tEdge))*step(.3,ph(floor(tg*5.3)))*(.5+.5*tFine)*tLevel;
    if(townDetail>.9){
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.27,.225,.165)*(.7+.5*tFine),tDrift*.62)*(1.-.22*tCrev*tCrev*tLevel-.24*pow(tCrev,5.)*tLevel);
      float tDebris=step(.84,ph(floor(tg*7.1)))*smoothstep(.25,.75,tFine)*max(tGutter*.65,smoothstep(.55,.92,tCrev))*tLevel;
      diffuseColor.rgb=mix(diffuseColor.rgb,mix(vec3(.22,.23,.14),vec3(.34,.24,.13),ph(floor(tg*7.1)+5.)),tDebris*.65);
    }else diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.27,.225,.165)*(.7+.5*tFine),tDrift*.62)*(1.-.3*tCrev*tCrev*tLevel);
    // lantern shadows: the settle map is walked towards each lantern while the ray is still below about a
    // metre; whatever stands there takes the light away, sharp at its foot and soft further off
    if(townDetail>.4) for(int tk=0;tk<2;tk++){
      vec2 tdl=townLantern(vWPosAO,tk).xz-tg; float tll=length(tdl), tsh=1.;
      if(tll<14.) for(int ti=1;ti<=5;ti++){
        float tt=float(ti)*.034;
        float tv=texture2D(townSettle,(tg+tdl*tt-townSettleBox.xy)*townSettleBox.zw).r;
        tsh=min(tsh,clamp((1.-tv)*1.4/(.1+.32*tt*tll),0.,1.));
      }
      tsh=.12+.88*tsh*tsh;
      if(tk==0) townShade0=tsh; else townShade1=tsh;
    }
    float tGloss=(1.-.28*tTrack)*(1.-.78*tLow);`;

// Paving, after the relief normal: the carriageway's crown (a fall of about 3.5 % to each gutter, steeper in the
// channel), the slow unevenness of old ground and the settlement of each relaid patch. No geometry: the low
// sun does the rest.
export const pavingNormal = `
    vec2 tRip=vec2(0.);
    {
      vec2 fall=vec2(tRoadZ*sign(tg.x)*(abs(tg.x)-${f(STREET.laneMid)})*.0085,tRoadX*tg.y*.007)*(1.+tChannel);
      vec2 sag=(vec2(pn(tg*.42+vec2(.6,0.)),pn(tg*.42+vec2(0.,.6)))-pn(tg*.42))*.1;
      sag+=tPatch*(vec2(ph(tpi+41.),ph(tpi+43.))-.5)*.06;
      if(wxRain>.01 && tLevel>.5 && dot(vViewPosition,vViewPosition)<256.){
        vec2 rc=tg*1.85, ri=floor(rc); float rs=ph(ri+13.7);
        vec2 ro=fract(rc)-(.30+.40*vec2(rs,fract(rs*17.3)));
        float rl=length(ro), rage=fract(wxTime*(.85+.35*rs)+rs);
        float rcr=(rl-rage*.34)*46., rring=rcr*exp(-rcr*rcr)*(1.-rage)*smoothstep(0.,.12,rage);
        tRip=ro/max(.001,rl)*rring*.26*wxRain;
      }
      normal=normalize(normal+mat3(viewMatrix)*vec3(fall.x+sag.x,0.,fall.y+sag.y)*tLevel);
    }`;

// Limewash, in the order it happened. An older coat in another earth colour shows wherever the last one has
// worn thin (soft edges, low on the wall and under the sills first); the last coat went on in lifts, so it
// changes a little from one scaffold band to the next and bleaches towards the top. Cement mends stand proud
// with a trowelled edge that takes the light. Where the render has fallen there is a real hole: a ragged
// edge with the render's thickness lit on one side and its shadow thrown on the masonry behind (brick on
// most walls, rubble on some), a ring of bare scratch coat round it. Then damp, tide line, runs and cracks.
const SUN = TOWN_SUN.dir;
export const limewashDecl = `
uniform float townDetail;
float twChalk(vec2 uv){return wxNoise(uv*vec2(1.25,.48))*.59+wxNoise(uv*4.1)*.26+wxNoise(uv*14.4)*.15;}
// 1 where the render is gone. uv: wall coordinates in metres (along, up); k: how damp the foot is here
float twFallen(vec2 uv,float k){return smoothstep(.716,.724,twChalk(uv)+.16*k+.05*(pn(uv*.26)-.5)+.012*wxNoise(uv*47.));}
float twMend(vec2 uv,out float id){
  vec2 pc=uv*vec2(.23,.36), pid=floor(pc); id=wxHash(pid+5.);
  vec2 pl=abs(fract(pc)-.5-.24*(vec2(wxHash(pid),wxHash(pid+9.))-.5));
  return step(.66,wxHash(pid+3.))*(1.-smoothstep(.155,.162,max(pl.x*(.8+id),pl.y*1.2)+.02*wxNoise(uv*5.)+.004*wxNoise(uv*31.)));
}`;
export const limewashHistory = `
    vec3 wN=normalize(cross(dFdx(vWPosAO),dFdy(vWPosAO))); wN*=sign(dot(wN,cameraPosition-vWPosAO));
    float wAlongX=step(abs(wN.x),abs(wN.z));
    // the light in the wall's own plane (along, up): the sun on a lit wall, the sky from above on a shaded one
    float wLit=dot(wN,vec3(${SUN.map(f).join(',')}));
    vec2 wSun=wLit>.05 ? normalize(vec2(mix(${f(SUN[2])},${f(SUN[0])},wAlongX),${f(SUN[1])})) : vec2(0.,1.);
    float chalk=twChalk(coatUV);
    // indoors: pale limewash over a painted dado, kept in better repair
    float wIn=step(.15,townInside(vWPosAO));
    diffuseColor.rgb=mix(diffuseColor.rgb,mix(vec3(.8,.76,.66),diffuseColor.rgb*.8,step(mod(vWPosAO.y,3.2),1.05)),wIn*.85);
    diffuseColor.rgb*=1.-.5*wIn*(1.-smoothstep(0.,.018,abs(mod(vWPosAO.y,3.2)-1.05)));
    float rise=1.05+coat*1.5;
    float damp=1.-smoothstep(0.,rise,vWPosAO.y);
    // the coat before this one, and the lifts of this one
    float wFloor=mod(vWPosAO.y,3.2);
    float wSill=smoothstep(1.05,.9,wFloor)*smoothstep(.1,.7,wFloor);
    float wWorn=(1.-.6*wIn)*smoothstep(.46,.62,pn(coatUV*vec2(.55,.8)+31.)*.6+wxNoise(coatUV*2.7)*.25+wxNoise(coatUV*11.)*.15+.2*damp+.07*wSill);
    vec3 wFirst=mix(diffuseColor.rgb*vec3(1.1,.84,.62),mix(diffuseColor.rgb,vec3(.78,.72,.6),.7),step(.5,pn(coatUV*.045+7.)));
    float wLift=floor(vWPosAO.y/1.85+.35*pn(vec2(coatUV.x*.7,2.)));
    diffuseColor.rgb*=.93+.14*wxHash(vec2(wLift,3.))+.03*sin(coatUV.x*41.+wxNoise(coatUV*3.)*6.);
    diffuseColor.rgb=mix(diffuseColor.rgb,mix(diffuseColor.rgb,vec3(dot(diffuseColor.rgb,vec3(.33)))*1.12,.4),smoothstep(3.,8.,vWPosAO.y)*.5);
    diffuseColor.rgb=mix(diffuseColor.rgb,wFirst*(.85+.25*chalk),wWorn*.78);
    // soot and dust washed down under the sills, rain runs
    float wStreak=wxNoise(vec2(coatUV.x*19.,coatUV.y*.7))*smoothstep(.35,.75,wxNoise(vec2(coatUV.x*3.1,floor(vWPosAO.y/3.2))));
    diffuseColor.rgb*=1.-.34*wSill*wStreak;
    float wMendId; float mend=twMend(coatUV,wMendId);
    float run=smoothstep(.5,.9,wxNoise(vec2(coatUV.x*4.7,coatUV.y*.19)))*wxNoise(vec2(coatUV.x*26.,coatUV.y*.55));
    diffuseColor.rgb*=1.-run*.3*(1.-mend);
    diffuseColor.rgb*=1.-damp*(.17+chalk*.3);
    float tide=exp(-22.*(vWPosAO.y-rise*.8)*(vWPosAO.y-rise*.8))*(.4+.6*chalk);
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.80,.78,.72),tide*.16);
    // cement mends: unpainted grey or painted over a shade off, floated flat, edges proud of the wall
    vec3 wCement=mix(vec3(.47,.45,.41),diffuseColor.rgb*vec3(1.1,1.09,1.04)+.015,step(.45,wMendId))*(.9+.16*wxNoise(coatUV*23.));
    diffuseColor.rgb=mix(diffuseColor.rgb,wCement,mend*.9);
    float wFall=twFallen(coatUV,damp-.35*wIn)*(1.-mend)*(1.-wIn*.88);
    float wRelief=0.;
    if(townDetail>.9){
      float mId; float mB=twMend(coatUV-wSun*.012,mId), mF=twMend(coatUV+wSun*.012,mId);
      wRelief=(mend-mB)*.5-(mF-mend)*.0;
      float fTo=twFallen(coatUV+wSun*.022,damp), fFrom=twFallen(coatUV-wSun*.016,damp);
      wRelief+=-(wFall*(1.-fTo))*.62+((1.-wFall)*fFrom)*.3;
    } else wRelief=-.25*wFall*(1.-smoothstep(.724,.748,chalk+.16*damp));
    vec2 cc=vec2(coatUV.x*.41,coatUV.y*.31); float cid=floor(cc.x);
    float cx=fract(cc.x)-.5-.34*(wxNoise(vec2(cid*7.3,coatUV.y*.8))-.5)-.045*(wxNoise(vec2(cid,coatUV.y*7.))-.5);
    float cw=max(.0028,fwidth(cc.x)*.8);
    float crack=(1.-smoothstep(0.,cw,abs(cx)))*smoothstep(.42,.6,wxNoise(vec2(cid*3.1,coatUV.y*.37)))*step(.35,wxHash(vec2(cid,5.)))*min(1.,.0028/cw*1.6);
    diffuseColor.rgb*=1.-.55*crack*(1.-wFall);
    // bare scratch coat round the hole, then the masonry in it
    float skin=smoothstep(.680,.714,chalk+.16*(damp-.35*wIn)+.05*(pn(coatUV*.26)-.5))*(1.-mend)*(1.-wIn*.85);
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.4,.35,.27)*(.75+.4*wxNoise(coatUV*38.)),skin*.55);
    float wRubble=step(.62,pn(coatUV*.06+19.));
    vec2 bond=coatUV*mix(vec2(3.9,13.2),vec2(2.6,5.1),wRubble);
    bond.x+=floor(bond.y)*.5+wRubble*.6*wxNoise(vec2(floor(bond.y)*3.,1.));
    bond+=wRubble*.22*(vec2(wxNoise(coatUV*5.),wxNoise(coatUV*5.+11.))-.5);
    vec2 joint=abs(fract(bond+.012*wxNoise(coatUV*22.))-.5);
    float mortar=smoothstep(.4-.04*wRubble,.485,max(joint.x,joint.y));
    float wUnit=wxHash(floor(bond));
    vec3 clay=mix(vec3(.33,.18,.11)*(.7+.5*wUnit),vec3(.42,.39,.33)*(.65+.5*wUnit),wRubble);
    clay*=.86+.28*wxNoise(coatUV*61.);
    clay=mix(clay,vec3(.4,.36,.29)*(.8+.3*wxNoise(coatUV*90.)),mortar)*(1.-.25*mortar);
    diffuseColor.rgb=mix(diffuseColor.rgb,clay,wFall);
    // rust from old iron fixings (cramps, brackets, shutter stays) runs down the wall: the shared damage model at
    // wall scale, its stain and run only; desktop tiers
    if(townDetail>.9){
      vec4 wRust=paintDamage(coatUV*.42,.75,1.);
      diffuseColor.rgb*=mix(vec3(1.),vec3(.70,.47,.29),max(wRust.z*.6,wRust.y*.35)*(1.-wFall)*(1.-wIn));
    }
    diffuseColor.rgb*=1.+wRelief;
    if(townDetail>.9){
      diffuseColor.rgb*=1.-(1.-wIn)*.26*(1.-smoothstep(0.,.22,vWPosAO.y));
      diffuseColor.rgb*=1.-wIn*(.26*(1.-smoothstep(0.,.14,wFloor))+.20*smoothstep(3.0,3.18,wFloor));
    }else diffuseColor.rgb*=1.-(1.-wIn)*.22*(1.-clamp(vWPosAO.y*4.5,0.,1.));`;

// Painted joinery (shutters, doors, gates): the shared paint-damage model in the wall's plane. Where a flake has
// gone the wood is bare and silvered along the grain, the paint round it has lifted paler, and long scratches
// show the same wood. More of it low down, where the rain splashes back.
export const joineryHistory = `
    vec4 jd=paintDamage(coatUV*1.6,.55+.4*(1.-smoothstep(.2,1.4,mod(vWPosAO.y,3.2))),length(fwidth(coatUV))*1.6);
    vec3 jBare=vec3(.36,.33,.29)*(.62+.5*pn(vec2(coatUV.x*70.,coatUV.y*2.5)));
    diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*1.16+.035,jd.y*.6);
    diffuseColor.rgb=mix(diffuseColor.rgb,jBare,max(jd.x,jd.w*.6));`;

// Timber crates, benches, posts and stalls: weathered along the grain and damped at the ground.
export const timberHistory = `
    if(townDetail>.9){
      float tFoot=1.-smoothstep(0.,.26,vWPosAO.y);
      float tStreaks=wxNoise(vec2(coatUV.x*14.,coatUV.y*1.9))*coat;
      diffuseColor.rgb*=.88+.22*tStreaks;
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.56,.52,.46),.14*smoothstep(.55,.85,coat)*(1.-tFoot));
      diffuseColor.rgb*=1.-.34*tFoot;
    }else diffuseColor.rgb*=1.-.30*(1.-clamp(vWPosAO.y*4.,0.,1.));`;

// Brick: the bell towers, chimney stacks and the far rows. The plate carries the bond and the clay colours; on
// the high tiers the joints are drawn again analytically on the same grid, so they stay crisp at any distance:
// a dark lime recess with a pale lip, a worn rounded arris, every brick its own clay (burnt headers, pale sanded
// ones), tool and sand grain where a pixel can resolve it, then rain runs, soot under the coping, splash-back
// and moss at the foot.
export const brickHistory = `
    if(townDetail>.9){
      vec2 bM=vMapUv*${mm(BRICK.size)};
      float bPx=max(length(dFdx(bM)),length(dFdy(bM)));
      vec2 bG=vMapUv*vec2(${mm(BRICK.cols)},${mm(BRICK.rows)});
      float bRow=floor(bG.y), bId=mod(bRow,${mm(BRICK.rows)}), bRy=bG.y-bRow;
      float bX=bG.x+bId*.5+wxHash(vec2(bId,19.))*.48, bCol=floor(bX), bRx=bX-bCol;
      float bC=mod(bCol,${mm(BRICK.cols)});
      vec2 bKey=vec2(bC,bId);
      float bW=${mm(BRICK.size / BRICK.cols)}, bH=${mm(BRICK.size / BRICK.rows)};
      vec2 bE=vec2(min(bRx,1.-bRx)*bW,min(bRy,1.-bRy)*bH);
      vec2 bSg=vec2(bRx<.5?1.:-1.,bRy<.5?1.:-1.);
      float bArris=${mm(BRICK.arris)}, bHalf=${mm(BRICK.joint)};
      // worn arrises: the edge wanders a little and here and there a corner is knocked off
      float bChip=(wxNoise(bM*41.+3.)-.5)*.006+.010*smoothstep(.66,.92,wxNoise(bM*17.+7.));
      float bD=min(bE.x,bE.y)+min(1.,.006/bPx)*bChip;
      float bFade=min(1.,bArris/bPx);
      float bBev=(1.-smoothstep(bHalf,bArris,max(bD,0.)))*bFade;
      float bCov=min(clamp((bHalf-bD)/bPx+.5,0.,1.),2.*bHalf/bPx);
      vec3 bClay=diffuseColor.rgb;
      float bT=wxHash(bKey+13.);
      bClay*=mix(vec3(1.),mix(vec3(.84,.74,.70),vec3(1.12,1.04,.95),bT),.62*(1.-bCov));
      bClay=mix(bClay,vec3(.20,.115,.085),step(.88,wxHash(bKey+29.))*.55*(1.-bCov));
      bClay=mix(bClay,vec3(.50,.37,.27),step(.84,wxHash(bKey+37.))*.38*(1.-bCov));
      // shadows at the underside of each brick and where the recess darkens toward the next course
      float bUp=inverseTransformDirection(normalize(vNormal),viewMatrix).y;
      float bWall=1.-smoothstep(.5,.9,abs(bUp));
      bClay*=1.-.18*bBev*(.6+.4*bT);
      bClay*=1.-.20*bBev*bSg.y*bWall;
      // face: sand and tool grain, only where a pixel can still resolve it
      float bFine=1.-smoothstep(.003,.011,bPx);
      float bGrain=wxNoise(bM*vec2(71.,113.))*.55+wxNoise(bM*227.)*.45;
      bClay*=1.+.13*bFine*(bGrain-.5)*(1.-bCov);
      // the joint itself: pale mortar, dark in the recess beside it
      vec3 bMortar=vec3(.40,.375,.33)*(.82+.36*wxNoise(bM*61.));
      bClay=mix(bClay,bMortar,bCov*.86);
      bClay*=1.-.56*bCov*smoothstep(0.,bHalf,max(bD,0.));
      // weather: damp at the foot and rising up the courses, rain runs and their pale lime, moss, soot bands
      float bHgt=vWPosAO.y;
      float bFoot=1.-smoothstep(0.,1.5+1.1*coat,bHgt);
      float bRun=smoothstep(.42,.86,wxNoise(vec2(coatUV.x*2.3,coatUV.y*.12)))*smoothstep(.18,.72,wxNoise(vec2(coatUV.x*12.,coatUV.y*.43)));
      bClay*=(1.-.36*bFoot)*(1.-.24*bRun);
      bClay=mix(bClay,vec3(.19,.22,.14),bFoot*.30*smoothstep(.42,.8,wxNoise(coatUV*2.1+7.)));
      bClay=mix(bClay,vec3(.24,.235,.21),smoothstep(.55,.9,wxNoise(vec2(coatUV.x*1.3,bHgt*.06+3.)))*.22);
      diffuseColor.rgb=bClay;
    }`;

// Dressed stone and ashlar: damp and splash-back at the foot, soot and rain runs from the coping. On the high
// tiers the joints are then drawn again from the bond `o` (src/town_surface.js), analytically and so crisp at
// any distance: a chipped mortar line never wider than a pixel, an arris rounded back from it that takes the
// sky on the side facing it, every stone with its own tone and tilt, and the mottling, tool marks, grain and
// pits of the face, each only where a pixel can still resolve it. The plate alone carries the joints on the
// other tiers.
export const ASHLAR_JOINT = { half: 0.0035, arris: 0.015, depth: 0.006 }; // metres: half the mortar line, the arris radius, how deep the joint sits
const JOINT = ASHLAR_JOINT;
const table = (name, values) => `const float ${name}[${values.length}] = float[${values.length}](${values.map(mm).join(',')});`;
export const stoneHistory = (o) => `
${table('sShift', o.shift)}
${table('sInset', o.inset)}
    float sFoot=1.-smoothstep(0.,.35+1.2*coat,vWPosAO.y);
    float sRun=smoothstep(.45,.9,wxNoise(vec2(coatUV.x*3.9,coatUV.y*.16)))*wxNoise(vec2(coatUV.x*21.,coatUV.y*.5));
    diffuseColor.rgb*=(1.-sFoot*.42)*(1.-sRun*.34)*(1.-(townDetail>.9?.26*(1.-smoothstep(0.,.22,vWPosAO.y)):.22*(1.-clamp(vWPosAO.y*4.5,0.,1.))));
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.21,.23,.15),sFoot*smoothstep(.5,.8,wxNoise(coatUV*2.3))*.3);
    vec2 sSlope=vec2(0.), sTilt=vec2(0.); float sMicro=0.;
${renderMask}
    if(townDetail>.9){
      vec2 sM=vMapUv*${mm(o.size)};
      float sPx=max(length(dFdx(sM)),length(dFdy(sM))); // metres per pixel: every fine term is faded by it
      vec2 sG=vMapUv*vec2(${mm(o.cols)},${mm(o.rows)});
      float sRow=floor(sG.y), sId=mod(sRow,${mm(o.rows)}), sRy=sG.y-sRow;
      int sR=int(sId);
      float sX=sG.x+sId*.5+sShift[sR], sCol=floor(sX), sRx=sX-sCol, sC=mod(sCol,${mm(o.cols)});
      // the stone's two ends (fractions of a stone): sLo and sHi are its distances from them
      float sL0=sInset[sR*${o.cols}+int(sC)], sL1=sInset[sR*${o.cols}+int(mod(sC+1.,${mm(o.cols)}))];
      float sA=sRx-sL0, sB=sRx-1.-sL1, sLo=sA, sHi=-sB, sFace=sCol;
      if(sA<0.){ sFace=sCol-1.; sHi=-sA; sLo=sA+1.+sL0-sInset[sR*${o.cols}+int(mod(sC-1.,${mm(o.cols)}))]; }
      else if(sB>0.){ sFace=sCol+1.; sLo=sB; sHi=1.-sB-sL1+sInset[sR*${o.cols}+int(mod(sC+2.,${mm(o.cols)}))]; }
      vec2 sE=vec2(min(sLo,sHi)*${mm(o.size / o.cols)},min(sRy,1.-sRy)*${mm(o.size / o.rows)}); // metres to the nearest joints
      vec2 sSg=vec2(sLo<sHi?1.:-1.,sRy<.5?1.:-1.); // which way each joint lies
      vec2 sQ=max(vec2(${mm(JOINT.arris)})-sE,0.); float sQd=length(sQ);
      vec2 sGr=sQ/max(sQd,1e-5)*sSg; // the direction away from the joint, zero on the face
      // metres to the joint, rounded off at the corners: the edge wanders a little and here and there a piece
      // has gone from it (kept out of the reading once a pixel is wider than the chips)
      float sD=max(${mm(JOINT.arris)}-sQd+min(1.,.006/sPx)*((wxNoise(sM*83.)-.5)*.004+smoothstep(.62,.9,wxNoise(sM*19.+4.))*.010),0.);
      float sBev=(1.-smoothstep(${mm(JOINT.half)},${mm(JOINT.arris)},sD))*min(1.,${mm(JOINT.arris)}/sPx);
      float sCov=min(clamp((${mm(JOINT.half)}-sD)/sPx+.5,0.,1.),2.*${mm(JOINT.half)}/sPx); // the mortar line, box-filtered
      vec2 sKey=vec2(sFace,sId);
      diffuseColor.rgb*=(${mm(1 - TOWN_RENDER.stone / 2)}+${mm(TOWN_RENDER.stone)}*wxHash(sKey+7.))*mix(vec3(1.04,1.,.94),vec3(.97,.995,1.03),wxHash(sKey+19.));
      diffuseColor.rgb*=(1.-.22*sBev)*mix(vec3(1.),vec3(.64,.61,.57),sCov);
      // the sky: the top arris of a stone takes it, the bottom one is shut from it (on walls only)
      float sWall=1.-smoothstep(.5,.9,abs(inverseTransformDirection(normalize(vNormal),viewMatrix).y));
      diffuseColor.rgb*=1.-.20*sBev*sGr.y*sWall;
      float sT=clamp((sD-${mm(JOINT.half)})/${mm(JOINT.arris - JOINT.half)},0.,1.);
      sSlope=sGr*(6.*sT*(1.-sT))*${mm(JOINT.depth / (JOINT.arris - JOINT.half))}*min(1.,${mm(JOINT.arris - JOINT.half)}/sPx);
      sTilt=(vec2(wxHash(sKey+31.),wxHash(sKey+37.))-.5)*.04;
      // the face itself, octave by octave (60, 25, 10 and 4 mm), each only where a pixel can still resolve it
      float sOn=1.-sBev;
      float sA1=pn(sM*17.+3.), sA2=pn(sM.yx*41.+11.);
      float sW1=1.-smoothstep(.012,.03,sPx), sW2=1.-smoothstep(.005,.012,sPx);
      float sFine=sW1*(sA1-.5)*.10+sW2*(sA2-.5)*.10, sH=sW1*(sA1-.5)*.0024+sW2*(sA2-.5)*.0016;
      if(sW2>.01){
        float sA3=pn(sM*103.+5.), sA4=pn(sM*271.+9.), sW3=1.-smoothstep(.002,.005,sPx), sW4=1.-smoothstep(.0008,.002,sPx);
        sFine+=sW3*(sA3-.5)*.12+sW4*(sA4-.5)*.14;
        sH+=sW3*(sA3-.5)*.0010+sW4*(sA4-.5)*.0005;
        vec2 sPc=sM/.011, sPi=floor(sPc); // pits of mixed size, in drifts: some patches are eaten, most are sound
        vec2 sPo=fract(sPc)-.5-(vec2(wxHash(sPi+73.),wxHash(sPi+77.))-.5)*.4;
        float sPitR=.06+.22*wxHash(sPi+79.);
        float sPit=(wxHash(sPi+71.)>.58+.5*sA1?1.-smoothstep(sPitR*.35,sPitR,length(sPo)):0.)*sW3;
        // chisel marks 5 mm apart, each stone cut its own way
        float sAng=(wxHash(sKey+53.)<.5?-.55:.55)+(wxHash(sKey+59.)-.5)*.35;
        float sLine=sin(dot(sM,vec2(sin(sAng),cos(sAng)))*1256.6+wxNoise(sM*37.)*2.5)*(.3+.7*wxNoise(sM*61.+9.))*(1.-smoothstep(.0015,.004,sPx));
        sFine+=-.40*sPit+.12*sLine;
        sH+=-.0009*sPit+.00025*sLine;
      }
      diffuseColor.rgb*=1.+sFine*sOn;
      sMicro=sH*sOn;
      sSlope*=1.-trOn; sTilt*=1.-trOn; sMicro*=1.-.7*trOn;
    }
${renderCoat('(1.-sFoot*.42)*(1.-sRun*.34)')}`;

// Ashlar, after the plate's relief normal: the arris bevel and each stone's tilt in the plate's own tangent
// frame, then the micro relief of the face.
export const stoneNormal = `
    if(townDetail>.9){
      normal=normalize(normal-tbn[0]*sSlope.x-tbn[1]*sSlope.y+tbn[0]*sTilt.x+tbn[1]*sTilt.y);
      normal=microNormal(-vViewPosition,normal,vec2(dFdx(sMicro),dFdy(sMicro)));
    }`;

// Concrete barriers, planters and dressed plaster props: mottled water streaks and damp splash-back inside the town.
export const plasterHistory = `
    float pIn=step(abs(vWPosAO.x),63.5)*step(abs(vWPosAO.z),43.5);
    if(townDetail>.9){
      float pFoot=(1.-smoothstep(0.,.30,vWPosAO.y))*pIn;
      float pRun=smoothstep(.48,.88,wxNoise(vec2(coatUV.x*3.4,coatUV.y*.22)))*wxNoise(vec2(coatUV.x*17.,coatUV.y*.6))*pIn;
      diffuseColor.rgb*=(1.-.36*pFoot)*(1.-.20*pRun);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.24,.23,.18),pFoot*smoothstep(.45,.82,coat)*.22);
    }else diffuseColor.rgb*=1.-.32*(1.-clamp(vWPosAO.y*3.5,0.,1.))*pIn;`;

// The lamps have just come on. Street lanterns stand every 16 m on alternate sides of the main street (none
// in the piazza); each house front carries two bracket lamps over its shop board. Their light is added to the
// finishes analytically (inverse square, no shadow), so it shows in the shade and vanishes in the sun.
export const LAMPS = {
  lantern: { pitch: 16, rows: [[5.5, 12], [-5.5, 4]], minX: 10, maxX: 53, y: 6.25, power: 46 },
  shop: { fronts: [[-43, 9, 2.19], [-45, 31, 1.97], [-41, -20, 2.19], [-15, 16, 2.19]], out: 0.48, y: 3.1, power: 1.25 },
  alley: { x: 53, z: 44.55, y: 2.75, power: 9 }, // one bracket lamp on each garden wall that closes an alley
  colour: [1, 0.62, 0.3],
  dusk: 1, // the lamps against the low sun: accents in the cool shade that still lift the walls behind a figure there
};
// The eight playable houses, as [x, z, width, depth] of the four on the west side (the east four are their
// point mirrors). Inside them the finishes take the light that comes in at the doors and windows: brightest by
// the outer walls, falling off into the room (an added term, like the lamps: it shows in shade only).
export const HOUSES = [[-43, 13, 10, 8], [-45, 35, 9, 8], [-41, -16, 10, 8], [-15, 20, 10, 8]];
const INDOOR = { top: 6.38, wall: 0.15, base: 0.3, door: 0.62, reach: 0.55, colour: [0.95, 0.88, 0.76] };
const L = LAMPS, v3 = (a) => `vec3(${a.map(f).join(',')})`;
// Per-lamp on/off mask (34 entries: 0..6 row 0 lanterns, 7..13 row 1 lanterns, 14..17 alley lamps, 18..33 shop lamps).
export const TOWN_LAMP_COUNT = 34;
export const TOWN_LAMP_U = { townLampOn: { value: new Float32Array(TOWN_LAMP_COUNT).fill(1) } };
export function setTownLamp(i, gain) {
  if (i >= 0 && i < TOWN_LAMP_COUNT) TOWN_LAMP_U.townLampOn.value[i] = Math.max(0, Math.min(1, gain));
}
export function resetTownLamps() { TOWN_LAMP_U.townLampOn.value.fill(1); }
export const lampDecl = `
uniform float townLampOn[${TOWN_LAMP_COUNT}];
// metres inside the outer wall faces of a house (negative outside all of them)
float townInside(vec3 p){
  vec2 q=p.x<0.?p.xz:-p.xz; float d=-9.;
  ${HOUSES.map(([x, z, w, d]) => `d=max(d,-max(abs(q.x-(${f(x)}))-${f(w / 2)},abs(q.y-(${f(z)}))-${f(d / 2)}));`).join(' ')}
  return p.y<${f(INDOOR.top)}?d:-9.;
}
// how much of each lantern row's light reaches this fragment (the paving works it out from what stands on it)
float townShade0=1., townShade1=1.;
vec3 townLantern(vec3 p,int row){
  float ph=row==0?${f(L.lantern.rows[0][1])}:${f(L.lantern.rows[1][1])};
  return vec3(floor((p.x-ph)/${f(L.lantern.pitch)}+.5)*${f(L.lantern.pitch)}+ph,${f(L.lantern.y)},row==0?${f(L.lantern.rows[0][0])}:${f(L.lantern.rows[1][0])});
}
vec3 townLamp(vec3 p,vec3 n){
  float sum=0., ins=townInside(p);
  vec3 indoor=${v3(INDOOR.colour)}*step(${f(INDOOR.wall)},ins)*(${f(INDOOR.base)}+${f(INDOOR.door)}*exp(-max(ins-.3,0.)*${f(INDOOR.reach)}));
  ${L.lantern.rows.map(([z, phase], row) => `{
    float lx=floor((p.x-${f(phase)})/${f(L.lantern.pitch)}+.5)*${f(L.lantern.pitch)}+${f(phase)};
    int li=${row * 7}+clamp(int(floor((lx+${row === 0 ? '52.' : '44.'})/${f(L.lantern.pitch)}+.5)),0,6);
    vec3 d=vec3(lx,${f(L.lantern.y)},${f(z)})-p; float r=dot(d,d);
    sum+=townLampOn[li]*${f(L.lantern.power)}*step(${f(L.lantern.minX)},abs(lx))*step(abs(lx),${f(L.lantern.maxX)})*max(0.,dot(n,d)*inversesqrt(r)*.8+.2)/(r+1.)*townShade${row};
  }`).join('\n  ')}
  {
    int ai=14+(p.x>0.?1:0)+(p.z>0.?2:0);
    vec3 d=vec3(${f(L.alley.x)},${f(L.alley.y)},${f(L.alley.z)})-vec3(abs(p.x),p.y,abs(p.z)); float r=dot(d,d);
    sum+=townLampOn[ai]*${f(L.alley.power)}*max(0.,dot(vec3(n.x*sign(p.x),n.y,n.z*sign(p.z)),d)*inversesqrt(r)*.75+.25)/(r+.2);
  }
  for(int k=0;k<2;k++){
    vec3 q=k==0?p:vec3(-p.x,p.y,-p.z), m=k==0?n:vec3(-n.x,n.y,-n.z);
    ${L.shop.fronts.map(([x, z, s], fi) => `{
      float sg=sign(q.x-(${f(x)}));
      int si=18+k*8+${fi * 2}+(sg>=0.?1:0);
      vec3 d=vec3(${f(x)}+sg*${f(s)},${f(L.shop.y)},${f(z - L.shop.out)})-q; float r=dot(d,d);
      sum+=townLampOn[si]*${f(L.shop.power)}*max(0.,dot(m,d)*inversesqrt(r)*.75+.25)/(r+.12);
    }`).join('\n    ')}
  }
  return ${v3(L.colour)}*sum*${f(L.dusk)}+indoor;
}`;
// Sun that comes in at a door or window falls on the floor at a low angle and would hardly show; indoors the
// direct term on upward faces is lifted so the patches read (the shadow map still decides where they are).
export const sunPatch = `
#include <lights_fragment_end>
  if(townInside(vWPosAO)>.12 && inverseTransformDirection(normal,viewMatrix).y>.6) reflectedLight.directDiffuse*=3.4;`;
export const lampGlow = `
  totalEmissiveRadiance+=diffuseColor.rgb*townLamp(vWPosAO,inverseTransformDirection(normal,viewMatrix));`;

export const pavingDecl = 'uniform sampler2D townSettle; uniform vec4 townSettleBox; uniform float townDetail; uniform vec2 townWet;';
