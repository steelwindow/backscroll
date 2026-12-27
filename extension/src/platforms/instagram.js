// Instagram's page has almost no stable names, so this reads what any visitor's
// browser is given: the description tag, the pictures and the video.
import { findSpot, makeReport, readImages, readVideo, scrollThrough, usernameLike } from '../reader.js';
import { sleep } from '../browser.js';

function parseLinks(text) {
  const found = new Map();
  const link = /https?:\/\/(?:www\.)?instagram\.com\/(?:([\w.]+)\/)?(p|reel|reels)\/([\w-]+)/g;
  for (const [, author, kind, id] of text.replaceAll('\\/', '/').matchAll(link)) {
    const type = kind === 'p' ? 'p' : 'reel';
    found.set(id, { id, author: author ?? '', kind: type, url: `https://www.instagram.com/${type}/${id}/` });
  }
  return [...found.values()];
}

// Runs inside the page. Instagram sends the signed-in person's details with the
// page. The menu's picture link to your own profile is the backup.
function signedInAs() {
  const scripts = [...document.scripts].map((s) => s.textContent);
  const viewer = scripts.map((t) => t.match(/"PolarisViewer",\[\],\{"data":(null|\{[^{}]*?"username":"([\w.]+)")/)).find(Boolean);
  if (viewer) return { name: viewer[2] ?? null };
  if (document.querySelector('input[name="username"], input[name="email"], a[href^="/accounts/login"]')) return { name: null };
  const names = new Set([...document.querySelectorAll('a[href]')]
    .filter((a) => !a.closest('main') && a.querySelector('img'))
    .map((a) => a.getAttribute('href').match(/^\/([\w.]+)\/$/)?.[1]).filter(Boolean));
  return names.size === 1 ? { name: [...names][0] } : null;
}

async function account(tab) {
  await tab.goto('https://www.instagram.com/');
  return tab.waitFor(signedInAs);
}

async function list(tab, username, onProgress) {
  await tab.goto(`https://www.instagram.com/${username}/reposts/`);
  const links = 'a[href*="/p/"], a[href*="/reel/"]';
  const ready = await findSpot(tab, links, 12000);
  // Without a Reposts tab, Instagram may send us to the normal profile, whose
  // grid is the person's own posts. Those must not be listed as reposts.
  const onTab = await tab.run(() => location.pathname.includes('/reposts'));
  if (!ready || !onTab) {
    throw new Error(`Couldn’t open the Reposts tab for @${username}. Your account may not have one yet.`);
  }
  const collect = (sel) => [...document.querySelectorAll(sel)].map((a) => a.href);
  return scrollThrough(tab, collect, [links], parseLinks, onProgress);
}

// Runs inside the page.
function pageDetails() {
  const meta = (p) => document.querySelector(`meta[property="${p}"]`)?.content ?? '';
  // Skips avatars, icons and the "more posts" grid, whose pictures are links.
  const images = [...document.querySelectorAll('main img')]
    .filter((i) => i.naturalWidth >= 300 && i.getBoundingClientRect().width >= 300 && !i.closest('a[href*="/p/"], a[href*="/reel/"]'))
    .map((i) => i.src);
  const hasVideo = !!document.querySelector('main video');
  if (!images.length && !hasVideo) return null;
  // "123 likes, 4 comments - someone on May 1, 2026: "the caption"."
  const description = meta('og:description');
  const [, author = '', caption = description] = description.match(/ - ([\w.]+) on .*?: ["“]([\s\S]*)["”]\.?\s*$/) ?? [];
  return { author, caption, cover: meta('og:image') || null, images, hasVideo };
}

async function read(tab, item, ocr) {
  await tab.goto(item.url);
  const details = await tab.waitFor(pageDetails);
  if (!details) throw new Error('The post didn’t load. It may be deleted or private, or you may need to sign in to Instagram.');
  const report = makeReport();
  report.add('Caption', details.caption);

  // Carousels only load the slides near the one showing, so step through them.
  const images = new Set(details.images);
  let hasVideo = details.hasVideo;
  for (let i = 0; i < 20; i++) {
    const next = await findSpot(tab, 'main button[aria-label="Next"]', 400);
    if (!next) break;
    if (hasVideo) report.gaps.push('a video in the slides');
    hasVideo = false;
    await tab.click(next);
    await sleep(500);
    const now = await tab.run(pageDetails);
    now?.images.forEach((src) => images.add(src));
    hasVideo = !!now?.hasVideo;
  }
  if (images.size) await readImages(tab, [...images], ocr, report);
  if (hasVideo) await readVideo(tab, ocr, report, 'main video');
  if (details.hasVideo) report.gaps.push('speech'); // Instagram gives no transcript
  return {
    author: item.author || details.author, caption: details.caption, cover: details.cover,
    segments: report.segments, gaps: [...new Set(report.gaps)],
  };
}

export default {
  id: 'instagram',
  name: 'Instagram',
  note: 'Reposts',
  home: 'https://www.instagram.com',
  noun: 'repost',
  headline: 'Check the posts and reels you’ve reposted',
  intro: 'Backscroll opens the Reposts tab on your profile and reads the caption, every slide, and the words shown in each reel. Instagram gives no transcripts, so speech in reels isn’t checked.',
  placeholder: '@yourname',
  cleanUsername: usernameLike(/^[\w.]{1,30}$/),
  account,
  list,
  read,
  remove: null,
  removeVerb: 'Unrepost',
  removedLabel: 'Removed',
  manual: 'Instagram doesn’t reliably let you undo reposts on a computer. Open each one, or use the Instagram app: Your activity, then Reposts.',
};
