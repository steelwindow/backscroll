// X marks its page with data-testid names, so this one is fairly direct.
import { checkAccount, findSpot, makeReport, readImages, readVideo, scrollThrough, usernameLike } from '../reader.js';
import { sleep } from '../browser.js';

function parseLinks(text) {
  const found = new Map();
  for (const [, author, id] of text.matchAll(/https?:\/\/(?:www\.|mobile\.)?(?:x|twitter)\.com\/(\w+)\/status\/(\d+)/g)) {
    found.set(id, { id, author, kind: 'post', url: `https://x.com/${author}/status/${id}` });
  }
  return [...found.values()];
}

async function list(tab, username, onProgress) {
  await tab.goto(`https://x.com/${username}`);
  if (!(await findSpot(tab, 'article[data-testid="tweet"]'))) {
    throw new Error(`Couldn’t see any posts on @${username}. Try again in a minute.`);
  }
  // Posts with a "reposted" line above them. X drops posts from the page as
  // you scroll past, which is why they are collected on the way down.
  const collect = () =>
    [...document.querySelectorAll('article[data-testid="tweet"]')]
      .filter((a) => /repost|retweet/i.test(a.querySelector('[data-testid="socialContext"]')?.textContent ?? ''))
      .map((a) => a.querySelector('a[href*="/status/"] time')?.closest('a').href)
      .filter(Boolean);
  return scrollThrough(tab, collect, [], parseLinks, onProgress);
}

// Runs inside the page. Tags the right post, since replies are on the page too.
function pageDetails(id) {
  const post = [...document.querySelectorAll('article[data-testid="tweet"]')]
    .find((a) => a.querySelector(`a[href*="/status/${id}"]`));
  if (!post) return null;
  post.dataset.backscroll = '1';
  const texts = [...post.querySelectorAll('[data-testid="tweetText"]')].map((t) => t.innerText);
  const images = [...post.querySelectorAll('[data-testid="tweetPhoto"] img')].map((i) => i.src);
  const hasVideo = !!post.querySelector('[data-testid="videoPlayer"], video');
  // Text arrives a moment before media, so an empty post isn't ready yet.
  return texts.length || images.length || hasVideo ? { texts, images, hasVideo } : null;
}

async function open(tab, item) {
  await tab.goto(item.url);
  const details = await tab.waitFor(pageDetails, [item.id]);
  if (!details) throw new Error('The post didn’t load. It may be deleted, or you may need to sign in to X.');
  return details;
}

async function read(tab, item, ocr) {
  await open(tab, item);
  await sleep(700);
  const details = (await tab.run(pageDetails, item.id)) ?? { texts: [], images: [] };
  const report = makeReport();
  details.texts.forEach((t, i) => report.add(i ? 'Quoted post' : 'Post', t));
  if (details.images.length) await readImages(tab, details.images, ocr, report, 'Picture');
  if (details.hasVideo) await readVideo(tab, ocr, report, '[data-backscroll] video');
  return { caption: details.texts[0] ?? '', cover: details.images[0] ?? null, segments: report.segments, gaps: report.gaps };
}

// Runs inside the page. X marks up the signed-in account's own profile link.
function signedInAs() {
  const link = document.querySelector('[data-testid="AppTabBar_Profile_Link"]');
  if (link) return { name: new URL(link.href).pathname.slice(1) };
  return document.querySelector('[data-testid="loginButton"], [data-testid="login"], a[href="/login"]') || location.pathname.startsWith('/i/flow/login') ? { name: null } : null;
}

async function account(tab) {
  await tab.goto('https://x.com/home');
  return tab.waitFor(signedInAs);
}

async function remove(tab, item, username) {
  // X uses different names for the two states, so we can't add one by mistake.
  const on = '[data-backscroll] [data-testid="unretweet"]';
  const off = '[data-backscroll] [data-testid="retweet"]';
  await open(tab, item);
  checkAccount('X', await tab.waitFor(signedInAs), username);
  const button = await findSpot(tab, on, 5000);
  if (!button) {
    if (await findSpot(tab, off, 1000)) return;
    throw new Error('Couldn’t find the repost button. Are you signed in to X in this browser?');
  }
  await tab.click(button);
  const confirm = await findSpot(tab, '[data-testid="unretweetConfirm"]', 4000);
  if (!confirm) throw new Error('X didn’t offer “Undo repost”.');
  await tab.click(confirm);
  await sleep(1200);
  await open(tab, item);
  if (!(await findSpot(tab, off, 5000))) throw new Error('X still shows this as reposted.');
}

export default {
  id: 'x',
  name: 'X',
  note: 'Reposts',
  home: 'https://x.com',
  noun: 'repost',
  headline: 'Look back over what you’ve reposted on X',
  intro: 'Backscroll scrolls down your profile, picks out the reposts, and reads each post, any post it quotes, and the words in its pictures and videos.',
  placeholder: '@yourname',
  cleanUsername: usernameLike(/^\w{1,15}$/),
  account,
  list,
  read,
  remove,
  removeVerb: 'Unrepost',
  canRemoveEvery: true,
  removedLabel: 'Unreposted',
  removeExplain: 'Backscroll will open each post and click “Undo repost” in this browser, one after another. The original posts aren’t affected, but you can’t undo this in one go.',
};
