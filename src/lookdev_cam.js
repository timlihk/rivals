// Camera maths of the look-development stages. Pure (arrays in, arrays out); the game's conventions:
// forward = (-sin yaw cos pitch, sin pitch, -cos yaw cos pitch) (src/player.js aimDir), y up, metres.

const D2R = Math.PI / 180;

export function yawPitch(pos, look) {
  const dx = look[0] - pos[0], dy = look[1] - pos[1], dz = look[2] - pos[2];
  const h = Math.hypot(dx, dz), len = Math.hypot(h, dy);
  if (!(len > 1e-9)) return { yaw: 0, pitch: 0 };
  return { yaw: Math.atan2(-dx, -dz), pitch: Math.atan2(dy, h) };
}

export function dirOf(yaw, pitch) {
  const cp = Math.cos(pitch);
  return [-Math.sin(yaw) * cp, Math.sin(pitch), -Math.cos(yaw) * cp];
}

// horizontal field of view (deg) from three's vertical one
export const hfov = (vfovDeg, aspect) => 2 * Math.atan(Math.tan((vfovDeg * D2R) / 2) * aspect) / D2R;

// Distance at which a span of `width` m (horizontal) and `height` m (vertical) fills the view, with margin k (>= 1).
export function frameDistance(width, height, vfovDeg, aspect, k = 1.15) {
  const tv = Math.tan((vfovDeg * D2R) / 2), th = tv * aspect;
  return Math.max((width * k) / 2 / th, (height * k) / 2 / tv);
}

// A camera `dist` m from `centre` along the horizontal azimuth of `dir` (towards: the camera stands opposite the
// direction and looks along it), raised to `height`; look is the centre raised by `lookY`.
export function azimuthCam(centre, dir, dist, height, lookY = 0, towards = true) {
  const h = Math.hypot(dir[0], dir[2]) || 1, ux = dir[0] / h, uz = dir[2] / h, s = towards ? -1 : 1;
  return { pos: [centre[0] + s * ux * dist, height, centre[2] + s * uz * dist], look: [centre[0], centre[1] + lookY, centre[2]] };
}

// Two cameras on the sun's azimuth: `sun` looks into the sun with the sun inside the frame (the view is pitched up
// so the sun sits `inFrame` deg under the top edge), `back` has the sun behind it and looks down the lit side.
// The pitch never exceeds maxPitchDeg, so the horizon stays in frame under a high sun (use a wide fov there).
export function sunCams(sunDir, centre, dist, eye, vfovDeg, maxPitchDeg = 20) {
  const h = Math.hypot(sunDir[0], sunDir[2]) || 1, ux = sunDir[0] / h, uz = sunDir[2] / h;
  const el = Math.atan2(sunDir[1], h) / D2R, top = vfovDeg / 2 - 6, pitch = Math.min(maxPitchDeg, Math.max(0, el - top)) * D2R;
  const into = [centre[0] - ux * dist, eye, centre[2] - uz * dist];
  const far = 30, ahead = [into[0] + ux * far, eye + Math.tan(pitch) * far, into[2] + uz * far];
  const back = [centre[0] + ux * dist, eye, centre[2] + uz * dist];
  return { sun: { pos: into, look: ahead }, back: { pos: back, look: [back[0] - ux * far, eye - far * 0.12, back[2] - uz * far] } };
}

// n cells, `cols` per row, `dx` apart along x and `dz` apart along z, centred on [ox, oz]; row 0 nearest +z.
export function gridCells(n, cols, dx, dz, ox = 0, oz = 0) {
  const rows = Math.ceil(n / Math.max(1, cols)), out = [];
  for (let i = 0; i < n; i++) {
    const r = Math.floor(i / cols), c = i % cols;
    out.push([ox + (c - (cols - 1) / 2) * dx, oz + ((rows - 1) / 2 - r) * dz]);
  }
  return out;
}

// Split indices 0..n-1 into pages of at most `per` (each page one close-up camera).
export function pages(n, per) {
  const out = [];
  for (let i = 0; i < n; i += per) out.push(Array.from({ length: Math.min(per, n - i) }, (_, k) => i + k));
  return out;
}

// Axis-aligned bounds of a set of [x, z] points (with a pad), and its centre / size.
export function spanOf(points, pad = 0) {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const [x, z] of points) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  if (!Number.isFinite(x0)) return { cx: 0, cz: 0, w: 0, d: 0 };
  return { cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, w: x1 - x0 + 2 * pad, d: z1 - z0 + 2 * pad };
}

// A camera in front (+z side) of a span, looking slightly down at it, far enough for the span to fill the view.
export function frontCam(span, vfovDeg, aspect, height, lookY, k = 1.12, tilt = 0.35) {
  const dist = frameDistance(span.w, height * 1.1, vfovDeg, aspect, k) + span.d / 2;
  return { pos: [span.cx, lookY + dist * tilt, span.cz + dist], look: [span.cx, lookY, span.cz] };
}

// Local frame turned about +y: local +z maps to (sin yaw, 0, cos yaw), local +x to (cos yaw, 0, -sin yaw).
export function toWorld(origin, yaw, p) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  return [origin[0] + p[0] * c + p[2] * s, origin[1] + p[1], origin[2] - p[0] * s + p[2] * c];
}

// The yaw of a local frame whose +z (the side the samples face) points `offsetDeg` away from the sun's azimuth, so
// the faces are lit at an angle (normal-map relief shows) and a camera on that side has the sun behind its shoulder.
export function litYaw(sunDir, offsetDeg = 35) {
  return Math.atan2(sunDir[0], sunDir[2]) + offsetDeg * D2R;
}
