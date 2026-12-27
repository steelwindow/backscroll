// YouTube has no reposts. The closest thing is what shows on your channel:
// your own videos and Shorts, and the videos in your public playlists.
import { findSpot, makeReport, readTranscript, readVideo, scrollThrough, usernameLike } from '../reader.js';

function parseLinks(text) {
  const found = new Map();
  for (const [, id] of text.matchAll(/(?:youtube\.com\/(?:watch\?(?:[^\s"']*&)?v=|shorts\/)|youtu\.be\/)([\w-]{11})/g)) {
    found.set(id, { id, author: '', kind: 'video', url: `https://www.youtube.com/watch?v=${id}` });
  }
  return [...found.values()];
}

const parsePlaylists = (text) =>
  [...new Set([...text.matchAll(/[?&]list=(PL[\w-]+)/g)].map((m) => m[1]))].map((id) => ({ id }));

const hrefs = (sel) => [...document.querySelectorAll(sel)].map((a) => a.href);
const VIDEO_LINKS = '#contents a[href*="/watch?v="], #contents a[href*="/shorts/"]';

// The account menu, opened with the picture at the top right, shows your @name.
async function account(tab) {
  await tab.goto('https://www.youtube.com/');
  const signedIn = await tab.waitFor(() => {
    const known = window.ytcfg?.get?.('LOGGED_IN');
    return typeof known === 'boolean' ? { known } : null;
  });
  if (!signedIn) return null;
  if (!signedIn.known) return { name: null };
  const picture = await findSpot(tab, '#avatar-btn');
  if (!picture) return null;
  await tab.click(picture);
  const name = await tab.waitFor(() => document.querySelector('ytd-active-account-header-renderer #channel-handle')?.textContent.trim().replace(/^@/, ''), [], 8000);
  return name ? { name } : null;
}

async function list(tab, username, onProgress) {
  const all = new Map();
  const channel = `https://www.youtube.com/@${username}`;
  const sweep = async (url) => {
    await tab.goto(url);
    if (!(await findSpot(tab, VIDEO_LINKS, 6000))) return; // an empty tab is normal
    await scrollThrough(tab, hrefs, [VIDEO_LINKS], parseLinks, (items) => {
      for (const i of items) all.set(i.id, i);
      onProgress([...all.values()]);
    });
  };
  await sweep(`${channel}/videos`);
  await sweep(`${channel}/shorts`);
  await tab.goto(`${channel}/playlists`);
  const lists = '#contents a[href*="list=PL"]';
  if (await findSpot(tab, lists, 6000)) {
    for (const p of await scrollThrough(tab, hrefs, [lists], parsePlaylists, () => {})) {
      await sweep(`https://www.youtube.com/playlist?list=${p.id}`);
    }
  }
  return [...all.values()];
}

// Runs inside the page.
function pageDetails(id) {
  const player = window.ytInitialPlayerResponse;
  const v = player?.videoDetails;
  if (v?.videoId !== id) return null;
  const tracks = player.captions?.playerCaptionsTracklistRenderer?.captionTracks ?? [];
  const track = tracks.find((t) => /^en/.test(t.languageCode)) ?? tracks[0];
  return {
    title: v.title, author: v.author, description: v.shortDescription, keywords: v.keywords ?? [],
    transcriptUrl: track ? new URL(`${track.baseUrl}&fmt=vtt`, location.href).href : null,
    cover: v.thumbnail?.thumbnails?.at(-1)?.url ?? null,
  };
}

async function read(tab, item, ocr) {
  await tab.goto(item.url);
  const details = await tab.waitFor(pageDetails, [item.id]);
  if (!details) throw new Error('The video didn’t load. It may be deleted, private or age-restricted.');
  const report = makeReport();
  report.add('Title', details.title);
  report.add('Description', details.description);
  report.add('Tags', details.keywords.join(', '));
  if (details.transcriptUrl) {
    const before = report.segments.length;
    await readTranscript(tab, details.transcriptUrl, report);
    // YouTube sometimes answers with an empty file instead of an error.
    if (report.segments.length === before && !report.gaps.includes('speech')) report.gaps.push('speech');
  } else report.gaps.push('speech');

  // Never read an advert's words as if they were the video's.
  const noAd = await tab.waitFor(() => !document.querySelector('.ad-showing'), [], 20000);
  if (noAd) await readVideo(tab, ocr, report, '#movie_player video');
  else report.gaps.push('video');
  return { author: details.author, caption: details.title, cover: details.cover, segments: report.segments, gaps: report.gaps };
}

export default {
  id: 'youtube',
  name: 'YouTube',
  note: 'Videos and playlists',
  home: 'https://www.youtube.com',
  noun: 'video',
  headline: 'Check what’s public on your channel',
  intro: 'YouTube has no reposts, so Backscroll checks your own videos and Shorts, plus everything in your public playlists. It reads titles, descriptions, tags, transcripts and words on screen.',
  placeholder: '@yourchannel',
  cleanUsername: usernameLike(/^[\p{L}\p{N}_.·-]{3,30}$/u),
  account,
  list,
  read,
  remove: null,
  removeVerb: 'Remove',
  removedLabel: 'Removed',
  manual: 'Some of these are your own videos and some are in playlists, so Backscroll leaves removing to you. Making a playlist private hides everything in it at once.',
};
