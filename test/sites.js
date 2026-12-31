// Stand-ins for the real sites, with the same markers the extension looks for.
// They prove our logic works. They do NOT prove the live sites still match.
import { readFileSync } from 'node:fs';
const file = (f) => readFileSync(new URL(`./media/${f}`, import.meta.url));
const html = (body) => ({ type: 'text/html', body: `<!doctype html><meta charset=utf-8><body>${body}` });

const posts = {
  1: { kind: 'video', author: 'dance', desc: 'cute dance #fyp', reposted: true },
  2: { kind: 'video', author: 'edits', desc: 'wait for it', reposted: true, video: true },
  3: { kind: 'photo', author: 'trips', desc: 'soon', reposted: true, slide: true },
  4: { kind: 'video', author: 'teacher', desc: 'why incels are dangerous: warning signs', reposted: true },
  5: { kind: 'video', author: 'gone', desc: 'mewing tutorial #looksmaxxing', reposted: true, stuck: true },
};
export const log = [];
// How many more times a TikTok profile comes up without its tabs.
export const flaky = { times: 0 };
// Who each stand-in site thinks is signed in. null is nobody.
export const account = { tiktok: 'me', x: 'me', instagram: 'me', youtube: 'mychannel', reddit: 'myname' };
// Pages opened, to prove nobody else's were.
export const opened = [];

// A long list, loaded 30 at a time the way TikTok does it.
export const many = { count: 0, cover: () => file('blank.png') };
const long = (i) => ({
  id: String(1000 + i), desc: i % 50 === 7 ? `I lied on my resume, part ${i}` : `sunday lunch with my family number ${i}`, textExtra: [{ hashtagName: 'fyp' }],
  video: { cover: `https://www.tiktok.com/cover/${i}.png`, subtitleInfos: i % 3 ? [] : [{ LanguageCodeName: 'eng-US', Url: `https://www.tiktok.com/talk/${i}.vtt` }] },
});

// Posts that only give themselves away through what's around them.
const odd = {
  7001: { desc: 'jokER era', music: { title: 'original sound', authorName: 'me' } },
  7002: { desc: 'my outfit today', music: { title: 'Pumped Up Kicks', authorName: 'a band' }, comments: ['TCC fr', 'columbine fit', 'the wrath shirt lol', 'cute'] },
  7003: { desc: 'my outfit today', music: { title: 'Pumped Up Kicks', authorName: 'a band' }, comments: ['cute', 'where is the top from', 'love it'] },
};

