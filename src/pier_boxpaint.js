// Paint for the cargo boxes that stand off the deck. A box here is five flat faces; everything that makes it
// read as a box up close is evaluated per pixel from the face coordinates (metres): frame, flutes with their
// recess shading, door gear, corner castings, forklift pockets, the joint between stacked boxes, livery
// stencils and the way a decade outdoors has treated the paint. Fine terms fade out with the pixel footprint
// so a stack 150 m away is one quiet tone, not a moire.
// crate attribute: x length, y face kind (0 long side, 1 door end, 2 blank end, 3 roof), z box id, w 1 if it stands on the ground.
import { PR_STACK_DECL, PR_STACK_PRE, PR_STACK_POST } from './pier_real_glsl.js';
export const stackDecl = `
varying vec3 stackTone; varying vec4 vBox;
float inkAt(vec2 unit,vec4 r){
  if(any(lessThan(unit,vec2(0.)))||any(greaterThan(unit,vec2(1.))))return 0.;
  return texture2D(pierInk,vec2(mix(r.x,r.z,unit.x)/1024.,1.-mix(r.w,r.y,unit.y)/512.)).r;
}
float slab(float a,float b,float x,float aa){return smoothstep(a-aa,a+aa,x)*(1.-smoothstep(b-aa,b+aa,x));}
`;

