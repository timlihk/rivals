// Refract the existing display sample above a hot first-person barrel. The
// footprint is defined in screen pixels and rides the current muzzle pose.
import { Vector3 } from 'three';
const muzzle=new Vector3();

export function barrelHeatUniform(g,out) {
  out.z=0;
  const shots=g.fx.shots, a=g.arsenal;
  if ((g.qualityLevel!=='high' && g.qualityLevel!=='ultra') || !a.root.visible ||
      !g.player.alive || !g.vmScene.visible || a.scopeOn || !g._inMatch()) return;
  const h=shots.localHeat;
  if (!h || h.heat<=.46 || h.weapon!==a.current) return;
  a.muzzleWorld(muzzle).project(g.camera);
  out.set(.5+.5*muzzle.x,.5+.5*muzzle.y,Math.min(1,(h.heat-.46)*2));
}

export const HEAT_UV = `
uniform vec3 barrelHeat;
vec2 heatUV(vec2 uv, vec2 texel, float clock) {
  if (barrelHeat.z <= 0.0) return uv;
  vec2 p = (uv-barrelHeat.xy)*vec2(texel.y/texel.x,1.0);
  if (p.y<=0.003 || p.y>=0.16 || abs(p.x)>.05) return uv;
  float rise=p.y/.16, curl=sin(p.y*78.-clock*5.6);
  float w=(p.x-.009*curl)/(.008+.022*rise);
  float strength=exp(-w*w)*sin(3.14159*rise)*barrelHeat.z;
  return uv+texel*vec2(curl*1.45,sin(w*3.+clock*4.)*.45)*strength;
}`;
