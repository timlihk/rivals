// Fixed match-FOV sightlines with the live duel rig and actual map, post and weather.
import { enemySightlines, namwaiSightlines, schoolSightlines, pierShadeLines, townSightlines } from './lookdev_enemy_views.js';

// Central: 10, 30 and 60 m along the sunlit square, along the shaded half of the tram road, and across the
// square towards the low sun ('glare': x 14-24 runs between the tents, whose canopies no sight test sees).
const TENTS=[[4,7.7,2.2,14.8],[25.3,29.5,-23.2,-12.6],[25.7,30,-39.2,-29.6],[40,54.6,-34.8,-29.7],[48.6,53.9,-6.6,14.5],[2.6,12.8,-47.5,-34.9]]; // canopies: x0, x1, z0, z1
const GZ=Array.from({length:22},(_,i)=>19-i*2), GX=Array.from({length:40},(_,i)=>20+(i&1?-1:1)*Math.ceil(i/2)*1.5);
function centralLines(g) {
  const ph=g.physics, out=[];
  for (const [end,zs,xs,dx,dz] of [['sun',[-14,-12,-16,-10,-18],[14,18,22,10,26],1,0],['shade',[31,30,32,29,33],[-66,-62,-58,-54],1,0],['glare',GZ,GX,0,-1]]) for (const distance of [10,30,60]) {
    let line;
    for (const z of zs) for (const x of xs) {
      const ex=x+dx*distance, ez=z+dz*distance, y=ph.groundY(x,1,z), ey=ph.groundY(ex,1,ez);
      if (dz && TENTS.some(t=>x>t[0]-1.5 && x<t[1]+1.5 && ez<t[3] && z>t[2])) continue;
      if (line || !ph.boxFree(x,y+.012,z,.32,1.8) || !ph.boxFree(ex,ey+.012,ez,.32,1.8)) continue;
      if ([.25,.9,1.65].every(h=>ph.los(x,y+1.58,z,ex,ey+h,ez))) line={end,distance,x,y,z,ex,ey,ez};
    }
    if (line) out.push(line);
  }
  return out;
}

export const stage = {
  name: 'enemies',
  world: null,
  setup(ctx) {
    const g=ctx.game;
    if (['pier','town'].includes(ctx.mapKey)) ctx.lines=enemySightlines(ctx.mapKey,g).concat(ctx.mapKey==='pier'?pierShadeLines(g):townSightlines(g));
    else if (ctx.mapKey==='hkcentral') ctx.lines=centralLines(g);
    else if (ctx.mapKey==='namwai') ctx.lines=namwaiSightlines(g);
    else if (ctx.mapKey==='school') ctx.lines=schoolSightlines(g);
    else {
      const [x,y,z]=g.map.spawnsA[0], [ex,ey,ez]=g.map.spawnsB[0];
      ctx.lines=[{end:'spawn',distance:Math.round(Math.hypot(ex-x,ez-z)),x,y,z,ex,ey,ez}];
    }
    ctx.gaitTime=0;
  },
  ready: ctx=>ctx.game.bot.model.state.ready,
  cams(ctx) {
    return ctx.lines.map(line=>({
      id:line.end+'-'+line.distance, pos:[line.x,line.y+1.58,line.z],
      look:[line.ex,line.ey+(line.distance===2?1.05:.94),line.ez], fov:ctx.game.settings.fov, line,
    }));
  },
  update(ctx,dt) {
    const m=ctx.game.bot.model, view=ctx.view.current(), l=view.line || ctx.lines[0];
    if(!m.state.ready) return;
    const shot=ctx.P.shot, yaw=Math.atan2(l.ex-l.x,l.ez-l.z);
    if (shot!==ctx.lastShot || l!==ctx.lastLine) {
      ctx.gaitTime=0;ctx.lastLine=l;ctx.lastShot=shot;
      m.setTeam(shot==='blue'?0:shot==='red'?1:-1);
    }
    m.root.visible=shot!=='empty';
    ctx.gaitTime+=dt;
    // Cross both sides of the camera ray, continuously, at up to 3.4 m/s.
    const phase=ctx.gaitTime*2.8, run=shot==='run', offset=run?1.2*Math.sin(phase):0;
    const speed=run?3.36*Math.cos(phase):0;
    m.root.position.set(l.ex+offset*Math.cos(yaw),l.ey,l.ez-offset*Math.sin(yaw));
    m.update(dt,speed*Math.cos(yaw),-speed*Math.sin(yaw),yaw,0,true,shot==='crouch'?1:0);
  },
};
