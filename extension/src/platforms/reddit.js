// Reddit hands signed-in browsers the same listing as data, so there is no
// scrolling. Old Reddit is used because its delete button is simple and stable.
import { NeedsPerson, findSpot, makeReport, readImages, usernameLike } from '../reader.js';
import { sleep } from '../browser.js';

const HOME = 'https://old.reddit.com';

function parseLinks(text) {
  const found = new Map();
  for (const [, post, comment] of text.matchAll(/reddit\.com\/r\/\w+\/comments\/(\w+)(?:\/[^/\s"'?]*(?:\/(\w+))?)?/g)) {
    const id = comment ? `t1_${comment}` : `t3_${post}`;
    found.set(id, { id, author: '', kind: comment ? 'comment' : 'post', url: `${HOME}/comments/${post}${comment ? `/_/${comment}` : ''}` });
  }
  return [...found.values()];
}

async function getJson(tab, path) {
  const { status, body } = await tab.run(async (p) => {
    const res = await fetch(p, { credentials: 'include' });
    return { status: res.status, body: res.ok ? await res.json().catch(() => null) : null };
  }, path);
  if (status === 429) throw new NeedsPerson('Reddit says to slow down. Wait a few minutes.');
  if (status === 404) throw new Error('Reddit has no page for that.');
  if (!body) throw new Error('Reddit didn’t answer. Sign in to old.reddit.com in this browser first.');
  return body;
}

const toItem = ({ kind, data }) => ({
  id: data.name,
  author: data.subreddit_name_prefixed ?? '',
  kind: kind === 't1' ? 'comment' : 'post',
  url: HOME + data.permalink,
});

async function list(tab, username, onProgress) {
  const all = [];
  for (const section of ['submitted', 'comments']) {
    let after = '';
    do {
      const { data } = await getJson(tab, `/user/${username}/${section}.json?limit=100&raw_json=1&after=${after}`);
      all.push(...data.children.map(toItem));
      onProgress(all);
      after = data.after;
      await sleep(1000);
    } while (after);
  }
  return all;
}

async function read(tab, item, ocr) {
  const { data } = await getJson(tab, `/api/info.json?raw_json=1&id=${item.id}`);
  const post = data.children[0]?.data;
  if (!post || post.author === '[deleted]') throw new Error('This has already been deleted.');
  const report = makeReport();
  report.add('Subreddit', post.subreddit_name_prefixed);
  report.add('Title', post.title);
  report.add('Text', post.selftext ?? post.body);
  const original = post.crosspost_parent_list?.[0];
  report.add('Crossposted', original && `${original.title} ${original.selftext}`);

  const source = original ?? post;
  const gallery = Object.values(source.media_metadata ?? {}).map((m) => m.s?.u).filter(Boolean);
  const images = gallery.length ? gallery : /\.(png|jpe?g|webp)(\?|$)/i.test(source.url ?? '') ? [source.url] : [];
  if (images.length) await readImages(tab, images, ocr, report, 'Picture');
  if (source.is_video) report.gaps.push('video');
  return {
    author: post.subreddit_name_prefixed, caption: post.title ?? post.body, cover: images[0] ?? null,
    segments: report.segments, gaps: report.gaps,
  };
}

async function remove(tab, item) {
  const thing = `#thing_${item.id}`;
  const button = `${thing} > .entry .del-button .togglebutton`;
  await tab.goto(item.url);
  if (!(await findSpot(tab, thing))) throw new Error('Couldn’t find this on the page.');
  const spot = await findSpot(tab, button, 1500);
  // Only the author gets a delete button.
  if (!spot) throw new Error('No delete button. Are you signed in to old.reddit.com as the author?');
  await tab.click(spot);
  const yes = await findSpot(tab, `${thing} > .entry .del-button .yes`, 3000);
  if (!yes) throw new Error('Reddit didn’t ask to confirm.');
  await tab.click(yes);
  await sleep(1200);
  await tab.goto(`${HOME}/robots.txt`);
  const { data } = await getJson(tab, `/api/info.json?raw_json=1&id=${item.id}`);
  const left = data.children[0]?.data;
  if (left && left.author !== '[deleted]') throw new Error('Reddit still shows this.');
}

export default {
  id: 'reddit',
  name: 'Reddit',
  note: 'Posts and comments',
  home: HOME,
  noun: 'post',
  headline: 'Go back over your posts and comments',
  intro: 'Backscroll reads your posts, crossposts and comments, and the words in any pictures. It’s mostly text, so this is the quickest one. Words inside Reddit videos aren’t read. Reddit only shows about your latest 1,000 of each.',
  placeholder: 'u/yourname',
  cleanUsername: usernameLike(/^[\w-]{3,20}$/),
  parseLinks,
  list,
  read,
  remove,
  removeVerb: 'Delete',
  removedLabel: 'Deleted',
  removeExplain: 'These are your own posts and comments. Backscroll will open each one and click “delete” in this browser. Reddit can’t bring them back.',
};
