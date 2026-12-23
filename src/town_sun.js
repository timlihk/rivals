// Old Town's sun, in one place: the sky plate, the light, the glass reflections, the limewash relief, the
// groves' baked tint and the baked ground fields all read it. A low evening sun (17.8 degrees) about 20
// degrees south of the main street's axis: looking west down the street the sun stands over its far end,
// the carriageway and the north fronts are lit at a rake, the south pavement and both lanes lie in shade.
const elevation = 0.31, azimuth = -2.79;
export const TOWN_SUN = Object.freeze({
  elevation, azimuth,
  dir: Object.freeze([Math.cos(azimuth) * Math.cos(elevation), Math.sin(elevation), Math.sin(azimuth) * Math.cos(elevation)]),
});
export const TOWN_SUN_GLSL = `vec3(${TOWN_SUN.dir.map((v) => v.toFixed(3)).join(',')})`;
