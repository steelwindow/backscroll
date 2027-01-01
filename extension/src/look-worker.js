// The part of look.js that does the work, on a thread of its own so that it
// neither holds up the other checks nor freezes the page.
import * as ort from '../vendor/ort.wasm.bundle.min.mjs';

const file = (name) => new URL(`../${name}`, import.meta.url).href;
const SIZE = 224;
const MEAN = [0.48145466, 0.4578275, 0.40821073];
const SPREAD = [0.26862954, 0.26130258, 0.27577711];

let loading = null;
async function load() {
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.wasmPaths = { wasm: file('vendor/ort-wasm-simd-threaded.wasm') };
  const [session, subjects] = await Promise.all([
    ort.InferenceSession.create(file('model/pictures.onnx')),
    fetch(file('model/pictures.json')).then((r) => r.json()),
  ]);
  return { session, ...subjects };
}

async function look(image) {
  loading ??= load();
  loading.catch(() => { loading = null; });
  const { session, names, w, b } = await loading;
  const bitmap = await createImageBitmap(image instanceof Blob ? image : await (await fetch(image)).blob());
  const ctx = new OffscreenCanvas(SIZE, SIZE).getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap, 0, 0, SIZE, SIZE); // squashed, so nothing at the edges is lost
  bitmap.close();
  const { data } = ctx.getImageData(0, 0, SIZE, SIZE);
  const x = new Float32Array(3 * SIZE * SIZE);
  for (let i = 0; i < SIZE * SIZE; i++) for (let c = 0; c < 3; c++) x[c * SIZE * SIZE + i] = (data[i * 4 + c] / 255 - MEAN[c]) / SPREAD[c];
  const { e } = await session.run({ x: new ort.Tensor('float32', x, [1, 3, SIZE, SIZE]) });
  return names.filter((_, n) => w[n].reduce((sum, v, i) => sum + v * e.data[i], b[n]) > 0);
}

onmessage = async ({ data: { id, image } }) => {
  try {
    postMessage({ id, names: await look(image) });
  } catch (err) {
    postMessage({ id, error: err.message });
  }
};
