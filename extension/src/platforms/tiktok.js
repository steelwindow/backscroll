// Everything that knows what TikTok's website looks like. When TikTok changes
// its pages, this is the file to fix, usually just SELECTORS.
import { sleep } from '../browser.js';
import { NeedsPerson, checkAccount, findSpot, makeReport, readImages, readTranscript, readVideo, scrollThrough, usernameLike } from '../reader.js';

const SELECTORS = {
  repostTab: '[data-e2e="repost-tab"]',
  repostItem: '[data-e2e="user-repost-item"]',
  shareButton: '[data-e2e="share-icon"]',
  commentButton: '[data-e2e="comment-icon"]',
  // The Share menu's markup differs between TikTok's two page layouts.
  repostButton: '[data-e2e="share-repost"], [data-e2e="video-share-repost"]',
  captcha: '.captcha_verify_container, .captcha-verify-container, #captcha-verify-container-main-page',
};

const LINK = /https?:\/\/(?:www\.|m\.)?tiktok\.com\/@([\w.-]+)\/(video|photo)\/(\d+)/g;

function parseLinks(text) {
  const found = new Map();
  for (const [, author, kind, id] of text.replaceAll('\\/', '/').matchAll(LINK)) {
    // Opening a slideshow's own /photo/ address says "Page not available"; its /video/ address works.
    found.set(id, { id, author, kind, url: `https://www.tiktok.com/@${author}/video/${id}` });
  }
  return [...found.values()];
}

async function checkForCaptcha(tab) {
  const blocked = await tab.run((sel) => {
    const el = document.querySelector(sel);
    return !!el && el.getBoundingClientRect().height > 0;
  }, SELECTORS.captcha);
  if (blocked) throw new NeedsPerson('TikTok is asking you to prove you’re a person.');
}

// ---------- finding reposts ----------

async function list(tab, username, onProgress) {
  // The page loads its list about 30 posts at a time, with everything about each
  // one but the video. That saves opening every post just to read its caption.
  const seen = new Map();
  await tab.overhear('/api/repost/item_list/', ({ itemList = [] }) => {
    for (const post of itemList) seen.set(post.id, summary(post));
  });
  let spot = null;
  // Now and then TikTok shows a profile without its tabs. Loading it again helps.
  for (let tries = 0; !spot && tries < 2; tries++) {
    await tab.goto(`https://www.tiktok.com/@${username}?lang=en`);
    spot = await findSpot(tab, SELECTORS.repostTab, tries ? 15_000 : 8000);
    await checkForCaptcha(tab);
  }
  if (!spot) {
    throw new Error(`No Reposts tab on @${username}. Check that it isn’t hidden in TikTok’s privacy settings.`);
  }
  await tab.click(spot);
  await sleep(1200);
  const collect = (sel, me) => {
    const tiles = [...document.querySelectorAll(sel)];
    const anchors = tiles.length
      ? tiles.flatMap((t) => [...t.querySelectorAll('a[href]')])
      // No marked tiles: take any post link that isn't this person's own post.
      : [...document.querySelectorAll('a[href*="/video/"], a[href*="/photo/"]')]
          .filter((a) => !a.href.toLowerCase().includes(`/@${me.toLowerCase()}/`));
    return anchors.map((a) => a.href);
  };
  const items = await scrollThrough(tab, collect, [SELECTORS.repostItem, username], parseLinks, onProgress, () => checkForCaptcha(tab));
  await tab.stopOverhearing();
  return items.map((item) => ({ ...item, seen: seen.get(item.id) }));
}

// ---------- reading one repost ----------

// Runs inside the page. TikTok ships the post's details as JSON in the HTML.
function pageDetails(id) {
  const script = document.querySelector('#__UNIVERSAL_DATA_FOR_REHYDRATION__');
  let post = null;
  if (script) {
    const stack = [JSON.parse(script.textContent)];
    while (stack.length && !post) {
      const value = stack.pop();
      if (!value || typeof value !== 'object') continue;
      if (value.id === id && 'desc' in value) post = value;
      else stack.push(...Object.values(value));
    }
  }
  const video = document.querySelector('video');
  const slides = [...document.querySelectorAll('.swiper-slide img')].map((i) => i.src);
  if (!post && !(video?.readyState >= 1) && !slides.length) return null;
  return { post: post ?? { desc: document.querySelector('[data-e2e="browse-video-desc"]')?.innerText }, slides: [...new Set(slides)] };
}

