// Tuning of the death explanation (src/death_report.js, src/hud_death.js): how the direction of the fatal
// shot is put into words, how far a named street may be from the shooter, and which weapons are blasts.
// The words themselves are in src/menu_text.js (keys death*).

export const DEATH = {
  // Eight sectors of 45 degrees around the victim's facing at death, clockwise from straight ahead.
  // The angle is measured from the facing, positive to the right; |angle| <= sectorHalf is 'front'.
  sectorHalf: 22.5,
  sectors: ['front', 'frontRight', 'right', 'behindRight', 'behind', 'behindLeft', 'left', 'frontLeft'],
  minDistM: 1,            // a distance under this reads as this many metres (never "0 m")
  areaMaxM: 12,           // m: a named street or path farther than this from the shooter is not named
  // weapons whose damage comes from an explosion centre: the direction and distance are to the burst
  blastIds: ['grenade', 'gl', 'bazooka', 'sticky', 'homing', 'dronebomb'],
  meleeIds: ['knife'],
};
