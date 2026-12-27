import { Workspace, Stopped, sleep } from './src/browser.js';
import { icon } from './src/icons.js';
import { NeedsPerson } from './src/reader.js';
import tiktok from './src/platforms/tiktok.js';
import instagram from './src/platforms/instagram.js';
import x from './src/platforms/x.js';
import youtube from './src/platforms/youtube.js';
import reddit from './src/platforms/reddit.js';
import { startOcr } from './src/ocr.js';
import { CATEGORIES, GROUPS, checkLocally, checkWatchWords } from './src/rules.js';
import { CLAUDE, REQUIRED, hasRequired, isCurrent, record } from './src/consent.js';
import { ServerError, checkWithClaude, getPlan } from './src/api.js';

// Each platform has its own menu, because each needs its own process.
const PLATFORMS = [tiktok, instagram, x, youtube, reddit];
const BATCH = 10; // reposts per Claude request

const state = {
  platform: 'tiktok',
  showData: false,
  busy: null, // null | {platform, kind: 'finding' | 'reading' | 'removing'}
  scans: Object.fromEntries(PLATFORMS.map((p) => [p.id, { items: [], notice: '', username: '' }])),
  settings: { key: '', server: 'http://localhost:8787', off: ['language'], watch: '' },
  consent: {}, // see src/consent.js
};
let run = null; // AbortController of whatever is happening now

const $ = (sel) => document.querySelector(sel);
function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k in el && k !== 'list') el[k] = v;
    else el.setAttribute(k, v);
  }
  el.append(...children.flat(Infinity).filter((c) => c != null && c !== false));
  return el;
}
const plural = (n, word) => `${n.toLocaleString()} ${word}${n === 1 ? '' : 's'}`;
const categoryName = (id) => id === 'watch' ? 'Your watch words' : CATEGORIES.find((c) => c.id === id)?.name ?? id;
const claudeOn = () => !!state.settings.key && isCurrent(state.consent.claude);
const enabledCategories = () =>
  CATEGORIES.filter((c) => !state.settings.off.includes(c.id) && (!c.claudeOnly || claudeOn())).map((c) => c.id);

// The words themselves are never saved, only what was flagged.
function save() {
  const scans = Object.fromEntries(Object.entries(state.scans).map(([id, { items, username, partial }]) =>
    [id, { username, partial, items: items.map(({ segments, removing, ...rest }) => rest) }]));
  return chrome.storage.local.set({ settings: state.settings, consent: state.consent, scans });
}

let drawQueued = false;
function draw() {
  // Straight away, because the page itself isn't redrawn while its tab is hidden.
  const working = PLATFORMS.find((p) => p.id === state.busy?.platform);
  document.title = working ? `${headline(working, state.scans[working.id])} | Backscroll` : 'Backscroll';
  if (drawQueued) return;
  drawQueued = true;
  requestAnimationFrame(() => {
    drawQueued = false;
    render();
  });
}

// ---------- jobs ----------

async function job(platform, kind, work) {
  if (state.busy || !hasRequired(state.consent)) return;
  run = new AbortController();
  const { signal } = run;
  const scan = state.scans[platform.id];
  state.busy = { platform: platform.id, kind };
  scan.notice = '';
  draw();
  const workspace = new Workspace(platform.home, signal, () => run?.abort());
  let keepOpen = false;
  try {
    await work(workspace, scan);
  } catch (err) {
    if (workspace.closedByUser) scan.notice = `The ${platform.name} tab was closed, so Backscroll stopped. You can pick up where you left off.`;
    else if (signal.aborted) scan.notice = 'Stopped. You can pick up where you left off.';
    else if (err instanceof NeedsPerson) {
      keepOpen = true;
      scan.notice = `${err.message} Sort that out in the ${platform.name} tab, close it, then continue here.`;
    } else scan.notice = err.message;
  } finally {
    run.abort(); // ends any other workers still going
    if (keepOpen) await workspace.release();
    else await workspace.close();
    for (const item of scan.items) if (item.status === 'reading') item.status = 'waiting';
    state.busy = null;
    run = null;
    await save();
    draw();
  }
}

const find = (platform, username) =>
  job(platform, 'finding', async (workspace, scan) => {
    scan.items = [];
    scan.partial = true; // until the whole list has been found
    const tab = await workspace.openTab();
    const update = (list) => {
      scan.items = list.map(newItem);
      draw();
    };
    update(await platform.list(tab, username, update));
    scan.partial = false;
    if (!scan.items.length) throw new Error(`Found no public ${platform.noun}s for ${username}.`);
    await readAll(platform, workspace, scan, tab);
  });