export const stackPaint = `
vec2 q=pierUV; float len=vBox.x, kind=vBox.y, id=vBox.z;
vec3 faceN=inverseTransformDirection(normalize(vNormal),viewMatrix);
float roof=step(2.5,kind), door=step(.5,kind)*step(kind,1.5), side=step(kind,.5);
float wide=mix(2.44,len,max(side,roof)), tall=mix(2.59,2.44,roof);
vec2 e=min(q,vec2(wide,tall)-q), fw=max(fwidth(q),vec2(.0004));
float near=1.-smoothstep(.004,.02,fw.x);
float age=ph(vec2(id,3.7)), lot=ph(vec2(id,11.3));
vec3 tone=stackTone*(.50+.27*lot);
tone=mix(tone,vec3(dot(tone,vec3(.3,.5,.2)))*1.05,.04+.22*age);
vec2 st=q+vec2(id*17.3,id*5.1);
float wash=pf(st*vec2(.9,.6)), streak=mix(pf(st*vec2(15.,1.1)),.5,smoothstep(.012,.06,fw.x)), fleck=mix(pn(st*80.),.5,smoothstep(.006,.03,length(fw)));
// frame members stand proud of the sheet
float post=1.-smoothstep(.115,.115+fw.x,e.x);
float railT=1.-smoothstep(.10,.10+fw.y,tall-q.y), railB=1.-smoothstep(.155,.155+fw.y,q.y);
float frame=mix(max(post,max(railT,railB)),1.-smoothstep(.09,.09+fw.x,min(e.x,e.y)),roof);
float panel=1.-frame;
// flutes: rise, outer flat, fall, inner flat. The arris widens with the pixel footprint and the relief
// lets go before the shading does: at 50 m a flute is five pixels wide, and a hard-edged one samples into
// a chain of glints across the whole face. A face turned from the sun carries no relief at all, or its
// bumped normals would catch light the flat face never sees (the far stacks stand outside the shadow box).
float pitch=mix(.278,.21,roof);
float px=fw.x/pitch, turn=fract(q.x/pitch+.13*lot);
float arris=clamp(.24+1.6*px,.24,.5);
float prof=smoothstep(0.,arris,turn)-smoothstep(.5,.5+arris,turn);
float fine=1.-smoothstep(.16,.45,px), reliefK=(1.-smoothstep(.05,.20,px))*smoothstep(-.02,.12,dot(faceN,pierSun));
float depth=mix(.026,.012,max(roof,door));
float recess=mix(.90,1.-.26*(1.-prof),fine);
float gear=0., gap=0., lift=0.;
if(door>.5){
  // two leaves hung on four hinges each, two lock rods a leaf with cams, keepers, guides and a handle; a rubber seal all round
  float dx=abs(q.x-1.22), rod=min(abs(dx-.22),abs(dx-.78)), ax=fw.x, ay=fw.y;
  float bar=(1.-smoothstep(.019,.019+ax,rod))*slab(.16,2.44,q.y,ay);
  float keep=(1.-smoothstep(.042,.042+ax,rod))*max(slab(.15,.26,q.y,ay),slab(2.32,2.43,q.y,ay));
  float guide=(1.-smoothstep(.030,.030+ax,rod))*max(max(slab(.47,.53,q.y,ay),slab(1.66,1.72,q.y,ay)),slab(2.01,2.07,q.y,ay));
  float out1=dx-.22, out2=dx-.78;
  float handle=max(slab(-.01,.27,out1,ax)*step(dx,.5),slab(-.01,.27,out2,ax))*slab(1.078,1.122,q.y,ay);
  float catchP=max(slab(.24,.29,out1,ax)*step(dx,.6),slab(.24,.29,out2,ax))*slab(1.05,1.15,q.y,ay);
  float hy=min(min(abs(q.y-.42),abs(q.y-.95)),min(abs(q.y-1.64),abs(q.y-2.17)));
  float hinge=slab(.10,.165,e.x,ax)*(1.-smoothstep(.06,.06+ay,hy));
  gear=max(max(max(bar,keep),max(guide,handle)),max(catchP,hinge));
  gap=max(1.-smoothstep(.005,.005+ax,dx),max(slab(.118,.132,e.x,ax),max(slab(.158,.172,q.y,ay),slab(tall-.118,tall-.104,q.y,ay))))*(1.-gear);
  lift=.022*gear*near;
  float dpx=fw.x/.29, dArris=clamp(.2+1.6*dpx,.2,.5);
  turn=fract(dx/.29+.5); prof=smoothstep(0.,dArris,turn)-smoothstep(.55,.55+dArris,turn);
  recess=mix(.92,1.-.2*(1.-prof),1.-smoothstep(.16,.45,dpx));
}
${PR_STACK_DECL}${PR_STACK_PRE}float relief=depth*prof*panel*reliefK*(1.-gear);
// corner castings with their slot, forklift pockets in the bottom rail of the short boxes, and the dark joint between tiers
vec2 corner=vec2(e.x-.09,e.y-.062);
float casting=(1.-roof)*step(e.x,.18)*step(e.y,.124);
float slot=casting*(1.-smoothstep(.8,1.25,length(corner/vec2(.044,.027))));
float pocket=side*step(len,7.)*slab(-.18,.18,abs(q.x-len*.5)-1.03,fw.x)*slab(.03,.125,q.y,fw.y);
float joint=(1.-roof)*(1.-smoothstep(.0,.05+fw.y,e.y));
// livery: one of a few invented marks, or a broad band, or nothing; the registration block at the far end
float livery=ph(vec2(id,23.)), ink=0., bandPaint=0.;
vec4 registry=vec4(15.,175.,595.,422.);
if(side>.5){
  float k=len>7. ? 1.5 : 1.;
  if(livery<.22) ink=inkAt((q-vec2(.42,1.46))/(vec2(3.75,.58)*k),vec4(0.,0.,960.,148.));
  else if(livery<.42) ink=inkAt((q-vec2(.5,1.30))/(vec2(3.41,.70)*k),vec4(606.,152.,910.,214.));
  else if(livery<.50) ink=inkAt((q-vec2(.6,.85))/(vec2(1.25,.90)*k),vec4(644.,238.,922.,418.));
  else if(livery<.66) bandPaint=slab(1.50,2.02,q.y+.22*(q.x/len),fw.y)*panel;
  ink=max(ink,inkAt((q-vec2(len-1.28,1.52))/vec2(.82,.57),registry));
}
if(door>.5) ink=inkAt((q-vec2(1.36,1.72))/vec2(.80,.56),registry)*(1.-gear);
// patches of newer paint, cut square by whoever held the roller
vec2 cell=st*vec2(.55,.8), pc=floor(cell), pl=fract(cell), pa=vec2(ph(pc+7.),ph(pc+13.))*.4+.08;
float patchM=slab(pa.x,pa.x+.42,pl.x,fw.x*.55)*slab(pa.y,pa.y+.38,pl.y,fw.y*.8)*step(.74,ph(pc+3.))*panel*(1.-roof)*(1.-smoothstep(.03,.09,fw.x));
// rust: runs from the top rail, blooms on the frame and at seams, scale on the roof where water stands
float rim=1.-smoothstep(.03,.25,e.y);
float lane=mix(pn(vec2(st.x*41.,q.y*.33+2.)),.5,smoothstep(.006,.022,fw.x)), reach=pn(vec2(st.x*5.3,7.+id));
float run=(1.-roof)*smoothstep(tall-.15-1.9*reach,tall-.09,q.y)*smoothstep(.50,.80,lane);
float damage=.47*streak+.40*wash+.13*fleck;
float rust=smoothstep(.68-.07*age,.80,damage+rim*.13+frame*.07+roof*.07);
float salt=smoothstep(.46,.77,wash+.23*streak)*(.13+.14*rim);
// scrapes at handling height: bare metal in the cut, rust creeping out of it
vec2 drag=vec2(st.x*.52,q.y*9.2); float cellS=ph(floor(drag));
float cut=abs(fract(drag.y)-(.31+.21*sin(drag.x*1.8+cellS*13.)));
float scar=(1.-smoothstep(.010,.030+fwidth(drag.y)*.6,cut))*smoothstep(.86,.95,cellS)*smoothstep(.2,.7,fleck)*near*(1.-roof)*panel;
float halo=(1.-smoothstep(.02,.16,cut))*smoothstep(.86,.95,cellS)*near*(1.-roof)*panel;
float dent=smoothstep(.70,.93,pn(st*vec2(.83,1.17)+5.))*panel;
// compose
tone=mix(tone,mix(tone,vec3(.38,.38,.35),.24)*1.06,patchM*.30);
tone=mix(tone,vec3(.44,.43,.39)*(.8+.3*wash),bandPaint*.68);
tone*=mix(1.,.80,frame*(1.-roof));
tone=mix(tone,tone*1.12+.022,smoothstep(1.1,2.6,q.y)*age*(1.-roof));
tone=mix(tone,vec3(.26,.25,.23),roof*(.32+.30*wash));
float pale=step(.18,dot(tone,vec3(.3,.5,.2)));
tone=mix(tone,mix(vec3(.52,.50,.42),vec3(.045,.05,.055),pale),ink*clamp(1.-rust*1.4-.39*smoothstep(.48,.79,fleck),0.,1.)*.74);
tone=mix(tone,vec3(.22,.22,.20),salt);
tone*=mix(.67,1.10,wash)*(1.-.16*streak);
tone*=mix(vec3(1.),vec3(.50,.36,.27),max(run*.9,halo*.55));
tone=mix(tone,mix(vec3(.049,.022,.012),vec3(.24,.084,.031),fleck),rust*.84);
tone=mix(tone,vec3(.30,.31,.30),scar*.55);
tone=mix(tone,mix(vec3(.105,.11,.105),vec3(.16,.075,.035),smoothstep(.45,.8,fleck+.3*age)),gear);
tone*=mix(1.,recess,panel*(1.-gear));
tone*=1.-.80*max(slot,pocket)-.55*gap;
tone*=1.-.66*joint;
float foot=vBox.w*(1.-roof)*exp(-max(q.y-.05,0.)*4.2)*(.45+.55*pn(st*vec2(5.,2.)));
tone=mix(tone,vec3(.095,.090,.078),foot*.62);
// stack canyon occlusion: lower tiers deep between rows sit darker than upper exposed boxes
tone*=mix(.68,1.0,smoothstep(.4,10.5,vWPosAO.y));
// air between the eye and a far stack: paler, greyer and flatter with distance
float reachD=length(vViewPosition), airy=1.-exp(-max(reachD-30.,0.)*.0075);
tone=mix(tone,vec3(dot(tone,vec3(.3,.5,.2)))*.8+vec3(.048,.055,.064),airy*.48);
diffuseColor.rgb=tone;
pierHeight=relief+lift+.00032*(fleck+streak)-.017*dent*pierDetail;
pierRough=mix(.33+.20*wash+.2*foot+.25*roof,.80,max(rust,max(run,halo)*.7));
pierRough=mix(pierRough,.38,max(scar,gear*.5));
${PR_STACK_POST}`;
