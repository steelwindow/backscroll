// Reads text out of pictures, on this computer. Nothing is uploaded.
import Tesseract from '../vendor/tesseract.esm.min.js';

const file = (name) => chrome.runtime.getURL(`vendor/${name}`);

// The sites serve WebP, AVIF and more. The browser can open them all; the text
// reader can't, so hand it PNG. Twice: as it is, and with everything but white
// blacked out, since most text laid over videos is white and gets lost in the scene.
async function twoWays(image) {
  const bitmap = await createImageBitmap(image instanceof Blob ? image : await (await fetch(image)).blob());
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(bitmap, 0, 0);
  bitmap.close();
  const plain = await canvas.convertToBlob({ type: 'image/png' });
  const picture = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const { data } = picture;
  let white = 0;
  for (let i = 0; i < data.length; i += 4) {
    const on = Math.min(data[i], data[i + 1], data[i + 2]) >= 215;
    white += on;
    data[i] = data[i + 1] = data[i + 2] = on ? 0 : 255;
  }
  const share = white / (data.length / 4);
  if (share < 0.001 || share > 0.4) return [plain]; // no white text, or a white page
  ctx.putImageData(picture, 0, 0);
  return [plain, await canvas.convertToBlob({ type: 'image/png' })];
}

export async function startOcr() {
  const scheduler = Tesseract.createScheduler();
  const count = Math.max(1, Math.min(6, Math.floor(navigator.hardwareConcurrency / 2)));
  const workers = await Promise.all(
    Array.from({ length: count }, () =>
      Tesseract.createWorker('eng', 1, {
        workerPath: file('worker.min.js'),
        corePath: file('tesseract-core-simd-lstm.wasm.js'),
        langPath: chrome.runtime.getURL('vendor'),
        workerBlobURL: false,
        cacheMethod: 'none',
      }),
    ),
  );
  for (const w of workers) {
    // 11 = sparse text: find words anywhere, which suits text laid over video.
    await w.setParameters({ tessedit_pageseg_mode: '11' });
    scheduler.addWorker(w);
  }
  return {
    /** image: a Blob, or a JPEG data URL from a screenshot. → [text], one for each way of reading it */
    async read(image) {
      const results = await Promise.all((await twoWays(image)).map((png) => scheduler.addJob('recognize', png, {}, { blocks: true })));
      return results.map(({ data }) => (data.blocks ?? [])
        .flatMap((b) => b.paragraphs)
        .flatMap((p) => p.lines)
        .flatMap((l) => l.words)
        // Busy backgrounds produce junk "words"; keep the ones it is sure about.
        .filter((w) => w.confidence >= 60 && /[\p{L}\p{N}]/u.test(w.text))
        .map((w) => w.text).join(' ')).filter(Boolean);
    },
    stop: () => scheduler.terminate(),
  };
}
