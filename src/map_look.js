// The active map's look table, whichever way the sky set it up: Pier's daylight preset (lighting.daylight),
// or the generated-sky table of Central or Nam Wai (lighting.lookCfg). The post chain, the exposure meter and
// the lens glare read their per-map settings (meter, glare, curve, toe, grain, ca, aoAmbient) from it.
export const mapLook = (lighting) => lighting.daylight || lighting.lookCfg || null;
// Lens-glare level for a map look without its own per-tier post budget (Nam Wai): 2 = glare and ghosts, 1 = glare only.
export const lensTier = (tier) => (tier === 'high' || tier === 'ultra' ? 2 : tier === 'tablet' || tier === 'medium' ? 1 : 0);
