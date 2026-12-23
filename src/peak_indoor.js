// Lamp light inside the West Lookout and the East Tram Terminus. The baked light volume only carries sun and
// sky, so rooms under two storeys of slab go near black. Here every finish used indoors gets the light of the
// ceiling fittings that are drawn (one list, PEAK_ROOMS, feeds both the fittings in src/peak_buildings.js and
// the shader): each fitting is a downward source whose light falls off with distance and angle, plus a small
// bounce fill, applied only inside the room boxes so nothing leaks onto the facades or the plaza.
import { PEAK_LEVELS as L, PEAK_ZONES as Z } from './peak_config.js';
import { LAMP_DARK } from './config_lighting.js';

// Stairwells in the ceiling above each room ([x0, x1, z0, z1], src/peak_buildings.js): no fitting hangs in one.
const WELLS = {
  west1: [[-48.0, -44.0, -2.2, 5.2]], west2: [[-52.3, -48.7, -12.4, -4.8], [-32.3, -28.7, -5.2, 2.4]],
  east1: [[33.1, 36.9, 0.3, 7.7]], east2: [[29.2, 32.8, -20.8, -13.3], [39.2, 42.8, 0.5, 8.7]],
};
const clear = (x, z, wells) => wells.every(([x0, x1, z0, z1]) => x < x0 - 1.6 || x > x1 + 1.6 || z < z0 - 0.6 || z > z1 + 0.6);
const grid = (xs, zs, y, s, wells = []) => xs.flatMap((x) => zs.map((z) => [x, y, z, s])).filter(([x, , z]) => clear(x, z, wells));
// [x0, x1, y0, y1, z0, z1] of the room air, the fittings in it ([x, y, z, strength]) and the bounce fill.
export const PEAK_ROOMS = [
  { box: [-56, -26, L.plazaY, L.upperY, -22, 10], fill: 0.15, lamps: grid([-51, -40, -32], [-17, -9, -1, 7], L.upperY - 0.36, 4.8, WELLS.west1) },
  { box: [-56, -26, L.upperY, L.roofY, -22, 10], fill: 0.15, lamps: grid([-51, -40, -32], [-17, -9, -1, 7], L.roofY - 0.36, 4.8, WELLS.west2) },
  { box: [26, 46, L.plazaY, L.upperY, -26, 12], fill: 0.15, lamps: grid([31, 41], [-21, -12, -3, 6], L.upperY - 0.36, 4.8, WELLS.east1) },
  { box: [26, 46, L.upperY, L.roofY, -26, 12], fill: 0.15, lamps: grid([31, 41], [-21, -12, -3, 6], L.roofY - 0.36, 4.8, WELLS.east2) },
  { box: [46, 64, L.plazaY, L.roofY + 0.1, -26, 12], fill: 0.24, lamps: grid([50.5, 59.5], [-22, -13, -4, 5], L.roofY - 0.45, 9) },
];

// Flat list of every Peak ceiling fitting plus the two tram saloon strips, with per-lamp gain uniforms.
export const PEAK_LAMP_SLOTS = [];
const ROOM_BASES = [];
for (let r = 0; r < PEAK_ROOMS.length; r++) {
  ROOM_BASES.push(PEAK_LAMP_SLOTS.length);
  for (const [x, y, z] of PEAK_ROOMS[r].lamps) PEAK_LAMP_SLOTS.push({ room: r, x, y, z });
}
const TRAM_BASE = PEAK_LAMP_SLOTS.length;
const TRAM_Y = L.plazaY + 0.25 + 2.70;
const TRAM_CARS = [
  { cx: Z.tram.cx, cz: Z.tram.car1Z, hw: Z.tram.w / 2, hl: Z.tram.carLen / 2, y0: L.plazaY + 0.2, y1: L.plazaY + Z.tram.h },
  { cx: Z.tram.cx, cz: Z.tram.car2Z, hw: Z.tram.w / 2, hl: Z.tram.carLen / 2, y0: L.plazaY + 0.2, y1: L.plazaY + Z.tram.h },
];
for (let c = 0; c < TRAM_CARS.length; c++) PEAK_LAMP_SLOTS.push({ room: -1, tram: c, x: TRAM_CARS[c].cx, y: TRAM_Y, z: TRAM_CARS[c].cz });

