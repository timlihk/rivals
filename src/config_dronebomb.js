// The spy drone's grenade. The drone carries one of the game's own frag grenades per flight and
// drops it on the frag key. The grenade itself is the frag of src/grenades.js: GRENADE in src/config.js gives its
// fuse, damage, radius, bounce and gravity; nothing here changes those. Logic: src/special_drone_bomb.js (pure),
// runtime src/dronebomb_play.js. Distances m, speeds m/s, times s.
//
// The fuse starts at the release and is the frag's full 2.3 s (no cooking). From the drone's ceiling (14 m) the
// fall takes about 1.2 s, from a usual 3-8 m 0.5-0.9 s, so the grenade always lands, bounces and lies on the
// ground for 1-1.8 s before it goes off: the people below hear the release click, see it fall and hear it land,
// and have the same second or so a thrown frag gives them to move. The pilot has to lead a moving target or
// catch people standing still: a little skill, never an unanswerable air burst.
import { DRONE } from './config_specials.js';

export const DRONE_BOMB_ID = 'dronebomb';     // the weapon id of its hits and kills (kill feed, hit checks)
export const DRONE_BOMB_TAG = 'DRONE BOMB';   // the kill feed's label (a thrown frag reads GRENADE)
export const DRONE_BOMB_KEY = 'KeyG';         // the frag key: while piloting it drops instead of throwing

export const DRONE_BOMB = {
  perFlight: 1,         // grenades a new flight brings (the drone's own, never the pilot's)
  dropDown: 0.14,       // m below the drone's centre the grenade leaves from (where it hangs, under the gun)
  push: 1.5,            // m/s extra downward speed at the release, on top of the drone's own velocity
  inherit: 1,           // share of the drone's velocity the grenade keeps (a drop in forward flight travels on)
  hullPad: 0.2,         // m each drone-hull box is grown by for the grenade: the hull is thin planes and lines a
                        // voxel (0.25 m) apart with faces pulled in half a voxel, built for the drone's 0.22 m
                        // sphere, so it falls short of a drawn surface's edge by up to about 0.2 m; grown by this
                        // the frag's 6 cm sphere cannot slip between boxes or past an edge (it rests about this
                        // much above a drawn pitched roof, which has no collision box of its own)
  // ---- what a receiver accepts (src/special_drone_bomb.js dropAccepted)
  originSlack: 3,       // m between the release point and the drone's last accepted pose (a state is up to
                        // about 0.1 s old at 11 m/s, plus dropDown and the 0.01 m wire steps)
  stateAge: 1,          // s: a drone record older than this cannot drop (the drone is not known to be out)
  pendWait: 1,          // s a drop that arrives before this receiver has the drone's record (a late joiner) waits
                        // for that record; then it is checked like any drop, or dropped when none comes
  dropGap: DRONE.recallCooldown + DRONE.deployTime, // s: the shortest time between two honest drops (recall,
                        // wait out the cooldown, launch again): a second drop sooner is refused
  fuseSlack: 0.1,       // s: the fuse on the wire must be the frag's full fuse, less at most this
  speedSlack: 1,        // m/s over the fastest honest release speed
  // ---- what the victim's owner accepts as a drone-grenade hit (src/special_drone_bomb.js bombHitOk)
  hitWindow: 2,         // s after the accepted burst a hit may arrive
  hitSlack: 1.5,        // m past the frag's radius (the victim moved between the burst and the check)
  // ---- the drop aid: a marker where the grenade would land (src/dronebomb_play.js)
  aidTime: 3,           // s of fall the prediction looks ahead (beyond: no marker)
  // ---- bots (src/dronebomb_bot.js): a bot drone may drop on a target it has seen that stands still or is
  // bunched up, when the predicted landing point is close; a coin toss per decision so it is not a sure thing
  botStill: 0.8,        // m/s: a target slower than this counts as standing still
  botBunch: 4,          // m: another enemy this close to the target makes a bunch
  botAim: 2.5,          // m: the predicted landing point must be this close to the target (horizontally)
  botMinHeight: 1.5,    // m the drone must be above the target's feet
  botChance: 0.15,      // chance per bot drone tick (15 Hz) once all of the above hold
  botLean: 4,           // m: the bot drone steers to hover over the target from this far, slowing as it nears
};
