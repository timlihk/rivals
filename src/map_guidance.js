// Static, public orientation cues only. Coordinates are X/Z in map metres.
// Exit arrows also carry a sign for the direction away from their spawn.
export const GUIDES = {
  pier: { kind:'exit', pins:[[-21,-11,1],[-20,11,1],[21,11,-1],[20,-11,-1]],
    tip:'Gold arrows mark two ways past the spawn barriers. Take the outer deck or cut back towards the gantry.' },
  bridge: { kind:'exit', pins:[[-21,-8,1],[-19,7,1],[21,8,-1],[19,-7,-1]],
    tip:'Gold arrows mark paths around the trucks. Both sidewalks lead to the overpass stairs.' },
  port: { kind:'meet', pins:[[0,0]],
    tip:'Meet at the gold flag inside the central cargo shed, between the two mezzanines.' },
  town: { kind:'meet', pins:[[0,3.6]],
    tip:'Meet at the gold flag on the south side of the fountain in the town square.' },
  hkcentral: { kind:'stairs', pins:[[-58,18.8],[-7.9,-48.5],[-22.4,43.9]],
    tip:'Gold steps lead up to the gallery. The south stairs cross Des Voeux Road Central by footbridge.' },
  namwai: { kind:'stairs', pins:[[-62.3,22.3],[4.6,14.1],[27.5,26.5],[-28.4,54.8]],
    tip:'Gold steps mark the outside stairs to three rooftops and the rise by the stream.' },
  oceanpark: { kind:'stairs', pins:[[-79.6,3.6],[-29,7.3],[34.2,7.3],[47.5,-20]],
    tip:'Gold steps connect the terraces. Climb from the east bank to cross the lagoon bridge.' },
  school: { kind:'stairs', pins:[[-54.5,23.4],[54.5,23.4],[-49.6,3.4],[49.6,3.4],[-54.5,-20.6],[54.5,-20.6],[0,23.4],[0,3.4],[-16,3.4],[16,3.4],[-10.9,-14.2],[10.9,-14.2]],
    tip:'Gold steps connect the lower court to the upper campus. Follow the stairs north to climb.' },
  peak: { kind:'stairs', pins:[[-13.6,-64],[13.6,-64],[-22,29.2],[22,29.2],[-22,19.2],[22,19.2],[-82,15.2],[80,19.2],[-50,60],[78,54],[-88,36],[-46,5],[35,7.5]],
    tip:'Gold steps mark routes up the hillside. Take the twin flights at the north end of the plaza to the lookout.' },
};

const PAD = 10, GOLD = '#ffdb83', INK = '#111922';

export function drawRoutes(ctx, guide, state, centre, scale) {
  if (!guide) return;
  const c = Math.cos(state.yaw), s = Math.sin(state.yaw);
  for (const pin of guide.pins) {
    const dx = (pin[0] - state.px) * scale, dz = (pin[1] - state.pz) * scale;
    const d = Math.hypot(dx,dz);
    if (d < PAD || d > centre - PAD) continue;
    ctx.save();
    ctx.translate(centre + c*dx - s*dz, centre + s*dx + c*dz);
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.beginPath();
    if (guide.kind === 'exit') {
      ctx.rotate(state.yaw + (pin[2] < 0 ? Math.PI : 0));
      ctx.moveTo(-4,0); ctx.lineTo(4,0); ctx.moveTo(1,-3); ctx.lineTo(4,0); ctx.lineTo(1,3);
    } else if (guide.kind === 'meet') {
      ctx.moveTo(-3,5); ctx.lineTo(-3,-5); ctx.lineTo(5,-3); ctx.lineTo(-3,0);
    } else {
      ctx.moveTo(-4,3); ctx.lineTo(-1,3); ctx.lineTo(-1,0); ctx.lineTo(2,0); ctx.lineTo(2,-3); ctx.lineTo(4,-3);
    }
    ctx.strokeStyle = INK; ctx.lineWidth = 3.5; ctx.stroke();
    ctx.strokeStyle = GOLD; ctx.lineWidth = 1.7; ctx.stroke();
    ctx.restore();
  }
}
