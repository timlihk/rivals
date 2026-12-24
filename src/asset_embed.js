// Self-contained HTML stores the compressed files in inert nodes outside the JS bundle: seven bits to a character
// in the single-file page (src/dense_bytes.js), base64 in the packs page.
// Re-entering an arena uses its Blob. Once converted, the DOM no longer holds the text.
import { denseDecode } from './dense_bytes.js';
const blobs = new Map();
function fromBase64(encoded) {
  if (Uint8Array.fromBase64) return Uint8Array.fromBase64(encoded);
  const binary = atob(encoded), bytes = new Uint8Array(binary.length);
  for (let i = 0; i < bytes.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}
export function takeEmbeddedBytes(path) {
  const node = document.getElementById('asset-' + path);
  if (!node) return null;
  const text = node.textContent;
  const bytes = denseDecode(text) || fromBase64(text);
  node.remove();
  return bytes;
}

export function embeddedBlob(path) {
  if (blobs.has(path)) return blobs.get(path);
  const bytes = takeEmbeddedBytes(path);
  if (!bytes) return null;
  const blob = new Blob([bytes], { type: path.endsWith('.glb') ? 'model/gltf-binary' : 'image/webp' });
  if (!path.startsWith('menu/') || path.startsWith('menu/map_')) blobs.set(path, blob);
  return blob;
}
