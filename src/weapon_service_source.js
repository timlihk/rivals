// The packs-only entry installs the decoder. Standalone builds never bundle meshopt for these guns.
let source = null;
export function setServiceSource(next) { source = next; }
export function serviceSource() { return source; }