const resume = (platform) => job(platform, 'reading', (workspace, scan) => readAll(platform, workspace, scan));

const newItem = (link) => ({ ...link, status: 'waiting', findings: [], selected: false });

async function readAll(platform, workspace, scan, spareTab) {
  state.busy.kind = 'reading';
  draw();
  const { settings } = state;
  const categories = enabledCategories();
  let tabs = 1;
  let useClaude = false;
  if (claudeOn()) {
    try {
      const plan = await getPlan(settings);
      tabs = plan.tabs;
      useClaude = plan.left > 0;
      if (!useClaude) scan.notice = 'You’ve used this month’s Claude checks, so this scan uses the basic word check.';
    } catch (err) {
      if (!(err instanceof ServerError)) throw err;
      scan.notice = `${err.message} This scan uses the basic word check instead.`;
    }
  }

  const queue = scan.items.filter((i) => i.status === 'waiting' || i.status === 'failed');
  const ocr = await startOcr();
  const checks = [];
  let batch = [];

  const settle = (item, verdict, checkedBy) => {
    const findings = [...checkWatchWords(item.segments, settings.watch), ...verdict];
    Object.assign(item, { findings, checkedBy, segments: undefined });
    item.status = findings.length ? 'flagged' : item.gaps.length ? 'failed' : 'clear';
    if (item.status === 'failed') item.error = `Nothing flagged, but couldn’t read: ${item.gaps.join(', ')}.`;
    // Posts that criticise something aren't selected; that's for the user to decide.
    item.selected = findings.some((f) => !f.critical);
    save();
    draw();
  };
  const flush = () => {
    const items = batch;
    batch = [];
    if (!items.length) return;
    checks.push(
      checkWithClaude(settings, items, categories).then(
        (results) => items.forEach((item, i) => settle(item, results[i], 'claude')),
        (err) => {
          scan.notice = `${err.message} Some got the basic word check instead.`;
          items.forEach((item) => settle(item, checkLocally(item.segments, categories), 'basic'));
        },
      ),
    );
  };

  const worker = async () => {
    const tab = spareTab ?? (await workspace.openTab());
    spareTab = null;
    let item;
    while ((item = queue.shift())) {
      item.status = 'reading';
      delete item.error;
      draw();
      try {
        Object.assign(item, await platform.read(tab, item, ocr));
      } catch (err) {
        if (err instanceof Stopped || err instanceof NeedsPerson) throw err;
        Object.assign(item, { status: 'failed', error: err.message });
        save();
        draw();
        continue;
      }
      if (!useClaude) settle(item, checkLocally(item.segments, categories), 'basic');
      else if (batch.push(item) >= BATCH) flush();
    }
  };
  try {
    await Promise.all(Array.from({ length: Math.min(tabs, queue.length) }, worker));
  } finally {
    // Reposts already read still get their verdict, even after Stop.
    flush();
    await Promise.all(checks);
    await ocr.stop();
  }
}

const removeAll = (platform, items) =>
  job(platform, 'removing', async (workspace) => {
    const tab = await workspace.openTab();
    let failedInARow = 0;
    for (const item of items) {
      item.removing = true;
      draw();
      try {
        await platform.remove(tab, item);
        item.status = 'removed';
        delete item.error;
        failedInARow = 0;
      } catch (err) {
        if (err instanceof Stopped || err instanceof NeedsPerson) throw err;
        item.error = err.message;
        if (++failedInARow === 3) {
          throw new Error(`Three in a row didn’t work, so Backscroll stopped. Last problem: ${err.message}`);
        }
      } finally {
        delete item.removing;
        await save();
        draw();
      }
      await sleep(1500); // one at a time, at a person's pace
    }
  });

function confirmRemoval(platform, items) {
  const dialog = $('#confirm');
  const what = `${platform.removeVerb} ${items.length === 1 ? `this ${platform.noun}` : plural(items.length, platform.noun)}`;
  dialog.querySelector('h2').textContent = `${what}?`;
  dialog.querySelector('.danger').textContent = what;
  dialog.querySelector('.explain').textContent = platform.removeExplain;
  dialog.querySelector('.caution').textContent = `${platform.name}’s terms don’t allow automated use like this, even on your own account. It could limit or suspend yours. To avoid that risk, use “Open on ${platform.name}” and remove them yourself.`;
  dialog.returnValue = '';
  dialog.onclose = () => dialog.returnValue === 'go' && removeAll(platform, items);
  dialog.showModal();
}

