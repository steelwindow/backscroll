// What every platform shares: finding things on a page and reading pictures,
// video and transcripts.
import { sleep, Stopped } from './browser.js';
import { SUBJECTS, agreed, look } from './look.js';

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

export async function readImages(tab, urls, ocr, report, name = 'Slide', quick = false) {
  const results = await Promise.allSettled(
    urls.map(async (url) => {
      const image = await (await fetchOk(url, tab.signal)).blob();
      const seen = look(image).catch(() => []); // a hint at most, so no reason to stop
      return Promise.all([ocr.read(image, quick), quick ? '' : ocr.readMirrored(image), seen]);
    }),
  );
  if (tab.signal.aborted) throw new Stopped();
  results.forEach((r, i) => {
    if (r.status === 'fulfilled') {
      const [texts, turned, seen] = r.value;
      seen.forEach((name) => report.add('Seen', SUBJECTS[name]));
      texts.forEach((text) => report.add(`${name} ${i + 1}`, text));
      report.add('Mirrored words', turned);
    } else report.gaps.push(`${name.toLowerCase()} ${i + 1}`);
  });
}

const FRAME_EVERY = 1; // seconds. Edits flash words up for less than two
const MAX_FRAMES = 90;
const LOOKS = 10; // frames whose picture is looked at as well as read
const MAX_GAP = 5; // seconds between looks before a video counts as only partly read

/** Steps through a video on the page and reads the words in each frame. */
// Runs inside the page. Shows one moment of the video, and says where it is.
// The video is lifted above everything else, because the site's own buttons,
// captions and tips sit on top of it and garble its words. That's done again for
// every frame, because the site may redraw its page or open something new.
async function showFrame(sel, time) {
  const v = document.querySelector(sel);
  if (!v) return null;
  v.dataset.backscrollStyle ??= v.getAttribute('style') ?? '';
  const style = {
    position: 'fixed', inset: '0', width: '100vw', height: '100vh', 'max-width': 'none', 'max-height': 'none',
    margin: '0', padding: '0', border: '0', 'border-radius': '0', transform: 'none', translate: 'none', scale: 'none', rotate: 'none',
    transition: 'none', animation: 'none', filter: 'none', opacity: '1', visibility: 'visible', display: 'block', 'object-fit': 'contain', background: '#000',
  };
  for (const [k, value] of Object.entries(style)) v.style.setProperty(k, value, 'important');
  v.popover = 'manual';
  if (v.matches(':popover-open')) v.hidePopover();
  v.showPopover();
  v.muted = true;
  v.pause();
  // Until the new frame is really on screen, or a screenshot shows the last one.
  await new Promise((done) => {
    v.requestVideoFrameCallback(() => requestAnimationFrame(() => requestAnimationFrame(done)));
    setTimeout(done, 3000);
    v.currentTime = time;
  });
  // Only the part with the picture in it.
  const [w, h] = [innerWidth, innerHeight];
  const fit = Math.min(w / v.videoWidth, h / v.videoHeight);
  const [width, height] = [v.videoWidth * fit, v.videoHeight * fit];
  return { x: scrollX + (w - width) / 2, y: scrollY + (h - height) / 2, width, height };
}

export async function readVideo(tab, ocr, report, sel = 'video') {
  const duration = await tab.waitFor((s) => {
    const v = document.querySelector(s);
    if (!v) return null;
    v.muted = true;
    v.scrollIntoView({ block: 'center', behavior: 'instant' });
    // Some players load nothing until asked to play.
    if (!(v.readyState >= 2) || !isFinite(v.duration)) { v.play().catch(() => {}); return null; }
    v.pause();
    return v.getBoundingClientRect().width ? v.duration : null;
  }, [sel]);
  if (!duration) {
    report.gaps.push('video');
    return;
  }

  const count = Math.max(1, Math.min(MAX_FRAMES, Math.ceil(duration / FRAME_EVERY)));
  if (duration / count > MAX_GAP) report.gaps.push('parts of a long video');
  const reads = [];
  const looks = [];
  // The first change of layout can take a moment to reach the screen.
  await tab.run(showFrame, sel, 0);
  await sleep(150);
  for (let i = 0; i < count; i++) {
    const rect = await tab.run(showFrame, sel, ((i + 0.5) * duration) / count);
    if (!rect) {
      report.gaps.push('part of the video');
      break;
    }
    // Reading runs while the next frame is being fetched.
    const frame = await tab.screenshot(rect);
    const read = Promise.all([ocr.read(frame), ocr.readMirrored(frame)]);
    read.catch(() => {}); // awaited below; this avoids an "unhandled" warning if we stop early
    reads.push(read);
    if (i % Math.ceil(count / LOOKS) === 0) looks.push(look(frame).catch(() => []));
  }
  await tab.run((s) => {
    const v = document.querySelector(s);
    if (!v?.popover) return;
    v.popover = null;
    v.setAttribute('style', v.dataset.backscrollStyle);
  }, sel);
  agreed(await Promise.all(looks)).forEach((name) => report.add('Seen', SUBJECTS[name]));
  for (const [texts, turned] of await Promise.all(reads)) {
    texts.forEach((text) => report.add('On screen', text));
    report.add('Mirrored words', turned);
  }
}