export const PEAK_LAMP_MAX = Math.max(48, PEAK_LAMP_SLOTS.length);
export const PEAK_LAMP_U = {
  pkLampOn: { value: new Float32Array(PEAK_LAMP_MAX).fill(1) },
  pkRoomFill: { value: new Float32Array(PEAK_ROOMS.length).fill(1) },
};
function syncRoomFill(r) {
  if (r < 0 || r >= PEAK_ROOMS.length) return;
  const base = ROOM_BASES[r], n = PEAK_ROOMS[r].lamps.length;
  let sum = 0;
  for (let i = 0; i < n; i++) sum += PEAK_LAMP_U.pkLampOn.value[base + i];
  const share = n > 0 ? sum / n : 1;
  const floor = LAMP_DARK.minRoomFillShare;
  PEAK_LAMP_U.pkRoomFill.value[r] = floor + (1 - floor) * share;
}
export function setPeakLamp(i, gain) {
  if (i < 0 || i >= PEAK_LAMP_SLOTS.length) return;
  PEAK_LAMP_U.pkLampOn.value[i] = Math.max(0, Math.min(1, gain));
  syncRoomFill(PEAK_LAMP_SLOTS[i].room);
}
export function resetPeakLamps() {
  PEAK_LAMP_U.pkLampOn.value.fill(1);
  PEAK_LAMP_U.pkRoomFill.value.fill(1);
}

const f = (v) => v.toFixed(2);
const roomGlsl = ({ box: [x0, x1, y0, y1, z0, z1], fill, lamps }, r) => `
if(p.x>${f(x0 + 0.12)}&&p.x<${f(x1 - 0.12)}&&p.z>${f(z0 + 0.12)}&&p.z<${f(z1 - 0.12)}&&p.y>${f(y0 - 0.05)}&&p.y<${f(y1 - 0.05)}){
  const vec4 LP[${lamps.length}]=vec4[${lamps.length}](${lamps.map((l) => 'vec4(' + l.map(f).join(',') + ')').join(',')});
  e=${f(fill)}*pkRoomFill[${r}];
  for(int i=0;i<${lamps.length};i++){float on=pkLampOn[${ROOM_BASES[r]}+i];if(on<=.001)continue;vec3 d=LP[i].xyz-p;float d2=dot(d,d)+.35,id=inversesqrt(d2);
    e+=on*LP[i].w*(.15+.85*max(d.y*id,0.))*max(dot(n,d)*id,0.)/d2;}
}`;
const tramGlsl = TRAM_CARS.map((c, idx) => `
if(abs(p.x-(${f(c.cx)}))<${f(c.hw)}&&abs(p.z-(${f(c.cz)}))<${f(c.hl)}&&p.y>${f(c.y0)}&&p.y<${f(c.y1)}){
  float ton=pkLampOn[${TRAM_BASE + idx}];
  float td=abs(p.z-(${f(c.cz)}))/${f(c.hl)};
  e*=mix(.22,1.,ton);
  e+=ton*(1.-.45*td*td)*.55*max(.35+.65*n.y,0.);
}`).join('\n');

// GLSL: float pkLampIn(vec3 worldPos, vec3 worldNormal), the lamp irradiance (0 outside the rooms).
export const PEAK_INDOOR_GLSL = `
uniform float pkLampOn[${PEAK_LAMP_MAX}]; uniform float pkRoomFill[${PEAK_ROOMS.length}];
float pkLampIn(vec3 p,vec3 n){float e=0.;${PEAK_ROOMS.map(roomGlsl).join('\n')}
${tramGlsl}
return e;}`;

// Strength of the lamp light against the material's own colour.
export const PEAK_LAMP_GAIN = 0.55;

// Adds the lamp light to the given withAO materials (each gets its own program key).
export function addIndoorLamps(mats, withAO) {
  const hook = (s) => {
    Object.assign(s.uniforms, PEAK_LAMP_U);
    s.fragmentShader = s.fragmentShader
      .replace('#include <clipping_planes_pars_fragment>', '#include <clipping_planes_pars_fragment>\n' + PEAK_INDOOR_GLSL)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
{ vec3 pkWN=normalize((vec4(normal,0.)*viewMatrix).xyz);
  totalEmissiveRadiance+=diffuseColor.rgb*${f(PEAK_LAMP_GAIN)}*pkLampIn(vWPosAO,pkWN)*vec3(1.,.95,.86); }`);
  };
  for (const m of mats) {
    if (!m || !m.userData.aoHooked || m.userData.pkIndoor) continue;
    m.userData.pkIndoor = true;
    withAO(m, m.userData.aoKey + '|pk-in', hook);
  }
}