/** The parts of TikTok's description of a post that have words in them. */
function summary({ desc, textExtra, stickersOnItem, imagePost, video, music, author, suggestedWords, stats }) {
  const images = (imagePost?.images ?? []).map((i) => i.imageURL?.urlList?.[0]).filter(Boolean);
  const subs = video?.subtitleInfos ?? [];
  return {
    caption: desc ?? '',
    hashtags: (textExtra ?? []).map((t) => t.hashtagName).filter(Boolean),
    stickers: (stickersOnItem ?? []).flatMap((s) => s.stickerText ?? []),
    cover: video?.cover || images[0] || null,
    transcriptUrl: (subs.find((s) => /^en/i.test(s.LanguageCodeName ?? '')) ?? subs[0])?.Url ?? null,
    images,
    sound: /^(original sound|sonido original|som original|son original|originalton)/i.test(music?.title ?? '') ? '' : [music?.title, music?.authorName].filter(Boolean).join(' by '),
    account: [author?.uniqueId, author?.nickname].filter(Boolean).join(', '),
    searches: (suggestedWords ?? []).map((w) => (typeof w === 'string' ? w : w?.word)).filter(Boolean).slice(0, 10),
    talk: stats?.commentCount ?? 0,
  };
}

async function readWords(details, from, report) {
  report.add('Caption', details.caption);
  report.add('Hashtags', details.hashtags.map((t) => `#${t}`).join(' '));
  details.stickers.forEach((t) => report.add('On screen', t));
  report.add('Sound', details.sound);
  report.add('Account', details.account);
  details.searches.forEach((t) => report.add('Related searches', t));
  if (details.transcriptUrl) await readTranscript(from, details.transcriptUrl, report);
}

/** Reads everything but the video itself, from what the list said. complete: there was nothing more to read. */
async function skim({ seen }, ocr, signal) {
  const report = makeReport();
  await readWords(seen, { signal }, report);
  if (seen.images.length) await readImages({ signal }, seen.images, ocr, report);
  else if (seen.cover) await readImages({ signal }, [seen.cover], ocr, report, 'Cover', true);
  return { caption: seen.caption, cover: seen.cover, segments: report.segments, gaps: [], complete: seen.images.length > 0 && !report.gaps.length };
}

const COMMENTS = 40;
let silent = 0; // videos in a row whose comments wouldn't open

/** The first comments under a post, for what they say about it. Only used while checking. */
async function readComments(tab, comments, report) {
  if (silent >= 4) return; // it won't show them here, so stop spending time on it
  if (!comments.length) {
    const icon = await findSpot(tab, SELECTORS.commentButton, 500);
    if (!icon) return;
    await tab.run(clickThrough, SELECTORS.commentButton);
    await tab.click(icon);
    for (let i = 0; i < 12 && !comments.length; i++) await sleep(250);
  }
  silent = comments.length ? 0 : silent + 1;
  [...new Set(comments)].slice(0, COMMENTS).forEach((text) => report.add('Comments', text));
}

async function read(tab, item, ocr) {
  const comments = [];
  await tab.overhear('/api/comment/list/', (list) => comments.push(...(list.comments ?? []).map((c) => c.text).filter(Boolean)));
  await tab.goto(`${item.url}?lang=en`);
  const page = await tab.waitFor(pageDetails, [item.id]);
  await checkForCaptcha(tab);
  if (!page) throw new Error('The post didn’t load. It may be deleted or private.');

  const details = summary(page.post);
  if (!details.images.length) details.images = page.slides;
  const report = makeReport();
  await readWords(details, tab, report);
  if (details.images.length) await readImages(tab, details.images, ocr, report);
  else if (item.kind === 'photo') report.gaps.push('slides');
  else await readVideo(tab, ocr, report);
  if (details.talk) await readComments(tab, comments, report);
  await tab.stopOverhearing();
  return { caption: details.caption, cover: details.cover, segments: report.segments, gaps: report.gaps };
}

// ---------- taking a repost down ----------

