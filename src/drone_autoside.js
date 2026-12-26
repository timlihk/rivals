// The drone is lost or has to wait: the sidearm comes up by itself, and the controller comes back when the drone
// is ready again. Before this the pilot stood holding a dead controller for eight to twelve seconds,
// and a new player who picked the drone has no other primary.
//   DRONE_AUTOSIDE       false: the old behaviour (the controller stays in the hand)
//   DRONE_AUTOSIDE_MIN   s: a wait shorter than this is not worth a weapon change
//   autoSide(st, f) -> { st, select }   pure, once a frame for the local player
//     st      'off' | 'on' (the sidearm is up because of us)
//     f       { was, phase, cooldown, canLaunch, current, pending, side, shots, busy }
//             was / phase: the drone's phase before and after this frame's step; current / pending: the weapon in
//             the hand and the one coming up; side: the sidearm's id; shots: shots fired so far this life;
//             busy: the trigger or the aim button is down
//     select  a weapon id to bring up now, or null
// The controller only comes back to a player who left the sidearm alone: once they fire it, aim it or pick
// something else, the choice is theirs again (slot 1 brings the drone back).
export const DRONE_AUTOSIDE = true;
export const DRONE_AUTOSIDE_MIN = 2;

const OFF = Object.freeze({ st: 'off', shots: 0 });

export function autoSide(st, f, on = DRONE_AUTOSIDE) {
  const cur = st && st.st === 'on' ? st : OFF;
  if (!on) return { st: OFF, select: null };
  if (cur.st === 'off') {
    const lost = f.was !== 'idle' && f.phase === 'idle' && f.current === 'drone' && !f.pending;
    if (lost && (f.cooldown > DRONE_AUTOSIDE_MIN || !f.canLaunch)) return { st: { st: 'on', shots: f.shots || 0 }, select: f.side };
    return { st: OFF, select: null };
  }
  const holding = f.pending || f.current;
  if (holding !== f.side || (f.shots || 0) !== cur.shots) return { st: OFF, select: null }; // the player took over
  if (f.cooldown <= 0 && f.canLaunch && f.phase === 'idle' && !f.busy) return { st: OFF, select: 'drone' };
  return { st: cur, select: null };
}