// ---------- screens ----------

/** The dark band at the top of every screen. */
const hero = (...children) => h('header', { className: 'hero' }, children);

/** Five clips being checked: a light passes over them and one turns red. */
let played = false; // only animate once per visit, not on every redraw
const phones = () => {
  const el = h('div', { className: played ? 'phones' : 'phones play', 'aria-hidden': 'true' },
  [1, 2, 3, 4, 5].map((n) => h('div', { className: `phone p${n}` }, h('i'), h('i'), h('i'))), h('div', { className: 'beam' }));
  if (!played) setTimeout(() => { played = true; }, 2000);
  return el;
};


function render() {
  const focused = document.activeElement?.id;
  $('#platforms').replaceChildren(
    ...PLATFORMS.map((p) =>
      h('li', {}, h('button', {
        id: `nav-${p.id}`,
        ...(p.id === state.platform && !state.showData && { 'aria-current': 'page' }),
        onclick: () => { state.platform = p.id; state.showData = false; render(); scrollTo(0, 0); },
      }, icon(p.id), h('span', {}, p.name, h('small', {}, p.note)))),
    ),
  );
  const platform = PLATFORMS.find((p) => p.id === state.platform);
  const scan = state.scans[platform.id];
  const busyHere = state.busy?.platform === platform.id;
  const screen = !hasRequired(state.consent) ? welcome() : state.showData ? yourData() : scan.items.length || busyHere ? results(platform, scan) : setup(platform, scan);
  $('#main').replaceChildren(...screen.filter(Boolean));
  if (focused) document.getElementById(focused)?.focus({ preventScroll: true });
}

// Asked before anything is read. Nothing is ticked for the user, each thing is
// asked separately, and the button stays off until they have ticked them all.
function welcome() {
  const boxes = Object.entries(REQUIRED).map(([id, text]) => {
    const box = h('input', { type: 'checkbox', id: `agree-${id}`, onchange: () => { start.disabled = !boxes.every((b) => b.box.checked); } });
    return { id, text, box };
  });
  const start = h('button', {
    id: 'agree', className: 'primary', disabled: true,
    onclick: () => {
      for (const { id, text } of boxes) state.consent[id] = record(text);
      save();
      render();
      scrollTo(0, 0);
    },
  }, 'Agree and continue');
  const fact = (name, text) => [h('dt', {}, name), h('dd', {}, text)];
  return [
    hero(h('div', {}, h('h1', {}, 'Before Backscroll reads anything'),
      h('p', { className: 'lede' }, 'Backscroll looks through your own public posts and reposts for things you may not want tied to your name. Here is what that involves.')), phones()),
    h('dl', { className: 'facts' },
      fact('What it reads', 'Captions, hashtags, transcripts, and words shown in videos and pictures you’ve posted or reposted. Not messages, saves or likes.'),
      fact('Where it goes', 'Nowhere. Everything is read on this computer, unless you later add a license key and separately agree to the Claude check.'),
      fact('What’s kept', 'Links, captions and what was flagged, in this browser, until you delete them.'),
      fact('Passwords', 'Never asked for. Backscroll uses the accounts you’re already signed in to here.'),
      fact('Cookies', 'None, and no tracking or ads.'),
      fact('The risk', 'Social networks’ terms restrict automated browsing. They could limit or suspend your account.')),
    h('p', {}, 'Read the full ', h('a', { href: 'terms.html', target: '_blank' }, 'terms of use'), ' and ', h('a', { href: 'privacy.html', target: '_blank' }, 'privacy notice'), '.'),
    h('div', { className: 'consent' }, boxes.map(({ box, text }) => h('label', { className: 'check' }, box, h('span', {}, text))),
      h('div', { className: 'actions' }, start),
      h('p', { className: 'fine' }, 'You can change your mind at any time under “Your data”.')),
  ];
}