export function tiktok(req) {
  const { pathname } = new URL(req.url, 'https://x');
  if (/^\/(video|clean)\.webm$/.test(pathname)) return { type: 'video/webm', body: file(pathname.slice(1)) };
  if (pathname === '/slide.png') return { type: 'image/png', body: file('slide.png') };
  if (pathname === '/sub.vtt') return { type: 'text/vtt', body: 'WEBVTT\n\n00:00:00.000 --> 00:00:02.000\nhow to shoplift\n' };
  if (pathname.startsWith('/cover/')) return { type: 'image/png', body: many.cover(parseInt(pathname.slice(7), 10)) };
  if (pathname.startsWith('/talk/')) return { type: 'text/vtt', body: 'WEBVTT\n\n00:00:00.000 --> 00:00:02.000\npass the potatoes please and thank you\n' };
  if (pathname === '/api/repost/item_list/') {
    const from = +new URL(req.url, 'https://x').searchParams.get('cursor');
    return { type: 'application/json', body: JSON.stringify({ itemList: Array.from({ length: Math.min(30, many.count - from) }, (_, i) => long(from + i)) }) };
  }
  if (pathname === '/@many') {
    return html(`<button data-e2e="repost-tab">Reposts</button><div id=g></div><script>
      let next = 0, busy = false;
      const more = async () => {
        if (busy || next >= ${many.count}) return;
        busy = true;
        const { itemList } = await (await fetch('/api/repost/item_list/?cursor=' + next)).json();
        next += itemList.length;
        g.insertAdjacentHTML('beforeend', itemList.map((p) => '<div data-e2e="user-repost-item" style="height:60px"><a href="/@someone/video/' + p.id + '">x</a></div>').join(''));
        busy = false;
      };
      document.querySelector('button').onclick = () => { more(); onscroll = () => { if (scrollY + innerHeight > document.body.scrollHeight - 2500) more(); }; };</script>`);
  }
  const act = pathname.match(/^\/toggle\/(\d)$/);
  if (act) {
    const p = posts[act[1]];
    log.push(`${p.reposted ? 'remove' : 'ADD'} ${act[1]}`);
    if (!p.stuck) p.reposted = !p.reposted;
    return html('');
  }
  const context = { 'webapp.app-context': account.tiktok ? { user: { uniqueId: account.tiktok } } : {} };
  if (pathname === '/') return html(`<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__" type="application/json">${JSON.stringify({ __DEFAULT_SCOPE__: context })}</script>`);
  if (pathname === '/@clues') return html(`<button data-e2e="repost-tab">Reposts</button>${Object.keys(odd).map((id) => `<div data-e2e="user-repost-item"><a href="/@fits/video/${id}">x</a></div>`).join('')}`);
  if (pathname === '/api/comment/list/') return { type: 'application/json', body: JSON.stringify({ comments: (odd[new URL(req.url, 'https://x').searchParams.get('id')]?.comments ?? []).map((text) => ({ text })) }) };
  if (pathname === '/@me' && flaky.times-- > 0) return html('a profile without its tabs, as TikTok sometimes shows');
  if (pathname === '/@me') {
    // Tiles arrive in two loads, and only after the tab is clicked.
    return html(`<a href="/@me/video/99">my own post</a><button data-e2e="repost-tab">Reposts</button><div id=g></div><div style="height:2000px"></div><script>
      const t=${JSON.stringify(Object.entries(posts).map(([id, p]) => `/@${p.author}/${p.kind}/${id}`))};
      const add=(n)=>t.splice(0,n).forEach(u=>g.insertAdjacentHTML('beforeend','<div data-e2e="user-repost-item"><a href="'+u+'">x</a></div>'));
      document.querySelector('button').onclick=()=>{add(3);onscroll=()=>setTimeout(()=>add(9),300)}</script>`);
  }
  // The real site only opens slideshows at their /video/ address.
  if (/\/photo\//.test(pathname)) return html('Page not available');
  const m = pathname.match(/^\/@\w+\/video\/(\d+)$/);
  if (m) {
    const p = posts[m[1]] ?? { desc: 'sunday lunch', kind: 'video', ...odd[m[1]] };
    const data = { __DEFAULT_SCOPE__: { ...context, 'webapp.video-detail': { itemInfo: { itemStruct: {
      id: m[1], desc: p.desc, textExtra: [], stickersOnItem: [], music: p.music, author: { uniqueId: 'fits' }, stats: { commentCount: p.comments?.length ?? 0 },
      video: { cover: 'https://www.tiktok.com/slide.png', subtitleInfos: m[1] === '1' ? [{ LanguageCodeName: 'eng-US', Url: 'https://www.tiktok.com/sub.vtt' }] : [] },
      ...(p.slide && { imagePost: { images: [{ imageURL: { urlList: ['https://www.tiktok.com/slide.png'] } }] } }),
    } } } } };
    return html(`<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__" type="application/json">${JSON.stringify(data)}</script>
      ${p.slide ? '' : `<video src="/${p.video ? 'video' : 'clean'}.webm" autoplay muted width=360 height=640></video>
      ${p.video ? `<style>video { transform: translateX(40px); } .tip { position: fixed; inset: 0; z-index: 2147483647; background: #000d; color: #fff; font: 40px sans-serif }</style>
        <script>setTimeout(()=>document.body.insertAdjacentHTML('beforeend','<div class=tip>Scroll to browse your feed<button>Got it</button></div>'),700)</script>` : ''}`}
      ${p.comments ? `<button data-e2e="comment-icon" onclick="fetch('/api/comment/list/?id=${m[1]}')">Comments</button>` : ''}
      <button data-e2e="share-icon">Share</button><div id=menu></div><script>
      document.querySelector('[data-e2e="share-icon"]').onclick=()=>{menu.innerHTML='<div data-e2e="${m[1] === '2' ? 'video-share-repost' : 'share-repost'}"><div tabindex=0><p>${p.reposted && account.tiktok === 'me' ? 'Remove repost' : 'Repost'}</p></div></div>';
      menu.firstChild.onclick=()=>fetch('/toggle/${m[1]}')}</script>`);
  }
  return { type: 'text/plain', body: 'ok' };
}

/** Any address that isn't one of the sites: picture and video hosts. */
export function media(req) {
  if (/blank/.test(req.url)) return { type: 'image/png', body: file('blank.png') };
  return /webm/.test(req.url) ? { type: 'video/webm', body: file('video.webm') } : { type: 'image/png', body: file('slide.png') };
}

const xPosts = { 11: { by: 'rater', text: 'hardmaxxing results', on: true }, 12: { by: 'cat', text: 'my cat', on: true }, 13: { by: 'pics', text: 'soon', photo: true, on: true } };
export function x(req) {
  const { pathname } = new URL(req.url, 'https://x');
  const act = pathname.match(/^\/undo\/(\d+)$/);
  if (act) { log.push(`x remove ${act[1]}`); xPosts[act[1]].on = false; return html(''); }
  const article = (id, p, social = '') => `<article data-testid="tweet">${social && `<div data-testid="socialContext">${social}</div>`}
    <a href="/${p.by}/status/${id}"><time>1h</time></a><div data-testid="tweetText">${p.text}</div>
    ${p.photo ? '<div data-testid="tweetPhoto"><img src="https://pbs.twimg.com/slide.png" width=100></div>' : ''}
    <button data-testid="${p.on ? 'unretweet' : 'retweet'}">Repost</button></article>`;
  const me = account.x ? `<a data-testid="AppTabBar_Profile_Link" href="/${account.x}">Profile</a>` : '<a href="/login">Log in</a>';
  if (pathname === '/home') return html(me);
  if (pathname === '/me') {
    return html(article(10, { by: 'me', text: 'my own post about hitler' }) + Object.entries(xPosts).map(([id, p]) => article(id, p, 'You reposted')).join(''));
  }
  const m = pathname.match(/status\/(\d+)$/);
  if (m) return html(me + article(m[1], xPosts[m[1]]) + article(99, { by: 'reply', text: 'reply: women are awful', on: true }) + `<div id=menu></div><script>
    document.querySelector('[data-testid=unretweet]').onclick=()=>{menu.innerHTML='<button data-testid="unretweetConfirm">Undo repost</button>';menu.firstChild.onclick=()=>fetch('/undo/${m[1]}')}</script>`);
  return { type: 'text/plain', body: 'ok' };
}

export function instagram(req) {
  const { pathname } = new URL(req.url, 'https://x');
  if (pathname === '/') return html(!account.instagram ? '<input name="username">'
    : account.instagram === 'noreposts' ? '<nav><a href="/noreposts/"><img src="https://scontent.cdninstagram.com/blank.png"></a></nav><main><a href="/afriend/"><img src="https://scontent.cdninstagram.com/blank.png"></a></main>'
    : `<script type="application/json">{"define":[["PolarisViewer",[],{"data":{"id":"1","username":"${account.instagram}"},"id":"1"},9]]}</script>`);
  if (pathname === '/me/reposts/') return html('<main><a href="/trips/p/AAA/">x</a><a href="/edits/reel/BBB/">x</a><a href="/calm/p/CCC/">x</a></main>');
  if (pathname === '/noreposts/reposts/') return html('<script>history.replaceState(0,0,"/noreposts/")</script><main><a href="/noreposts/p/OWN/">my own post</a></main>');
  const head = (who, text) => `<meta property="og:description" content='3 likes, 1 comments - ${who} on May 1, 2026: "${text}". '>`;
  const img = (src) => `<img src="https://scontent.cdninstagram.com/${src}" width=480>`;
  if (pathname === '/p/AAA/') {
    // The words are on the second slide, which only exists after "Next".
    return html(`${head('trips', 'soon')}<main><div id=s><video src="https://scontent.cdninstagram.com/none" hidden></video></div><button aria-label="Next">next</button></main><script>
      s.innerHTML='<img src="https://scontent.cdninstagram.com/blank.png" width=480 height=480>';
      document.querySelector('button').onclick=(e)=>{s.innerHTML='${img('slide.png')}';e.target.remove()}</script>`);
  }
  if (pathname === '/reel/BBB/') return html(`${head('edits', 'wait for it')}<main><video src="https://scontent.cdninstagram.com/video.webm" muted width=360 height=640></video></main>`);
  if (pathname === '/p/CCC/') return html(`${head('calm', 'nice sunset')}<main>${img('blank.png')}</main>`);
  return { type: 'text/plain', body: 'ok' };
}

export function youtube(req) {
  const { pathname, searchParams } = new URL(req.url, 'https://x');
  if (pathname === '/') return html(`<script>window.ytcfg={get:()=>${!!account.youtube}}</script><button id="avatar-btn">o</button><div id=menu></div><script>
    document.querySelector('button').onclick=()=>{menu.innerHTML='<ytd-active-account-header-renderer><span id="channel-handle">@${account.youtube}</span></ytd-active-account-header-renderer>'}</script>`);
  if (pathname === '/subs') return { type: 'text/vtt', body: 'WEBVTT\n\n00:00.000 --> 00:02.000\nyou should vote for the pnp\n' };
  if (pathname === '/@mychannel/videos') return html('<div id=contents><a href="/watch?v=aaaaaaaaaaa">x</a></div>');
  if (pathname === '/@mychannel/shorts') return html('<div id=contents></div>');
  if (pathname === '/@mychannel/playlists') return html('<div id=contents><a href="/playlist?list=PL123">x</a></div>');
  if (pathname === '/playlist') return html('<div id=contents><a href="/watch?v=bbbbbbbbbbb&list=PL123">x</a></div>');
  if (pathname === '/watch') {
    const id = searchParams.get('v');
    const mine = id[0] === 'a';
    const player = { videoDetails: { videoId: id, title: mine ? 'my vlog' : 'edit', author: mine ? 'me' : 'editor', shortDescription: '', keywords: [] },
      captions: mine ? { playerCaptionsTracklistRenderer: { captionTracks: [{ languageCode: 'en', baseUrl: '/subs?x=1' }] } } : undefined };
    // An advert plays first. Its words must not be blamed on the video.
    return html(`<script>var ytInitialPlayerResponse=${JSON.stringify(player)}</script><div id="movie_player" class="ad-showing">
      <video src="https://img.example/video.webm" muted width=360 height=640></video></div>
      <script>setTimeout(()=>{movie_player.className='';${mine ? "document.querySelector('video').src='/clean.webm'" : ''}},1500)</script>`);
  }
  if (pathname === '/clean.webm') return { type: 'video/webm', body: file('clean.webm') };
  return { type: 'text/plain', body: 'ok' };
}

const redditPosts = {
  t3_aa: { name: 't3_aa', author: 'me', subreddit_name_prefixed: 'r/teens', title: 'planning on running away', selftext: '', permalink: '/r/teens/comments/aa/x/' },
  t3_bb: { name: 't3_bb', author: 'me', subreddit_name_prefixed: 'r/cats', title: 'my cat', selftext: '', permalink: '/r/cats/comments/bb/x/' },
  t1_cc: { name: 't1_cc', author: 'me', subreddit_name_prefixed: 'r/ask', body: 'men are trash', permalink: '/r/ask/comments/dd/x/cc/' },
};
export function reddit(req) {
  const { pathname, searchParams } = new URL(req.url, 'https://x');
  const listing = (posts, after = null) => ({ type: 'application/json', body: JSON.stringify({ data: { after, children: posts.map((data) => ({ kind: data.name.slice(0, 2), data })) } }) });
  const { t3_aa, t3_bb, t1_cc } = redditPosts;
  if (pathname === '/api/me.json') return { type: 'application/json', body: JSON.stringify(account.reddit ? { kind: 't2', data: { name: account.reddit } } : {}) };
  if (pathname === '/user/myname/submitted.json') return searchParams.get('after') ? listing([t3_bb]) : listing([t3_aa], 't3_aa');
  if (pathname === '/user/myname/comments.json') return listing([t1_cc]);
  if (pathname === '/api/info.json') return listing([redditPosts[searchParams.get('id')]]);
  const act = pathname.match(/^\/del\/(\w+)$/);
  if (act) { log.push(`reddit delete ${act[1]}`); redditPosts[act[1]].author = '[deleted]'; return html(''); }
  const post = Object.values(redditPosts).find((p) => p.permalink === pathname);
  if (post) return html(`<div id="thing_${post.name}"><div class=entry>${post.title ?? post.body}<form class="del-button"><a class="togglebutton" href="#">delete</a><span></span></form></div></div><script>
    document.querySelector('.togglebutton').onclick=(e)=>{e.preventDefault();const s=document.querySelector('.del-button span');s.innerHTML='<a href="#" class=yes>yes</a>';s.firstChild.onclick=(e)=>{e.preventDefault();fetch('/del/${post.name}')}}</script>`);
  return { type: 'text/plain', body: 'ok' };
}
