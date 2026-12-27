// What every platform shares: finding things on a page and reading pictures,
// video and transcripts.
import { sleep, Stopped } from './browser.js';

/** The site wants a person. We never try to get past these; the user does it. */
export class NeedsPerson extends Error {}

/** Backscroll only works on the account that's signed in. account: {name}, null name = signed out, null = couldn't tell. */
export function checkAccount(site, account, username) {
  if (!account) throw new Error(`Couldn’t tell which ${site} account is signed in, so Backscroll stopped.`);
  if (!account.name) throw new NeedsPerson(`You’re not signed in to ${site} in this browser.`);
  if (account.name.toLowerCase() !== username?.toLowerCase()) {
    throw new NeedsPerson(`This browser is signed in to ${site} as @${account.name}, not @${username}. Backscroll only works on the account you’re signed in to.`);
  }
}

/** A small copy of a post's cover, because the sites' own picture links stop working after a while. */
export async function thumbnail(url) {
  const picture = await createImageBitmap(await (await fetchOk(url)).blob());
  const scale = Math.min(1, 320 / picture.height);
  const canvas = new OffscreenCanvas(Math.max(1, picture.width * scale), Math.max(1, picture.height * scale));
  canvas.getContext('2d').drawImage(picture, 0, 0, canvas.width, canvas.height);
  const bytes = new Uint8Array(await (await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.7 })).arrayBuffer());
  return `data:image/jpeg;base64,${btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(''))}`;
}

export const usernameLike = (pattern) => (text) => {
  const name = text.trim().replace(/^https?:\/\/[^/]+\/(user\/|u\/)?/, '').replace(/^(@|\/?u\/)/, '').split(/[/?#]/)[0];
  return pattern.test(name) ? name : null;
};

// Runs inside the page.
function centreOf(sel) {
  const el = document.querySelector(sel);
  if (!el) return null;
  el.scrollIntoView({ block: 'center', behavior: 'instant' });
  const r = el.getBoundingClientRect();
  return r.width ? { x: r.x + r.width / 2, y: r.y + r.height / 2 } : null;
}
export const findSpot = (tab, sel, timeout) => tab.waitFor(centreOf, [sel], timeout);

/** Scrolls to the end of a page, collecting items. collect runs in the page and returns link strings. */
export async function scrollThrough(tab, collect, args, parse, onProgress, check = async () => {}) {
  const found = new Map();
  let quiet = 0;
  while (quiet < 6) {
    const links = await tab.run(collect, ...args);
    await tab.run(() => window.scrollBy(0, Math.max(600, innerHeight * 0.9)));
    const before = found.size;
    for (const item of parse(links.join('\n'))) found.set(item.id, item);
    if (found.size > before) {
      quiet = 0;
      onProgress([...found.values()]);
    } else {
      // Only the bottom of the page counts as the end.
      const atEnd = await tab.run(() => scrollY + innerHeight >= document.documentElement.scrollHeight - 5);
      if (atEnd) quiet++;
      await check();
    }
    await sleep(500);
  }
  return [...found.values()];
}

/** Collects the words of one post, and which parts could not be read. */
export function makeReport() {
  const segments = [];
  return {
    segments,
    gaps: [],
    add(where, text) {
      const clean = text?.replace(/\s+/g, ' ').trim();
      if (clean && !segments.some((s) => s.where === where && s.text === clean)) segments.push({ where, text: clean });
    },
  };
}

async function fetchOk(url, signal) {
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res;
}

function vttToText(vtt) {
  return vtt
    .split(/\r?\n/)
    .filter((l) => l.trim() && !l.includes('-->') && !/^(WEBVTT|NOTE|\d+$)/.test(l))
    .join(' ');
}

export async function readTranscript(tab, url, report) {
  try {
    report.add('Spoken', vttToText(await (await fetchOk(url, tab.signal)).text()));
  } catch {
    if (tab.signal.aborted) throw new Stopped();
    report.gaps.push('speech');
  }
}

export async function readImages(tab, urls, ocr, report, name = 'Slide') {
  const results = await Promise.allSettled(
    urls.map(async (url) => ocr.read(await (await fetchOk(url, tab.signal)).blob())),
  );
  if (tab.signal.aborted) throw new Stopped();
  results.forEach((r, i) => {
    if (r.status === 'fulfilled') report.add(`${name} ${i + 1}`, r.value);
    else report.gaps.push(`${name.toLowerCase()} ${i + 1}`);
  });
}

const FRAME_EVERY = 2.5; // seconds
const MAX_FRAMES = 60;

/** Steps through a video on the page and reads the words in each frame. */
export async function readVideo(tab, ocr, report, sel = 'video') {
  const video = await tab.waitFor((s) => {
    const v = document.querySelector(s);
    if (!v) return null;
    v.muted = true;
    v.scrollIntoView({ block: 'center', behavior: 'instant' });
    // Some players load nothing until asked to play.
    if (!(v.readyState >= 2) || !isFinite(v.duration)) { v.play().catch(() => {}); return null; }
    v.pause();
    const r = v.getBoundingClientRect();
    if (!r.width) return null;
    return { duration: v.duration, rect: { x: r.x + scrollX, y: r.y + scrollY, width: r.width, height: r.height } };
  }, [sel]);
  if (!video) {
    report.gaps.push('video');
    return;
  }

  const count = Math.max(1, Math.min(MAX_FRAMES, Math.ceil(video.duration / FRAME_EVERY)));
  if (video.duration / count > FRAME_EVERY * 2) report.gaps.push('parts of a long video');
  const reads = [];
  for (let i = 0; i < count; i++) {
    await tab.run(async (s, time) => {
      const v = document.querySelector(s);
      v.pause();
      await new Promise((done) => {
        v.addEventListener('seeked', done, { once: true });
        setTimeout(done, 3000);
        v.currentTime = time;
      });
      // Two paints, so the screenshot shows the new frame and not the last one.
      await Promise.race([
        new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
        new Promise((done) => setTimeout(done, 250)),
      ]);
    }, sel, ((i + 0.5) * video.duration) / count);
    // Reading runs while the next frame is being fetched.
    const read = ocr.read(await tab.screenshot(video.rect));
    read.catch(() => {}); // awaited below; this avoids an "unhandled" warning if we stop early
    reads.push(read);
  }
  for (const text of await Promise.all(reads)) report.add('On screen', text);
}
