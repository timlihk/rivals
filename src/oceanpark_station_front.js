// The cable-car station's west front, the face seen from the plaza (desktop tiers only,
// src/oceanpark_detail.js): a stone plinth at the foot, a string course at door-head height, control joints
// between the pilasters, a bulkhead lamp on each pilaster, an area map and a timetable board either side of the
// entrance, precast panel joints and a louvred vent in the bays, and under the portico a soffit light strip and
// two CCTV domes.
// The wall's outer face is x = H.x0 and faces -x. Decoration only: everything stays within 0.4 m of the wall
// or under the portico canopy, above head height.
import { FACE } from './oceanpark_detail.js';
import { OP_STATION_FRONT as K } from './oceanpark_geo_config.js';

// Runs [z0, z1] of the front wall that the entrance does not cut.
const runs = (H, door) => [[H.z0, door[0]], [door[1], H.z1]].filter(([a, b]) => b - a > 0.3);

// A strip along the wall face from z0 to z1 at height y (h tall, standing out `out`), its top, front and
// underside drawn.
function band(D, mat, x0, z0, z1, y, h, out, faces) {
  D.box(mat, x0 - out / 2, y, (z0 + z1) / 2, out, h, z1 - z0, 0, faces);
}

function boards(D, P, x0, y, door) {
  for (const [z, w] of [[door[0] - K.boardGap - K.board[0] / 2, K.board[0]], [door[1] + K.boardGap + K.board[1] / 2, K.board[1]]]) {
    const h = K.boardH;
    D.box(P.galv, x0 - 0.04, y + K.boardY, z, 0.06, h + 0.1, w + 0.1, 0, FACE.all & ~FACE.px);
    D.box(P.dark, x0 - 0.075, y + K.boardY, z, 0.01, h, w, 0, FACE.nx);
  }
}

function portico(D, P, x0, y, door) {
  const mid = (door[0] + door[1]) / 2, w = door[1] - door[0], soffit = y + door[2] + 0.06;
  D.box(P.lamp, x0 - 1.4, soffit, mid, 0.18, 0.04, w + 1.6, 0, FACE.ny);
  for (const s of [-1, 1]) {
    const z = mid + s * (w / 2 + 0.6);
    D.box(P.dark, x0 - 2.5, soffit - 0.07, z, 0.16, 0.14, 0.16, 0, FACE.all & ~FACE.py);
  }
}

// Horizontal precast panel joints across each run, and a louvred vent high in every third bay.
function panelJoints(D, P, x0, y0, y1, H, door) {
  for (const [z0, z1] of runs(H, door)) {
    for (let y = y0 + K.panelH; y < y1 - 0.3; y += K.panelH) {
      if (Math.abs(y - (H.y + door[2] + 0.1)) < 0.4) continue; // the string course runs there
      D.box(P.dark, x0 - 0.004, y, (z0 + z1) / 2, 0.008, K.joint, z1 - z0, 0, FACE.nx);
    }
  }
  for (let z = H.z0 + 4 + K.pilasterStep / 2, k = 0; z < H.z1 - 2; z += K.pilasterStep, k++) {
    if (k % 3 || (z > door[0] - 2 && z < door[1] + 2)) continue;
    const vy = H.y + K.ventY, [w, h] = K.vent;
    D.box(P.dark, x0 - 0.01, vy, z, 0.02, h, w, 0, FACE.nx);
    for (let j = 0; j < K.ventSlats; j++) {
      D.box(P.galv, x0 - 0.05, vy - h / 2 + (j + 0.5) * h / K.ventSlats, z, 0.07, 0.03, w, 0, FACE.py | FACE.nx);
    }
  }
}

export function stationFront(D, P, H, S) {
  const x0 = H.x0, y = H.y, door = S.westDoor, wallTop = y + S.glassY0 - 0.4;
  for (const [z0, z1] of runs(H, door)) {
    band(D, P.kerb, x0, z0, z1, y + K.plinth[0] / 2, K.plinth[0], K.plinth[1], FACE.py | FACE.nx);
    band(D, P.kerb, x0, z0, z1, y + door[2] + 0.1, K.course[0], K.course[1], FACE.py | FACE.ny | FACE.nx);
  }
  panelJoints(D, P, x0, y + K.plinth[0], wallTop, H, door);
  for (let z = H.z0 + 4; z < H.z1 - 2; z += K.pilasterStep) {
    const inDoor = z > door[0] - 0.8 && z < door[1] + 0.8;
    const jz = z + K.pilasterStep / 2;
    if (jz < H.z1 - 1 && !(jz > door[0] - 0.5 && jz < door[1] + 0.5)) {
      D.box(P.dark, x0 - 0.004, (y + K.plinth[0] + wallTop) / 2, jz, 0.008, wallTop - y - K.plinth[0], K.joint, 0, FACE.nx);
    }
    if (inDoor) continue;
    D.box(P.dark, x0 - 0.42, y + K.lampY, z, 0.14, 0.3, 0.22, 0, FACE.all & ~FACE.px);
    D.box(P.lamp, x0 - 0.495, y + K.lampY, z, 0.01, 0.2, 0.14, 0, FACE.nx);
  }
  boards(D, P, x0, y, door);
  portico(D, P, x0, y, door);
}
