// Decode one WebP at a time. Workers transfer ownership of the bitmap to the
// renderer. WebKit versions without worker decode use the DOM image decoder.
const workerCode = `onmessage = async ({data}) => {
  try {
    const bitmap = await createImageBitmap(data.blob, data.options);
    postMessage({ id: data.id, bitmap }, [bitmap]);
  } catch { postMessage({ id: data.id, bitmap: null }); }
}`;
let worker;
let nextId = 0;
const waiting = new Map();
function getWorker() {
  if (worker !== undefined) return worker;
  let url;
  try {
    url = URL.createObjectURL(new Blob([workerCode], { type: 'text/javascript' }));
    worker = new Worker(url);
    worker.onmessage = ({ data }) => { waiting.get(data.id)?.(data.bitmap); waiting.delete(data.id); };
    worker.onerror = () => {
      worker.terminate(); worker = null;
      for (const resolve of waiting.values()) resolve(null);
      waiting.clear();
    };
  } catch { worker = null; }
  finally { if (url) URL.revokeObjectURL(url); }
  return worker;
}

export async function decodePhoto(blob, width, height, flip, workerOnly = false) {
  const options = { imageOrientation: flip ? 'flipY' : 'none', premultiplyAlpha: 'none', colorSpaceConversion: 'none',
    resizeWidth: width, resizeHeight: height, resizeQuality: 'high' };
  const w = getWorker();
  if (w) {
    const id = ++nextId;
    const bitmap = await new Promise(resolve => {
      waiting.set(id, resolve);
      try { w.postMessage({ id, blob, options }); } catch { waiting.delete(id); resolve(null); }
    });
    if (bitmap && bitmap.width === width && bitmap.height === height) return { image: bitmap, worker: true };
    bitmap?.close();
  }
  if (workerOnly) return { image: null, worker: false };
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    if (img.width === width && img.height === height) return { image: img, worker: false };
    const c = document.createElement('canvas');
    c.width = width; c.height = height;
    c.getContext('2d').drawImage(img, 0, 0, width, height);
    return { image: c, worker: false };
  } finally { URL.revokeObjectURL(url); }
}
