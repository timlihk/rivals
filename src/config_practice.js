// Local goals, in metres and radians. Completion is advisory only.
export const PRACTICE = Object.freeze({
  travel: 2, turn: 0.25, ads: 0.5, move: 1, aim: 2, spawn: 4, all: 7,
});

// The solo practice yard: Mode sheet -> "Practice yard". An offline, scoreless team session on the
// chosen map: targets that never shoot stand and walk in front of the player, every weapon can be tried, the drone's
// battery never runs down, and a short list of drills is kept in the career profile (no stars: practice is not a match).
export const YARD = Object.freeze({
  on: true,                    // false: no entry in the Mode sheet
  // the targets, in the player's own frame at the spawn: m ahead, m to the right, and half the length of a walk (0: stands)
  targets: Object.freeze([
    Object.freeze({ dist: 8, side: -2.5, walk: 0 }),
    Object.freeze({ dist: 14, side: 3, walk: 0 }),
    Object.freeze({ dist: 26, side: -1, walk: 0 }),
    Object.freeze({ dist: 11, side: 0, walk: 3 }),
    Object.freeze({ dist: 19, side: 1, walk: 4 }),
  ]),
  turns: Object.freeze([0, 30, -30, 60, -60, 90, -90, 135, -135, 180]), // degrees the whole yard may turn to find room
  shrink: Object.freeze([1, 0.75, 0.5]),  // a post with no room is tried closer
  minDist: 5,                  // m: never closer than this
  body: Object.freeze({ r: 0.34, h: 1.8 }), // m: a target's own size (PLAYER.radius / height, src/config.js)
  clear: 0.2,                  // m of room a post keeps around the body, so no target stands against or inside a prop
  flat: 0.12,                  // m the ground may differ under a target's feet (a kerb or a crate edge is not a post)
  walkStep: 0.4,               // m between the spots checked along a walk
  walkRise: 0.2,               // m the ground may rise or fall from one of those spots to the next
  apart: 1.5,                  // m two targets (or their walks) keep from each other
  moveStart: true,             // a start point where a drill cannot be done (no walking or no far target, or too few
                               // targets) hands the yard to the map's best start point; false: always the player's own start
  minPosts: 3,                 // targets that must find a post at every start point of every map (test/practice_yard_maps.test.mjs)
  walkSpeed: 1.5,              // m/s of a walking target
  backS: 2.5,                  // s until a target that was knocked down stands again
  ammoBelow: 0.34,             // the reserve is filled up when it falls under this share of a full one
  drill: Object.freeze({ downs: 3, heads: 1, movers: 1, fars: 1, far: 18, guns: 3, droneS: 5 }),
  doneS: 3,                    // s a finished drill stays on the bar before the next one shows
});
