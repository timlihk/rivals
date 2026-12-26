// Limits and verdict of the muzzle-flash check, kept apart from the browser so they can be unit-tested.
// rise: luminance gain (of 255) that makes a pixel count as bright; hot: luminance from which a bright pixel is
// the flash itself and not lit smoke; bright: most bright pixels as a share of the
// soldier's own screen area; cover: most of the soldier's own pixels that may turn bright; frames: most drawn
// frames a flash may last; floorPx: bright pixels always allowed (a flicker has to be a few pixels to be seen at
// all, and at 80 m the whole man is 15 to 45; half of it for cover); minPx: least bright pixels for a flash to count as seen at seeDists.
export const FLASH_CHECK = Object.freeze({ rise: 48, hot: 215, bright: 0.25, cover: 0.15, frames: 3, floorPx: 16, minPx: 2, seeDists: [10, 30] });

const max = (rows, k) => rows.reduce((m, r) => Math.max(m, r[k]), 0);

// rows: results of MEASURE with { light, d, view, weapon, area, rows: [{ bright, cover, frames }] }
export function flashVerdict(results, dists, L = FLASH_CHECK) {
  const lines = [], fails = [];
  for (const r of results) {
    const area = Math.max(1, r.area), bright = max(r.rows, 'bright'), cover = max(r.rows, 'cover'), frames = max(r.rows, 'frames');
    const least = r.rows.reduce((m, x) => Math.min(m, x.bright), Infinity);
    // a tier with temporal effects differs between two still frames on its own: that much is not the flash
    const noise = r.noise || 0, own = Math.max(0, bright - noise);
    const bf = own / area, cf = Math.max(0, cover - noise) / area, why = [];
    if (dists.includes(r.d)) {
      if (bf > L.bright && own > L.floorPx) why.push(`bright ${bf.toFixed(2)} > ${L.bright}`);
      if (cf > L.cover && cover - noise > L.floorPx / 2) why.push(`cover ${cf.toFixed(2)} > ${L.cover}`);
      if (r.weapon !== 'glint' && frames > L.frames) why.push(`frames ${frames} > ${L.frames}`);
      if (L.seeDists.includes(r.d) && !(least >= L.minPx) && noise <= L.minPx) why.push(`not seen (${least} px)`);
    }
    const tag = `${r.q || ''} ${r.light} ${String(r.d).padStart(2)} m ${r.weapon.padEnd(8)} ${r.view.padEnd(5)}`;
    lines.push(`${tag} man ${String(r.area).padStart(6)} px  bright ${String(bright).padStart(6)} px ${bf.toFixed(3)}  cover ${cf.toFixed(3)}  frames ${frames}${r.noise ? '  noise ' + r.noise + ' px' : ''}${why.length ? '  FAIL ' + why.join(', ') : ''}`);
    if (why.length) fails.push({ tag, why });
  }
  return { pass: fails.length === 0 && results.length > 0, fails, lines };
}
