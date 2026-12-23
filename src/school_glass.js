// What Hillside School changes in Central's cladding program (src/hk_cladding.js), as text patches: its own
// wall finish, and behind the glass its own rooms in place of Central's offices: classrooms seven metres deep
// with a suspended ceiling and strip lights, desks in rows with the chairs turned up on them for the summer,
// a board and pinned work on the back wall, displays along the side walls, and roller blinds left at
// different heights. The built page ships Central's shader with the spaces round its punctuation removed,
// so every anchor is matched with optional spaces (rx); test/school_glass.test.mjs checks both forms.

// Regular expression for a piece of shader text written without spaces round ; , { } ( ) = *.
export const rx = (s) => new RegExp(s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\\?[;,{}()=*]/g, (m) => ' *' + m + ' *').replace(/\n/g, '\\s*'));

// The school's wall finish in place of Central's stone panels: painted render with trowel mottling, a band of
// small mosaic tile under each window row, a movement joint at every floor, damp and algae rising from the foot.
const FINISH = `{
float near=1.-hkFar,tw=.048;
vec2 tc=vec2(u,y)/tw; float grout=max(line(fract(tc.x)-.5,.42,aa/tw),line(fract(tc.y)-.5,.42,aa/tw))*(1.-smoothstep(.006,.03,aa));
float band=step(cy,sill-.06)*step(.12,cy)*step(style,1.5)*step(.3,b3);
vec3 tileC=mix(vec3(.36,.50,.55),vec3(.52,.57,.50),b1)*(.82+.36*noiseCell(floor(tc)+seed))*(1.-.4*grout);
wall*=.86+.22*vnoise(vec2(u,y)*.9+seed)+.10*near*(vnoise(vec2(u,y)*23.)-.5);
wall=mix(wall,tileC*(1.-.3*smoothstep(.45,.85,vnoise(vec2(us*2.2,y*.11)+seed))),band);
wall*=1.-.45*line(cy,.014,aa)*near;
if(style<1.5){float ogl=onGlass,opened=step(.78,noiseCell(vec2(bay*1.7,fl+seed*3.)));
float bars=max(line(hit.y-(head-.56),.022,aa),max(line(hit.y-sill-.03,.032,aa),line(hit.y-head+.03,.032,aa)))*near;
onGlass*=1.-bars; wall=mix(wall,vec3(.36,.38,.39),bars*ogl);
onGlass*=1.-.45*opened*step(head-.56,hit.y);
float ab=box(cu,W*.5-.17,W*.5+.17,aa)*box(cy,.22,.37,aa)*step(.7,noiseCell(vec2(bay*.37,fl+seed)))*near;
wall*=1.-ab*(.35+.5*step(.5,fract(cy*36.)));}
wall=mix(wall,vec3(.09,.11,.06)*(.7+.6*vnoise(vec2(u,y)*5.)),smoothstep(1.5,0.,y+vnoise(vec2(u*1.1,seed))*1.6-.4)*.6*step(y,3.));
}`;

// Walls of a classroom. p: metres along the wall and up it; id: the room.
const WALLS = `
vec3 scSheet(vec2 p,float id){
  vec2 g=p/vec2(.46,.58),c=floor(g),f=fract(g)-.5; float h=noiseCell(c+id),h2=noiseCell(c*1.7+id+3.);
  if(h<.26||abs(f.x)>.39||abs(f.y)>.42) return vec3(.48,.40,.29)*(.92+.16*h2);
  vec3 paper=mix(vec3(.84,.83,.78),vec3(.77,.80,.75),step(.68,h2));
  float head=step(f.y,.31)*step(.24,f.y)*step(abs(f.x),.28);
  float lines=step(abs(f.x),.29)*step(.45,fract(f.y*11.))*step(f.y,.19)*step(-.30,f.y);
  float blk=step(.62,h2)*step(abs(f.x),.24)*step(abs(f.y+.04),.11);
  vec3 bcol=h>.65?vec3(.24,.34,.44):h>.42?vec3(.48,.30,.24):vec3(.28,.38,.28);
  vec3 res=mix(paper,vec3(.24,.26,.30),max(head*.75,lines*(1.-blk)*.32));
  res=mix(res,bcol,blk*.55);
  return res*(.92+.08*h)*(1.-.08*smoothstep(.25,.40,abs(f.x)));
}
vec3 scBack(vec2 p,float RW,float id){
  vec3 w=mix(vec3(.80,.79,.73),vec3(.70,.77,.78),step(.5,fract(id*.37)));
  if(p.y<1.02) w*=p.y<.1?vec3(.35):vec3(.62,.74,.74);
  vec2 b=abs(p-vec2(RW*.5,1.55))-vec2(1.75,.6);
  if(max(b.x,b.y)<.0) return max(b.x,b.y)>-.04?vec3(.55,.56,.57):p.y<1.0?vec3(.4):mix(vec3(.05,.13,.10),vec3(.86,.87,.85),step(.5,fract(id*.71)))*(.9+.1*noiseCell(floor(p*vec2(3.,9.))+id));
  if(abs(p.y-1.62)<.62&&b.x>.25&&b.x<RW*.5-2.2) return scSheet(p,id);
  if(length(p-vec2(RW*.5,2.55))<.17) return length(p-vec2(RW*.5,2.55))<.14?vec3(.88):vec3(.1);
  return w;
}
vec3 scSide(vec2 p,float id){
  vec3 w=vec3(.76,.76,.71);
  if(p.y<1.02) return p.x>4.6&&p.y<.92?vec3(.36,.47,.55)*(.8+.2*step(.04,fract(p.x/.5))):w*(p.y<.1?vec3(.35):vec3(.62,.74,.74));
  return abs(p.y-1.72)<.56&&p.x>.6&&p.x<6.4?scSheet(p+7.,id+5.):w;
}`;

