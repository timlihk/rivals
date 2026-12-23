// When a Hold bot comes back. The individual team timer (TEAM.respawn, 4 s) puts a defender on the
// field again before an 8 s capture can finish, so the two teams shoot each other off the circles and
// the points never move. Deaths wait for the next wave boundary that is at least that minimum away.
// The local player keeps the individual timer (mode_hold.js). `now` and the result are match seconds.
export function holdWaveAt(now, period, minDelay, phase = 0) {
  const wait = Number.isFinite(minDelay) && minDelay > 0 ? minDelay : 0;
  const earliest = (Number.isFinite(now) ? now : 0) + wait;
  if (!(period > 0)) return earliest;
  const shift = Number.isFinite(phase) ? phase : 0;
  return Math.ceil((earliest - shift) / period - 1e-9) * period + shift;
}