// Runs inside the page. The same button adds and removes a repost, so the label
// decides everything: a bare "Repost" means it is NOT reposted and must never
// be clicked.
function repostButton(sel) {
  const el = document.querySelector(sel);
  const r = el?.getBoundingClientRect();
  if (!r?.width) return null;
  const label = `${el.innerText} ${el.getAttribute('aria-label') ?? ''}`.trim();
  const state = /remove|undo|reposted|unrepost/i.test(label) ? 'reposted'
    : /^(repost\s*)+$/i.test(label) ? 'not-reposted' : 'unknown';
  return { state, x: r.x + r.width / 2, y: r.y + r.height / 2 };
}

// Runs inside the page. TikTok lays tips like “scroll to browse your feed” over
// everything, and they'd catch the click. Lets it through to the button below.
function clickThrough(sel) {
  const el = document.querySelector(sel);
  const r = el?.getBoundingClientRect();
  if (!r?.width) return;
  for (let i = 0; i < 10; i++) {
    let top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    if (!top || el.contains(top) || top.contains(el)) return;
    while (top.parentElement && !top.parentElement.contains(el)) top = top.parentElement;
    top.style.setProperty('pointer-events', 'none', 'important');
    top.querySelectorAll('*').forEach((x) => x.style.setProperty('pointer-events', 'none', 'important'));
  }
}

// Runs inside the page. {name: null} means signed out; null means the page didn't say.
function signedInAs() {
  const script = document.querySelector('#__UNIVERSAL_DATA_FOR_REHYDRATION__');
  const context = script && JSON.parse(script.textContent).__DEFAULT_SCOPE__?.['webapp.app-context'];
  return context ? { name: context.user?.uniqueId ?? null } : null;
}

async function account(tab) {
  await tab.goto('https://www.tiktok.com/?lang=en');
  const found = await tab.waitFor(signedInAs);
  await checkForCaptcha(tab);
  return found;
}

async function openShareMenu(tab) {
  const share = await findSpot(tab, SELECTORS.shareButton, 15_000);
  await checkForCaptcha(tab);
  if (!share) throw new Error('Couldn’t find the Share button.');
  await tab.run(clickThrough, SELECTORS.shareButton);
  // Hovering can be enough to open the menu, and a click would then close it.
  await tab.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: share.x, y: share.y });
  let button = await tab.waitFor(repostButton, [SELECTORS.repostButton], 1200);
  if (!button) {
    await checkForCaptcha(tab);
    await tab.run(clickThrough, SELECTORS.shareButton);
    await tab.click(share);
    button = await tab.waitFor(repostButton, [SELECTORS.repostButton], 4000);
  }
  if (!button) throw new Error('No repost button in the Share menu. Are you signed in to TikTok in this browser?');
  return button;
}

async function remove(tab, item, username) {
  const url = `${item.url}?lang=en`;
  await tab.goto(url);
  // Signed out, or on another account, every post shows a plain "Repost", which
  // would look like it had already come down.
  checkAccount('TikTok', await tab.waitFor(signedInAs), username);
  const button = await openShareMenu(tab);
  if (button.state === 'not-reposted') return;
  if (button.state === 'unknown') throw new Error('Couldn’t tell whether this is still reposted.');
  await checkForCaptcha(tab);
  await tab.run(clickThrough, SELECTORS.repostButton);
  await tab.click(button);
  await sleep(1200);
  await checkForCaptcha(tab);
  // Reload and look again, rather than trusting that the click worked.
  await tab.goto(url);
  if ((await openShareMenu(tab)).state !== 'not-reposted') {
    throw new Error('TikTok still shows this as reposted.');
  }
}

export default {
  id: 'tiktok',
  name: 'TikTok',
  note: 'Reposts',
  home: 'https://www.tiktok.com',
  noun: 'repost',
  headline: ['Check your', 'reposts'],
  intro: 'Backscroll reads the caption, sound and on-screen words of everything you’ve reposted. You decide what comes down.',
  placeholder: '@yourname',
  cleanUsername: usernameLike(/^[\w.]{2,24}$/),
  account,
  list,
  read,
  skim,
  remove,
  removeVerb: 'Unrepost',
  canRemoveEvery: true,
  removedLabel: 'Unreposted',
  removeExplain: 'Backscroll will open each one and click “Remove repost” in this browser, one after another. The original videos aren’t affected, but you can’t undo this in one go.',
};