// The room itself, in the office branch of the room code: suspended ceiling with strip lights, vinyl floor,
// the walls above, three rows of desks (a top, legs, the chair turned up on it) as planes across the room.
const ROOM = `if(o.y>=CH){c=vec3(.05);q.z=D;}
else if(t==ty){
if(rd.y>0.){vec2 lf=abs(fract(vec2(q.x/2.33+.5,q.z/1.75))-.5),ct=abs(fract(q.xz/.6)-.5);em=step(lf.x,.27)*step(lf.y,.06);c=vec3(.74,.74,.71)*(1.-.22*step(.485,max(ct.x,ct.y)));}
else c=mix(vec3(.33,.39,.39),vec3(.43,.36,.28),step(.5,noiseCell(vec2(rid,seed+fl))))*(.86+.14*step(.5,fract(q.x/.6+.5*floor(q.z/.6))));
}else if(t==tx)c=scSide(vec2(q.z,q.y),rid+fl*3.);
else c=scBack(q.xy,RW,rid*5.+fl);
for(int k=0;k<3;k++){float tz=(1.5+1.7*float(k))/rd.z;if(tz>=t)break;
vec3 dq=o+rd*tz;float fx=fract(dq.x/1.45+.2)-.5,ax=abs(fx)*1.45,dk=noiseCell(vec2(floor(dq.x/1.45+.2)+rid*3.,float(k)+fl));
if(ax>.6||dq.y>1.24)continue;
vec3 ch=mix(vec3(.72,.34,.13),vec3(.15,.33,.50),step(.5,dk));float hitd=0.;
if(dq.y>.70&&dq.y<.74){c=vec3(.50,.38,.24);hitd=1.;}
else if(dq.y<.70&&ax>.53){c=vec3(.09,.09,.10);hitd=1.;}
else if(dq.y>.74&&dq.y<.79&&ax<.22){c=ch;hitd=1.;}
else if(dq.y>.42&&dq.y<.74&&ax<.2&&ax>.02){c=ch*.7;hitd=1.;}
else if(dq.y>.79&&abs(ax-.18)<.014){c=vec3(.5,.51,.52);hitd=1.;}
if(hitd>.5){em=0.;q.z=dq.z;break;}}
`;

// [anchor (written tight), replacement]. A function replacement gets the match.
export const SC_GLASS_PATCHES = [
  ['if(vPoint.y<32. && !glassy){[^}]*}', FINISH],
  ['float RW=shop ? W : W*(2.+floor(noiseCell(vec2(fl,seed+3.1))*3.));', 'float RW=W*6.;'],
  ['float D=shop ? 4.2+1.6*trade : 4.+3.*office,', 'float D=7.,'],
  ['if(o.y>=CH){c=vec3(.05);q.z=D;}[^]*?float L=lit*', ROOM + 'float L=lit*'],
  // daylight falls off from the glass, the back of the room and its ceiling stay dim: a volume, not a card
  ['+.2*exp(-q.z*.55)*dayIn;', '+(.05+.62*exp(-q.z*.6))*dayIn;L*=(.40+.60*exp(-q.z*.3))*(1.-.35*smoothstep(1.6,3.,q.y));'],
  ['float drop=step(.4,office)*pane2*.75;', 'float drop=clamp(noiseCell(vec2(rid,fl+seed*5.))*1.1-.25+(pane2-.5)*.5,0.,.92)*step(.3,pane);'],
  ['vec3 slat=vec3(.60,.58,.53)*', 'vec3 slat=vec3(.66,.64,.58)*(1.-.5*step((hit.y-sill)/(head-sill),1.-drop+.03))*'],
];
// The wall-finish anchor carries a character class, so it is assembled by hand; the others go through rx.
const anchor = (a, i) => (i === 0 || i === 3 ? new RegExp(a.split(/(\[\^[^\]]*\]\*\??)/).map((s, k) => (k % 2 ? s : rx(s).source)).join('')) : rx(a));

// Applies every patch to Central's fragment shader; returns the text and the anchors that did not match.
export function patchCladding(fs) {
  const missed = [];
  let out = fs.replace('void main() {', WALLS + '\nvoid main() {');
  SC_GLASS_PATCHES.forEach(([a, to], i) => {
    const re = anchor(a, i);
    if (!re.test(out)) missed.push(a); else out = out.replace(re, () => to);
  });
  return { fs: out, missed };
}
