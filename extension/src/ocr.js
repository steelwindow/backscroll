// Reads text out of pictures, on this computer. Nothing is uploaded.
import Tesseract from '../vendor/tesseract.esm.min.js';

const file = (name) => chrome.runtime.getURL(`vendor/${name}`);

// The sites serve WebP, AVIF and more. The browser can open them all; the text
// reader can't, so hand it PNG.
async function toPng(blob) {
  const bitmap = await createImageBitmap(blob);
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
  canvas.getContext('2d').drawImage(bitmap, 0, 0);
  bitmap.close();
  return canvas.convertToBlob({ type: 'image/png' });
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
    /** image: a Blob, or a JPEG data URL from a screenshot. */
    async read(image) {
      if (image instanceof Blob) image = await toPng(image);
      const { data } = await scheduler.addJob('recognize', image, {}, { blocks: true });
      // Busy backgrounds produce junk "words"; keep the ones it is sure about.
      const words = (data.blocks ?? [])
        .flatMap((b) => b.paragraphs)
        .flatMap((p) => p.lines)
        .flatMap((l) => l.words)
        .filter((w) => w.confidence >= 60 && /[\p{L}\p{N}]/u.test(w.text));
      return words.map((w) => w.text).join(' ');
    },
    stop: () => scheduler.terminate(),
  };
}
