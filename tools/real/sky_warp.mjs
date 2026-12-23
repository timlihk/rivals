// Elevation remap of a baked sky: the photo elevation shown at the map elevation `el` (degrees), so that the
// photo's sun (photoEl) stands at the map's (mapEl). Horizon and zenith stay put and below the horizon nothing
// moves; the stretch is mapEl / photoEl at the horizon and eases to 1 (monotonic cubic through the three points).
export function warpElevation(el, mapEl, photoEl) {
  if (el <= 0 || Math.abs(mapEl - photoEl) < 1e-6) return el;
  if (el >= 90) return 90;
  const k = photoEl / mapEl;
  if (el <= mapEl) return el * k;
  // Hermite from (mapEl, photoEl) with slope k to (90, 90) with the slope that keeps it monotonic
  const w = 90 - mapEl, t = (el - mapEl) / w, sec = (90 - photoEl) / w, m0 = k, m1 = 2 * sec - k;
  const t2 = t * t, t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * photoEl + (t3 - 2 * t2 + t) * w * m0 + (-2 * t3 + 3 * t2) * 90 + (t3 - t2) * w * Math.max(0.2, m1);
}