function yourData() {
  const { consent } = state;
  const when = (r) => new Date(r.at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
  const download = async () => {
    await save();
    const { settings, ...rest } = await chrome.storage.local.get(null);
    const data = { ...rest, settings: { ...settings, key: settings.key && '(hidden)' } };
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    h('a', { href: url, download: 'backscroll-data.json' }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const wipe = async (question) => {
    if (!confirm(question)) return;
    await chrome.storage.local.clear();
    location.reload();
  };
  return [
    hero(h('div', {}, h('h1', {}, 'Your data'),
      h('p', { className: 'lede' }, 'Everything Backscroll knows is in this browser. It sets no cookies.'))),
    h('h2', {}, 'What you agreed to'),
    h('dl', { className: 'facts' }, Object.values(consent).map((r) => [h('dt', {}, when(r)), h('dd', {}, r.text)])),
    h('div', { className: 'actions' },
      consent.claude && h('button', {
        id: 'withdraw-claude', className: 'quiet', disabled: !!state.busy,
        onclick: () => { delete consent.claude; save(); render(); },
      }, 'Stop sending words to Claude'),
      h('button', { id: 'withdraw', className: 'quiet', disabled: !!state.busy, onclick: () => wipe('Withdraw your agreement? This also deletes your results and settings.') }, 'Withdraw everything')),
    h('h2', {}, 'Download or delete'),
    h('div', { className: 'actions' },
      h('button', { id: 'download', className: 'quiet', onclick: download }, 'Download my data'),
      h('button', { id: 'delete', className: 'danger', disabled: !!state.busy, onclick: () => wipe('Delete all your results, settings and agreements? This can’t be undone.') }, 'Delete my data')),
    h('p', {}, h('a', { href: 'terms.html', target: '_blank' }, 'Terms of use'), ' and ', h('a', { href: 'privacy.html', target: '_blank' }, 'privacy notice')),
  ];
}

const PRESETS = [
  { id: 'all', name: 'Everything', ids: CATEGORIES.map((c) => c.id).filter((id) => id !== 'language') },
  { id: 'travel', name: 'Travel and visas', ids: CATEGORIES.filter((c) => c.matters.includes('travel')).map((c) => c.id) },
  { id: 'work', name: 'Jobs and school', ids: CATEGORIES.filter((c) => c.matters.includes('work') && c.id !== 'language').map((c) => c.id) },
  { id: 'none', name: 'Clear all', ids: [] },
];
const sameSet = (a, b) => a.length === b.length && a.every((x) => b.includes(x));
const onlyIn = (ids, preset) => sameSet(ids, PRESETS.find((p) => p.id === preset).ids);
const MATTERS = { travel: 'visas', work: 'jobs' };

function setup(platform, scan) {
  const { settings } = state;
  const username = h('input', { id: 'username', value: scan.username, placeholder: platform.placeholder, autocomplete: 'off', oninput: () => { scan.username = username.value; } });
  const chosen = CATEGORIES.map((c) => c.id).filter((id) => !settings.off.includes(id));
  const categoryCard = (c) => {
    const locked = c.claudeOnly && !claudeOn();
    const box = h('input', {
      type: 'checkbox', id: `cat-${c.id}`, checked: !locked && !settings.off.includes(c.id), disabled: locked,
      onchange: () => {
        settings.off = settings.off.filter((id) => id !== c.id).concat(box.checked ? [] : c.id);
        save();
        draw();
      },
    });
    return h('label', { className: `category${locked ? ' locked' : ''}` }, icon(c.id), h('span', {}, c.name, h('small', {}, locked ? 'Needs a license key' : c.hint)), box);
  };
  const watch = h('input', { id: 'watch', value: settings.watch, autocomplete: 'off', oninput: () => { settings.watch = watch.value; save(); } });
  const links = h('textarea', { id: 'links', placeholder: `${platform.home}/…` });
  const complain = (text) => { scan.notice = text; draw(); };

  const scanLinks = (text) => {
    const found = platform.parseLinks(text);
    if (!found.length) return complain(`No ${platform.name} links in there.`);
    scan.items = found.map(newItem);
    scan.partial = false;
    resume(platform);
  };
  const file = h('input', { type: 'file', id: 'file', accept: '.txt,.json', disabled: !!state.busy, onchange: async () => file.files[0] && scanLinks(await file.files[0].text()) });

  return [
    hero(h('div', {}, h('h1', {}, platform.headline), h('p', { className: 'lede' }, platform.intro)), phones()),
    h('form', {
      className: 'setup',
      onsubmit: (e) => {
        e.preventDefault();
        const name = platform.cleanUsername(username.value);
        if (!name) return complain(`Enter your ${platform.name} name, like ${platform.placeholder}.`);
        scan.username = name;
        find(platform, name);
      },
    },
      h('div', { className: 'scan-box' },
        h('label', {}, `${platform.name} name`, username),
        h('button', { className: 'primary', disabled: !!state.busy || !enabledCategories().length }, `Scan my ${platform.noun}s`)),
      scan.notice && h('p', { className: 'notice', role: 'alert' }, scan.notice),
      h('fieldset', {},
        h('legend', {}, 'Look for'),
        h('div', { className: 'presets' }, PRESETS.map(({ id, name, ids }) => h('button', {
          type: 'button', id: `preset-${id}`, 'aria-pressed': String(sameSet(ids, chosen)),
          onclick: () => { settings.off = CATEGORIES.map((c) => c.id).filter((c) => !ids.includes(c)); save(); draw(); },
        }, name))),
        onlyIn(chosen, 'travel') && h('p', { className: 'fine' }, 'Visa forms can ask for every account you’ve used, including deleted ones. Taking posts down doesn’t change that, so list your accounts truthfully. Leaving one out can count as lying on the form.'),
        GROUPS.map((group) => [
          h('h3', {}, group.name),
          h('div', { className: 'categories' }, group.categories.map(categoryCard)),
        ]),
        h('label', { className: 'watch' }, 'Your own watch words', watch,
          h('small', {}, 'Names, schools, places or slang you don’t want tied to you. Separate them with commas. These never leave this browser.')),
      ),
      h('details', {},
        h('summary', {}, 'Use links instead'),
        h('label', {}, 'Paste links, or anything containing them', links),
        h('div', { className: 'actions' },
          h('button', { type: 'button', className: 'quiet', disabled: !!state.busy, onclick: () => scanLinks(links.value) }, 'Scan these links')),
        h('label', {}, 'Or choose a text or JSON file with links in it', file)),
      h('p', { className: 'fine' }, `Backscroll never asks for your password. It opens a second tab and moves through ${platform.name} there. Chrome shows a “started debugging” bar while it works. ${platform.name}’s terms don’t allow automated browsing, so there is some risk to your account.`),
    ),
  ];
}

function headline(platform, { items }) {
  const busy = state.busy?.platform === platform.id ? state.busy.kind : null;
  const { noun } = platform;
  const count = (...statuses) => items.filter((i) => statuses.includes(i.status)).length;
  const total = plural(items.length, noun);
  if (busy === 'finding') return items.length ? `Found ${total} so far` : `Finding your ${noun}s`;
  if (busy === 'reading') return `Read ${(items.length - count('waiting', 'reading')).toLocaleString()} of ${total}`;
  if (busy === 'removing') return `Taking ${noun}s down`;
  if (count('waiting')) return `Paused with ${count('waiting').toLocaleString()} left to read`;
  if (count('flagged')) return `${plural(count('flagged'), noun)} to look at`;
  if (count('removed')) return 'All sorted';
  if (count('failed') === items.length) return `Couldn’t read your ${noun}s`;
  return count('failed') ? 'Nothing flagged in what could be read' : 'Nothing flagged';
}

function results(platform, scan) {
  const { items } = scan;
  const busy = state.busy?.platform === platform.id ? state.busy.kind : null;
  const { noun, removeVerb } = platform;
  const by = (s) => items.filter((i) => i.status === s);
  const flagged = by('flagged');
  const failed = by('failed');
  const listed = items.filter((i) => ['flagged', 'removed', 'kept'].includes(i.status));
  const chosen = flagged.filter((i) => i.selected);
  const left = by('waiting').length;
  const done = items.length - left - by('reading').length;

  const title = headline(platform, scan);
  const jump = (item) => document.getElementById(`r-${item.id}`)?.scrollIntoView({ behavior: 'smooth' });
  const names = { waiting: 'Not read yet', reading: 'Reading', clear: 'Nothing flagged', flagged: 'Flagged', failed: 'Not fully read', removed: platform.removedLabel, kept: 'Kept' };

  return [
    hero(h('div', {},
    h('h1', { 'aria-live': 'polite' }, title),
    busy && h('p', { className: 'lede' }, `Backscroll is working in the ${platform.name} tab next to this one. Leave both open. You can use other tabs in the meantime.`),
    busy === 'reading' && h('progress', { max: items.length, value: done, 'aria-label': 'Reading' }),
    scan.notice && h('p', { className: 'notice', role: 'alert' }, scan.notice),
    scan.partial && !busy && h('p', { className: 'notice' }, `Backscroll stopped before it had found all your ${noun}s, so this list isn’t complete. Start over to get the rest.`),
    h('div', { className: 'reel' }, items.map((item) =>
      h(item.status === 'flagged' ? 'button' : 'span', {
        className: `tile ${item.status}`, title: `${nameOf(item)}: ${names[item.status]}`, onclick: () => jump(item),
        ...(item.status === 'flagged' && { id: `tile-${item.id}`, 'aria-label': `Go to flagged ${noun}, ${nameOf(item)}` }),
      }))),
    h('ul', { className: 'key' }, Object.entries(names).filter(([s]) => by(s).length).map(([s, name]) =>
      h('li', {}, h('span', { className: `tile ${s}` }), `${name} ${by(s).length.toLocaleString()}`))),
    h('div', { className: 'actions' },
      busy && h('button', { id: 'stop', className: 'quiet', onclick: () => run?.abort() }, 'Stop'),
      !state.busy && left > 0 && h('button', { id: 'continue', className: 'primary', onclick: () => resume(platform) }, 'Continue'),
      !state.busy && !left && failed.length > 0 && h('button', { id: 'retry', className: 'quiet', onclick: () => resume(platform) }, `Try ${failed.length.toLocaleString()} unread again`),
      !busy && h('button', { id: 'restart', className: 'quiet', onclick: () => { scan.items = []; scan.notice = ''; scan.partial = false; save(); draw(); } }, 'Start over')))),
    flagged.length > 0 && breakdown(flagged),
    listed.some((i) => i.checkedBy === 'basic') && h('p', { className: 'fine' }, 'The basic check matches words, so expect some false alarms and some misses. The Claude check, which comes with a license key, reads for meaning.'),
    flagged.length > 0 && h('div', { className: 'toolbar' },
      h('span', { className: 'status' }, platform.remove ? `${chosen.length} of ${flagged.length} flagged selected` : `${flagged.length} flagged`),
      platform.remove
        ? h('button', { id: 'remove-all', className: 'danger', disabled: !!state.busy || !chosen.length, onclick: () => confirmRemoval(platform, chosen) },
            chosen.length === flagged.length ? `${removeVerb} all ${flagged.length}` : `${removeVerb} ${chosen.length} selected`)
        : h('p', { className: 'fine' }, platform.manual)),
    listed.length > 0 && h('div', {}, listed.map((item) => card(platform, item))),
    failed.length > 0 && !busy && h('details', { className: 'unread', open: !flagged.length },
      h('summary', {}, `${plural(failed.length, noun)} couldn’t be fully read`),
      h('ul', {}, failed.map((i) => h('li', {}, h('a', { href: i.url, target: '_blank' }, i.url), ` ${i.error}`)))),
  ];
}

function breakdown(flagged) {
  const counts = [...CATEGORIES.map((c) => c.id), 'watch']
    .map((id) => [id, flagged.filter((i) => i.findings.some((f) => f.category === id)).length])
    .filter(([, n]) => n)
    .sort((a, b) => b[1] - a[1]);
  return h('section', { className: 'breakdown' },
    h('h2', {}, 'What came up'),
    h('ul', {}, counts.map(([id, n]) => {
      const bar = h('span', { className: 'bar' });
      bar.style.width = `${(n / counts[0][1]) * 100}%`;
      return h('li', {}, icon(id), h('span', {}, categoryName(id)), h('span', { className: 'track' }, bar), h('b', {}, n.toLocaleString()));
    })));
}

const nameOf = (item) => !item.author ? 'Unknown author' : /^r\/| /.test(item.author) ? item.author : `@${item.author}`;

function mattersFor(id) {
  const who = CATEGORIES.find((c) => c.id === id)?.matters ?? [];
  return who.length > 0 && h('small', {}, `Can matter for ${who.map((w) => MATTERS[w]).join(' and ')}`);
}

function card(platform, item) {
  const busy = !!state.busy;
  const active = item.status === 'flagged';
  const box = h('input', { type: 'checkbox', id: `pick-${item.id}`, checked: active && item.selected, disabled: !active || busy, 'aria-label': `Select ${platform.noun}, ${nameOf(item)}`, onchange: () => { item.selected = box.checked; save(); draw(); } });
  const cover = h(item.cover ? 'img' : 'div', { className: 'cover', ...(item.cover && { src: item.cover, alt: '', loading: 'lazy', onerror: () => cover.removeAttribute('src') }) });
  const set = (status) => () => { item.status = status; save(); draw(); };
  return h('article', { id: `r-${item.id}`, className: `repost${active ? '' : ' done'}` },
    platform.remove ? box : h('span'), cover,
    h('div', {},
      h('h3', {}, nameOf(item)),
      h('p', { className: 'caption' }, item.caption || 'No caption'),
      h('ul', { className: 'findings' }, item.findings.map((f) =>
        h('li', {}, icon(f.category), h('span', {}, h('strong', {}, categoryName(f.category)), ` ${f.where.toLowerCase()}: `, h('q', {}, f.quote),
          f.critical && ' This may be criticising it, not supporting it.', mattersFor(f.category))))),
      item.findings.some((f) => f.category === 'runaway' || f.category === 'toxic') && active &&
        h('p', { className: 'fine' }, 'If any of this is about how things are for you right now, it’s worth telling someone you trust.'),
      item.gaps?.length > 0 && h('p', { className: 'fine' }, `Couldn’t read: ${item.gaps.join(', ')}.`),
      item.error && active && h('p', { className: 'status' }, item.error)),
    h('div', { className: 'side' },
      h('a', { id: `open-${item.id}`, className: 'quiet small', href: item.url, target: '_blank' }, `Open on ${platform.name}`),
      item.removing ? h('span', { className: 'status' }, 'Working…')
      : active ? [
          platform.remove
            ? h('button', { id: `remove-${item.id}`, className: 'quiet small', disabled: busy, onclick: () => confirmRemoval(platform, [item]) }, platform.removeVerb)
            : h('button', { id: `remove-${item.id}`, className: 'quiet small', onclick: set('removed') }, 'I removed it'),
          h('button', { id: `keep-${item.id}`, className: 'quiet small', disabled: busy, onclick: set('kept') }, 'Keep'),
        ]
      : item.status === 'kept' ? h('button', { id: `unkeep-${item.id}`, className: 'quiet small', disabled: busy, onclick: set('flagged') }, 'Undo keep')
      : h('span', { className: 'status' }, platform.removedLabel)));
}

// ---------- settings ----------

$('#open-settings').onclick = () => {
  const form = $('#settings form');
  form.key.value = state.settings.key;
  form.server.value = state.settings.server;
  form.claude.checked = isCurrent(state.consent.claude);
  form.querySelector('.check span').textContent = CLAUDE;
  form.querySelector('.form-error').textContent = '';
  $('#settings').showModal();
};
$('#settings form').onsubmit = async (e) => {
  if (e.submitter?.value !== 'save') return;
  e.preventDefault();
  const form = e.target;
  const next = { ...state.settings, key: form.key.value.trim(), server: form.server.value.trim() };
  const complain = (text) => { form.querySelector('.form-error').textContent = text; };
  if (next.key) {
    if (!/^(https:\/\/|http:\/\/(localhost|127\.0\.0\.1)(:|\/|$))/.test(next.server)) return complain('The server address has to start with https://');
    if (!form.claude.checked) return complain('The Claude check only works if you agree to the words being sent. Tick the box, or cancel to keep everything on this computer.');
    try {
      await getPlan(next);
    } catch (err) {
      return complain(err.message);
    }
  }
  if (next.key && form.claude.checked) {
    if (!isCurrent(state.consent.claude)) state.consent.claude = record(CLAUDE);
  } else delete state.consent.claude;
  state.settings = next;
  await save();
  $('#settings').close();
  draw();
};

$('#open-data').onclick = () => {
  state.showData = true;
  render();
  scrollTo(0, 0);
};

const saved = await chrome.storage.local.get(['settings', 'consent', 'scans']);
Object.assign(state.consent, saved.consent);
Object.assign(state.settings, saved.settings);
for (const [id, scan] of Object.entries(saved.scans ?? {})) {
  // Anything mid-read when the page closed starts again.
  scan.items = scan.items.map((i) => (i.status === 'reading' ? { ...i, status: 'waiting' } : i));
  Object.assign(state.scans[id], scan);
}
render();
for (const [id, name] of [['open-settings', 'key'], ['open-data', 'data']]) document.getElementById(id).prepend(icon(name));

// Closing this tab mid-scan would end the scan, so Chrome asks first.
addEventListener('beforeunload', (event) => state.busy && event.preventDefault());
