// The web app manifest, so that Chrome on Android "Add to Home screen" opens the game without browser bars
// (display: fullscreen, landscape). The page is one file (build.mjs) served by server.js and by the
// edge worker, and both serve only the page and the packs, so the manifest is not a file: it is a data: URL
// written into <link rel="manifest"> at start-up. Both servers' Content-Security-Policy carry
// "manifest-src data:" for it. start_url / scope / id are absolute (this page's address without query or hash)
// because relative URLs cannot resolve against a data: URL, and a home-screen icon must not reopen a room link.
// No icons: the repository has no app-icon art (Chrome then draws a letter icon).

export const MANIFEST_COLOUR = '#05070a'; // the loading screen's background (src/index.html #loading)

/** The manifest object for a page at loc ({ origin, pathname }); null where there is no web origin (file://). */
export function webManifest(loc) {
  if (!loc || typeof loc.origin !== 'string' || !/^https?:\/\//.test(loc.origin)) return null;
  const page = loc.origin + (loc.pathname || '/');
  const scope = page.slice(0, page.lastIndexOf('/') + 1);
  return {
    name: 'RIVALS', short_name: 'RIVALS', id: page, start_url: page, scope,
    display: 'fullscreen', orientation: 'landscape',
    background_color: MANIFEST_COLOUR, theme_color: MANIFEST_COLOUR,
  };
}

export const manifestHref = (m) => 'data:application/manifest+json,' + encodeURIComponent(JSON.stringify(m));

/** Add (or replace) the page's manifest link. Returns the manifest written, or null. Never throws. */
export function installManifest(doc = globalThis.document, loc = globalThis.location) {
  try {
    const m = webManifest(loc);
    if (!m || !doc || !doc.head) return null;
    let link = doc.head.querySelector('link[rel="manifest"]');
    if (!link) { link = doc.createElement('link'); link.rel = 'manifest'; doc.head.appendChild(link); }
    link.href = manifestHref(m);
    return m;
  } catch (e) {
    return null;
  }
}
