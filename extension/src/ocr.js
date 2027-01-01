// Reads text out of pictures, on this computer. Nothing is uploaded.
import Tesseract from '../vendor/tesseract.esm.min.js';

const file = (name) => chrome.runtime.getURL(`vendor/${name}`);

// The sites serve WebP, AVIF and more. The browser can open them all; the text
// reader can't, so hand it PNG. Twice: as it is, and with everything but white
// blacked out, since most text laid over videos is white and gets lost in the scene.
const LONGEST = 1100; // pixels. More takes longer and reads no better
async function twoWays(image, longest) {
  const bitmap = await createImageBitmap(image instanceof Blob ? image : await (await fetch(image)).blob());
  const scale = Math.min(1, longest / Math.max(bitmap.width, bitmap.height));
  const canvas = new OffscreenCanvas(Math.max(1, Math.round(bitmap.width * scale)), Math.max(1, Math.round(bitmap.height * scale)));
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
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

// Black lettering over a scene, or null if there isn't any.
async function black(image) {
  const bitmap = await createImageBitmap(image instanceof Blob ? image : await (await fetch(image)).blob());
  const scale = Math.min(1, 640 / Math.max(bitmap.width, bitmap.height));
  const canvas = new OffscreenCanvas(Math.max(1, Math.round(bitmap.width * scale)), Math.max(1, Math.round(bitmap.height * scale)));
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const picture = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const { data } = picture;
  let dark = 0;
  for (let i = 0; i < data.length; i += 4) {
    const on = Math.max(data[i], data[i + 1], data[i + 2]) <= 45;
    dark += on;
    data[i] = data[i + 1] = data[i + 2] = on ? 0 : 255;
  }
  const share = dark / (data.length / 4);
  if (share < 0.005 || share > 0.75) return null; // the bars above and below a wide video are black too
  ctx.putImageData(picture, 0, 0);
  return canvas.convertToBlob({ type: 'image/png' });
}

// Selfie videos are often mirrored, so words on clothes come out backwards. Turns the
// picture round and keeps only its strong colours, or null if it hasn't enough of them.
async function mirrored(image) {
  const bitmap = await createImageBitmap(image instanceof Blob ? image : await (await fetch(image)).blob());
  const scale = Math.min(1, 640 / Math.max(bitmap.width, bitmap.height));
  const canvas = new OffscreenCanvas(Math.max(1, Math.round(bitmap.width * scale)), Math.max(1, Math.round(bitmap.height * scale)));
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingQuality = 'high';
  ctx.setTransform(-1, 0, 0, 1, canvas.width, 0);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const picture = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const { data } = picture;
  let strong = 0;
  for (let i = 0; i < data.length; i += 4) {
    const most = Math.max(data[i], data[i + 1], data[i + 2]);
    const on = most > 150 && most - Math.min(data[i], data[i + 1], data[i + 2]) > 110;
    strong += on;
    data[i] = data[i + 1] = data[i + 2] = on ? 0 : 255;
  }
  const share = strong / (data.length / 4);
  if (share < 0.001 || share > 0.4) return null;
  ctx.putImageData(picture, 0, 0);
  return canvas.convertToBlob({ type: 'image/png' });
}

export async function startOcr() {
  const scheduler = Tesseract.createScheduler();
  const count = Math.max(1, Math.min(8, Math.floor(navigator.hardwareConcurrency / 2))); // more only get in each other’s way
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
  const words = async (png) => {
    const { data } = await scheduler.addJob('recognize', png, {}, { blocks: true });
    return (data.blocks ?? [])
      .flatMap((b) => b.paragraphs)
      .flatMap((p) => p.lines)
      .flatMap((l) => l.words)
      // Busy backgrounds produce junk "words"; keep the ones it is sure about.
      .filter((w) => w.confidence >= 60 && /[\p{L}\p{N}]/u.test(w.text))
      .map((w) => w.text).join(' ');
  };
  return {
    /**
     * image: a Blob, or a JPEG data URL from a screenshot. → [text], one for each way of reading it.
     * quick: for covers. Smaller, and once is enough if the white text says plenty.
     */
    async read(image, quick = false) {
      const [plain, white] = await twoWays(image, quick ? 640 : LONGEST);
      if (!quick) return (await Promise.all([plain, white, await black(image)].filter(Boolean).map(words))).filter(Boolean);
      const first = white ? await words(white) : '';
      return first.split(' ').length >= 5 ? [first] : [first, await words(plain)].filter(Boolean);
    },
    /** The same, for words that are the wrong way round. → text, often '' */
    async readMirrored(image) {
      const png = await mirrored(image);
      return png ? words(png) : '';
    },
    stop: () => scheduler.terminate(),
  };
}
