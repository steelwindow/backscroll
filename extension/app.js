import { Workspace, Stopped, closeLeftovers, sleep } from './src/browser.js';
import { SERVER, contact, fillFooter } from './src/business.js';
import { icon } from './src/icons.js';
import { NeedsPerson, checkAccount, thumbnail } from './src/reader.js';
import tiktok from './src/platforms/tiktok.js';
import instagram from './src/platforms/instagram.js';
import x from './src/platforms/x.js';
import youtube from './src/platforms/youtube.js';
import reddit from './src/platforms/reddit.js';
import { startOcr } from './src/ocr.js';
import { CATEGORIES, GROUPS, checkLocally, checkWatchWords } from './src/rules.js';
import { AGES, CLAUDE, PARENT, REQUIRED, SENT, hasRequired, isAdult, isCurrent, record } from './src/consent.js';
import { sentBy } from './src/sent.js';
import { ServerError, askRefund, cancelScan, checkWithClaude, deleteAccount, enter, getAccount, openScan, signOut } from './src/api.js';
import { START, TOPICS } from './src/support.js';
import { ERASED } from './src/wording.js';

// Each platform has its own menu, because each needs its own process.
const PLATFORMS = [tiktok, instagram, x, youtube, reddit];
// How far the AI looks. Each step costs one more check. Fewer posts per request
// means more attention for each.
const DEPTHS = [
  { name: 'Word match', about: 'Finds words and phrases. Some false alarms.' },
  { name: 'Quick', batch: 10, about: 'An AI reads for meaning.' },
  { name: 'Careful', batch: 5, about: 'The AI takes longer and catches hints.' },
  { name: 'Deep', batch: 3, about: 'Thinks hardest, for irony and coded phrases.' },
];
const PRICE = {
  monthly: ['US$5 a month', '4 AI checks. Covers 31 days. Doesn’t renew by itself.'],
  lifetime: ['US$20 once', '20 AI checks in all, to use whenever you like. Everything else for as long as Backscroll runs.'],
};
// Checkout pages. Empty means that plan can't be bought yet, and the app says so.
const BUY = { monthly: '', lifetime: '', credits: '' };

const state = {
  platform: 'tiktok',
  view: 'scan', // scan | sent | help | account | data
  account: null, // what the server last said, see src/api.js
  signIn: { mode: 'signup', email: '', problem: '' }, // signup | signin | reset | code
  picking: false, // the list of things to look for is open
  help: { path: [], problem: '' }, // topics opened so far
  sent: { items: [], checked: 0, name: '', notice: '' },
  busy: null, // null | {platform, kind: 'finding' | 'reading' | 'removing'}
  scans: Object.fromEntries(PLATFORMS.map((p) => [p.id, { items: [], notice: '', username: '' }])),
  settings: { token: '', server: SERVER, depth: 0, off: ['language'], watch: '', cookieNotice: true },
  consent: {}, // see src/consent.js
};
let run = null; // AbortController of whatever is happening now

const $ = (sel) => document.querySelector(sel);
function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    // Never let a stored value turn into a javascript:/data: link. Relative
    // links (policy pages) and the blob: export link stay allowed.
    if (k === 'href' && typeof v === 'string') {
      const scheme = v.trim().match(/^([a-z][a-z0-9+.-]*):/i);
      if (scheme && !/^(https?|mailto|blob)$/i.test(scheme[1])) continue;
    }
    if (k in el && k !== 'list') el[k] = v;
    else el.setAttribute(k, v);
  }
  el.append(...children.flat(Infinity).filter((c) => c != null && c !== false));
  return el;
}
const plural = (n, word) => `${n.toLocaleString()} ${word}${n === 1 ? '' : 's'}`;
const categoryName = (id) => id === 'watch' ? 'Your watch words' : CATEGORIES.find((c) => c.id === id)?.name ?? id;
const depth = () => (isAdult(state.consent) ? state.settings.depth : 0); // under 18, nothing leaves the computer
const claudeOn = () => depth() > 0 && isCurrent(state.consent.claude);
const enabledCategories = () =>
  CATEGORIES.filter((c) => !state.settings.off.includes(c.id) && (!c.claudeOnly || claudeOn())).map((c) => c.id);

// The words themselves are never saved, only what was flagged.
function save() {
  const scans = Object.fromEntries(Object.entries(state.scans).map(([id, { items, username, partial, auto, ai }]) =>
    [id, { username, partial, auto, ai, items: items.map(({ segments, removing, ...rest }) => rest) }]));
  return chrome.storage.local.set({ settings: state.settings, consent: state.consent, scans, sent: { ...state.sent, name: '', notice: '' } });
}

let drawQueued = false;
function draw() {
  // Straight away, because the page itself isn't redrawn while its tab is hidden.
  const working = PLATFORMS.find((p) => p.id === state.busy?.platform);
  document.title = working ? `${headline(working, state.scans[working.id])} | Backscroll` : state.busy ? 'Checking what you wrote | Backscroll' : 'Backscroll';
  if (drawQueued) return;
  drawQueued = true;
  requestAnimationFrame(() => {
    drawQueued = false;
    render();
  });
}

// ---------- jobs ----------

async function job(platform, kind, work) {
  if (state.busy || !hasRequired(state.consent) || !state.settings.token) return;
  run = new AbortController();
  const { signal } = run;
  const scan = state.scans[platform.id];
  state.busy = { platform: platform.id, kind };
  scan.notice = '';
  draw();
  const workspace = new Workspace(platform.home, signal, () => run?.abort());
  let keepOpen = false;
  let finished = false;
  try {
    await work(workspace, scan);
    finished = true;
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
  return finished;
}

/** Opens a tab, and goes no further unless it's signed in as the account being scanned. */
async function openOwn(platform, workspace, username) {
  const tab = await workspace.openTab();
  checkAccount(platform.name, await platform.account(tab), username);
  return tab;
}

const find = async (platform, username) => {
  const finished = await job(platform, 'finding', async (workspace, scan) => {
    scan.items = [];
    scan.ai = null; // a new scan is a new check
    scan.partial = true; // until the whole list has been found
    const tab = await openOwn(platform, workspace, username);
    const update = (list) => {
      scan.items = list.map(newItem);
      draw();
    };
    update(await platform.list(tab, username, update));
    scan.partial = false;
    await save(); // so closing the app now doesn't lose the list
    if (!scan.items.length) throw new Error(`Found no public ${platform.noun}s for ${username}.`);
    await readAll(platform, workspace, scan, tab);
  });
  if (finished) await autoRemove(platform);
};

const resume = async (platform) => {
  if (await job(platform, 'reading', async (workspace, scan) =>
    readAll(platform, workspace, scan, await openOwn(platform, workspace, scan.username)))) await autoRemove(platform);
};

/** Pro, and only if it was ticked before the scan. A stopped or broken scan never gets here. */
async function autoRemove(platform) {
  const scan = state.scans[platform.id];
  const items = scan.items.filter((i) => i.status === 'flagged' && i.selected);
  if (!scan.auto || !items.length) return;
  scan.auto = false; // once per scan
  if (await hasPro('removeAll', ...removeAllPitch(platform))) await removeAll(platform, items);
}
const removeAllPitch = (platform) => [`${platform.removeVerb} all is part of Pro`,
  `Pro takes ${platform.noun}s down for you, one after another. For free, you can still take them down one at a time.`];

const newItem = (link) => ({ ...link, status: 'waiting', findings: [], selected: false });

async function readAll(platform, workspace, scan, spareTab) {
  state.busy.kind = 'reading';
  draw();
  const { settings } = state;
  const categories = enabledCategories();
  let tabs = 1;
  try {
    await refreshAccount();
    tabs = state.account.tabs;
    // Paid for once per scan. Carrying on with a stopped one costs nothing more.
    if (scan.ai === null && claudeOn()) {
      const { scan: id, maxPosts } = await openScan(settings, depth());
      scan.ai = { id, left: maxPosts, depth: depth(), asked: 0 };
      await save();
    }
  } catch (err) {
    if (!(err instanceof ServerError)) throw err;
    scan.notice = `${err.message} This scan used word match instead, which is free.`;
  }
  const { ai } = scan;
  const useClaude = claudeOn() && ai;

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
    if (item.status !== 'flagged') Object.assign(item, { caption: undefined, cover: undefined }); // not needed any more
    else if (item.cover) {
      checks.push(thumbnail(item.cover).then((small) => { item.cover = small; draw(); return save(); }, () => {})); // the link still works for now
    }
    save();
    draw();
  };
  const flush = () => {
    const items = batch;
    batch = [];
    if (!items.length) return;
    checks.push(
      checkWithClaude(settings, ai.id, items, categories).then(
        (results) => {
          ai.asked += items.length;
          items.forEach((item, i) => settle(item, results[i], 'claude'));
        },
        (err) => {
          if (err.status === 502) ai.left += items.length;
          scan.notice = `${err.message} Those got word match instead.`;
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
      if (!useClaude || ai.left < 1) {
        if (useClaude) scan.notice = `One check covers ${state.account.maxPosts.toLocaleString()} posts. The rest got word match, which is free.`;
        settle(item, checkLocally(item.segments, categories), 'basic');
        continue;
      }
      ai.left--;
      if (batch.push(item) >= DEPTHS[ai.depth].batch) flush();
    }
  };
  try {
    await Promise.all(Array.from({ length: Math.min(tabs, queue.length) }, worker));
  } finally {
    // Reposts already read still get their verdict, even after Stop.
    flush();
    await Promise.all(checks);
    await ocr.stop();
    if (ai && !ai.asked) {
      // The AI never got to look at anything, so the check goes back.
      const { returned } = await cancelScan(settings, ai.id).catch(() => ({}));
      if (returned) scan.ai = null;
    }
    await refreshAccount().catch(() => {});
  }
}

const removeAll = (platform, items) =>
  job(platform, 'removing', async (workspace, scan) => {
    const tab = await workspace.openTab();
    let failedInARow = 0;
    for (const item of items) {
      item.removing = true;
      draw();
      try {
        await platform.remove(tab, item, platform.cleanUsername(scan.username));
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

/** choices: [{label, items}]. With more than one, the person picks which. */
function confirmRemoval(platform, choices) {
  const dialog = $('#confirm');
  let { items } = choices[0];
  const name = () => {
    const what = `${platform.removeVerb} ${items.length === 1 ? `this ${platform.noun}` : plural(items.length, platform.noun)}`;
    dialog.querySelector('h2').textContent = `${what}?`;
    dialog.querySelector('.danger').textContent = what;
  };
  name();
  dialog.querySelector('.choices').replaceChildren(...(choices.length < 2 ? [] : choices.map((c, i) =>
    h('label', { className: 'check' }, h('input', { type: 'radio', name: 'which', checked: !i, onchange: () => { items = c.items; name(); } }), h('span', {}, c.label)))));
  dialog.querySelector('.erased').textContent = ERASED;
  dialog.querySelector('.explain').textContent = platform.removeExplain;
  dialog.querySelector('.caution').textContent = `${platform.name}’s terms don’t allow automated use like this, even on your own account. It could limit or suspend yours. To avoid that risk, use “Open on ${platform.name}” and remove them yourself.`;
  dialog.returnValue = '';
  dialog.onclose = () => dialog.returnValue === 'go' && removeAll(platform, items);
  dialog.showModal();
}

/** Taking everything down in one go is what Pro is for. One at a time is free. */
async function unrepostAll(platform, scan) {
  const allowed = await hasPro('removeAll', ...removeAllPitch(platform));
  if (!allowed || state.busy) return;
  const flagged = scan.items.filter((i) => i.status === 'flagged');
  const chosen = flagged.filter((i) => i.selected);
  const every = platform.canRemoveEvery ? scan.items.filter((i) => !['removed', 'kept'].includes(i.status)) : [];
  const choices = [
    { label: `The ${chosen.length.toLocaleString()} selected`, items: chosen },
    { label: `All ${flagged.length.toLocaleString()} flagged, including any that may be criticising something`, items: flagged },
    { label: `Every ${platform.noun} in this scan, ${every.length.toLocaleString()} in all, even with nothing flagged. Ones you kept stay.`, items: every },
  ].filter((c, i, all) => c.items.length && !all.slice(0, i).some((b) => b.items.length === c.items.length));
  if (choices.length) confirmRemoval(platform, choices);
}

/** True if anything changed, so the page isn't redrawn under someone who's typing. */
async function refreshAccount() {
  try {
    const before = JSON.stringify(state.account);
    state.account = await getAccount(state.settings);
    return JSON.stringify(state.account) !== before;
  } catch (err) {
    if (err.status === 401) await leave(err.message);
    throw err;
  }
}

/** Back to the sign-in screen. Results stay in this browser. */
async function leave(problem = '') {
  state.settings.token = '';
  state.account = null;
  state.view = 'scan';
  state.signIn = { mode: 'signin', email: '', problem };
  await save();
  draw();
}

/** Asks the server whether this account covers a feature, and shows the prices if not. */
async function hasPro(feature, title, explain) {
  try {
    await refreshAccount();
    if (state.account[feature]) return true;
    return showPro(title, explain);
  } catch (err) {
    if (!(err instanceof ServerError)) throw err;
    return state.settings.token ? showPro(title, explain, err.message) : false;
  }
}

const PRO_INCLUDES = 'Pro includes a set number of AI checks (18 and over only), taking everything down in one go, checking your comments and DMs, and reading up to six posts at once.';
const prices = () => Object.entries(PRICE).map(([plan, [price, small]]) =>
  h('li', {}, h('b', {}, price), h('small', {}, small), BUY[plan] && h('a', { href: BUY[plan], target: '_blank' }, 'Buy')));

function showPro(title, explain, problem = '') {
  const dialog = $('#pro');
  const buy = BUY.monthly || BUY.lifetime;
  dialog.querySelector('h2').textContent = title;
  dialog.querySelector('.form-error').textContent = problem;
  dialog.querySelector('.explain').textContent = `${explain} ${PRO_INCLUDES}`;
  dialog.querySelector('.prices').replaceChildren(...prices());
  dialog.querySelector('.fine').textContent = buy ? `Those are the full prices. ${isAdult(state.consent) ? '' : 'Ask your parent or guardian to buy it. '}Pay with the same email as your account.` : 'Pro isn’t on sale yet.';
  dialog.returnValue = '';
  dialog.onclose = () => dialog.returnValue === 'account' && go('account');
  dialog.showModal();
}

// ---------- comments and messages ----------

async function checkSent(files) {
  const { sent, settings } = state;
  if (state.busy || !files.length || !isCurrent(state.consent.sent)) return;
  if (!(await hasPro('sent', 'Comments and DMs are part of Pro', '')) || state.busy) return;
  run = new AbortController();
  const { signal } = run;
  state.busy = { platform: 'sent', kind: 'reading' };
  Object.assign(sent, { items: [], checked: 0, notice: '' });
  draw();
  try {
    const wrote = await sentBy([...files], sent.name.trim());
    const categories = enabledCategories();
    for (const { text, ...rest } of wrote) {
      if (signal.aborted) {
        sent.notice = `Stopped after ${sent.checked.toLocaleString()} of ${wrote.length.toLocaleString()}.`;
        break;
      }
      const words = [{ where: rest.kind[0].toUpperCase() + rest.kind.slice(1), text }];
      const findings = [...checkWatchWords(words, settings.watch), ...checkLocally(words, categories)];
      if (findings.length) sent.items.push({ ...rest, text: text.slice(0, 280), id: `s${sent.checked}`, status: 'flagged', findings });
      if (++sent.checked % 200 === 0) {
        draw();
        await sleep(0);
      }
    }
    if (!sent.checked) sent.notice = 'Those files hold no comments or messages written by you.';
  } catch (err) {
    sent.notice = err.message;
  } finally {
    state.busy = null;
    run = null;
    await save();
    draw();
  }
}

// How to delete so that it's gone for the other person too. Checked December 2026.
const FOR_EVERYONE = {
  TikTok: 'Hold the message and choose “Delete for everyone”, not “Delete for me”. TikTok reportedly only offers that for a few minutes after sending, so older ones may be stuck.',
  Instagram: 'Hold the message and choose “Unsend”, which removes it for everyone. Deleting the whole chat only clears your own copy.',
  X: 'X says deleting a direct message only removes your own copy. If yours offers to delete it for everyone, choose that.',
};
const DOWNLOADS = [
  ['TikTok', 'Settings and privacy, Account, Download your data. Choose JSON.'],
  ['Instagram', 'Accounts Center, Your information and permissions, Export your information. Choose comments and messages, and JSON.'],
  ['X', 'Settings, Your account, Download an archive of your data. Includes replies and your own posts.'],
  ['YouTube', 'takeout.google.com, YouTube, then comments. YouTube has no private messages.'],
  ['Reddit', 'Comments are already part of the Reddit scan. Chats aren’t covered yet.'],
];

function sentScreen() {
  const { sent, busy, consent } = state;
  const checking = busy?.platform === 'sent';
  const agreed = isCurrent(consent.sent);
  const flagged = sent.items.filter((i) => i.status === 'flagged');
  const agree = h('input', { type: 'checkbox', id: 'agree-sent', checked: agreed, disabled: !!busy, onchange: () => {
    if (agree.checked) consent.sent = record(SENT);
    else delete consent.sent;
    save();
    draw();
  } });
  const name = h('input', { id: 'sent-name', value: sent.name, autocomplete: 'off', oninput: () => { sent.name = name.value; } });
  const file = h('input', { type: 'file', id: 'sent-files', multiple: true, accept: '.zip,.json,.js,.csv', disabled: !agreed || !!busy, onchange: () => checkSent(file.files) });
  const done = sent.checked > 0;
  return [
    hero(h('div', {},
      done || checking ? h('h1', { className: 'count', 'aria-live': 'polite' }, bigNumber(checking ? `Checked ${sent.checked.toLocaleString()} so far`
        : flagged.length ? `${flagged.length.toLocaleString()} to look at` : sent.items.length ? 'All sorted' : 'Nothing flagged')) : title('Check your comments', 'and DMs'),
      h('p', { className: 'lede' }, done ? `${sent.checked.toLocaleString()} comments, messages and posts that you wrote were checked on this computer.`
        : 'Each site will give you a copy of everything you’ve written there. Backscroll checks your side of it, on this computer. What other people sent you is skipped.'),
      sent.notice && h('p', { className: 'notice', role: 'alert' }, sent.notice),
      h('div', { className: 'actions' },
        checking && h('button', { id: 'sent-stop', className: 'quiet', onclick: () => run?.abort() }, 'Stop'),
        done && !busy && h('button', { id: 'sent-restart', className: 'quiet', onclick: () => { Object.assign(sent, { items: [], checked: 0, notice: '' }); save(); draw(); } }, 'Start over')))),
    h('p', { className: 'caution', id: 'erased' }, `${ERASED} Some apps won’t let you delete a message after a certain time, or at all, and “Delete for me” leaves it in the other person’s chat.`),
    !done && !checking && h('section', { className: 'setup' },
      h('h2', {}, 'Get your copy'),
      h('dl', { className: 'facts' }, DOWNLOADS.map(([site, how]) => [h('dt', {}, site), h('dd', {}, how)])),
      h('p', { className: 'fine' }, 'It can take the site a few days to prepare. Menus change, so search the site’s help for “download your data” if yours looks different.'),
      h('h2', {}, 'Choose the file'),
      !state.account?.sent ? h('div', { className: 'consent', id: 'sent-pro' },
        h('p', {}, 'Checking your comments and DMs is part of Pro.'),
        h('ul', { className: 'prices' }, prices()),
        h('div', { className: 'actions' }, h('button', { id: 'sent-buy', className: 'primary', onclick: () => showPro('Comments and DMs are part of Pro', '') }, 'See what’s in Pro')))
      : [
      h('div', { className: 'consent' }, h('label', { className: 'check' }, agree, h('span', {}, SENT))),
      h('p', { className: 'fine' }, 'Checking starts as soon as you choose, so set what to look for below first.'),
      h('label', {}, 'The zip file, or the files inside it', file),
      h('label', {}, 'Your name in your chats (only if you’re asked for it)', name),
      lookFor()]),
    sent.items.map(sentCard),
  ];
}

function sentCard(item) {
  const active = item.status === 'flagged';
  const set = (status) => () => { item.status = status; save(); draw(); };
  const button = (label, status) => h('button', { id: `${status}-${item.id}`, className: 'quiet small', disabled: !!state.busy, onclick: set(status) }, label);
  const where = { message: `Message in your ${item.service} chat with ${item.chat}`, comment: `${item.service} comment${item.chat && ` to ${item.chat}`}`, post: `${item.service} post` }[item.kind];
  const labels = { removed: item.kind === 'message' ? 'Deleted for everyone' : 'Deleted', mine: 'Others can still see it', kept: 'Kept' };
  return h('article', { className: `repost wrote${active ? '' : ' done'}` },
    h('div', {},
      h('h3', {}, where),
      item.at && h('p', { className: 'fine' }, new Date(item.at).toLocaleDateString([], { dateStyle: 'long' })),
      h('p', { className: 'caption' }, item.text),
      findingsList(item),
      active && h('p', { className: 'fine' }, item.kind === 'message' ? FOR_EVERYONE[item.service] : 'Deleting this takes it down for everyone, not just you.')),
    h('div', { className: 'side' },
      item.url && h('a', { id: `open-${item.id}`, className: 'quiet small', href: item.url, target: '_blank' }, `Open on ${item.service}`),
      active ? [
        button(item.kind === 'message' ? 'Deleted for everyone' : 'I deleted it', 'removed'),
        item.kind === 'message' && button('Could only delete mine', 'mine'),
        button('Keep', 'kept'),
      ] : [h('span', { className: 'status' }, labels[item.status]), button('Undo', 'flagged')]));
}

// ---------- screens ----------

/** The yellow band at the top of every screen. */
const hero = (...children) => h('header', { className: 'hero' }, children);
/** A headline whose second part is as big as it can be. */
const title = (small, big) => h('h1', { className: big.length > 8 ? 'long' : '' }, h('span', {}, small), ' ', h('b', {}, big));

/** A feed hanging from the top of the page. The red post drops out of it. */
let played = false; // only animate once per visit, not on every redraw
const feed = () => {
  const el = h('div', { className: played ? 'feed' : 'feed play', 'aria-hidden': 'true' }, h('i'), h('i'), h('i', { className: 'found' }), h('i'));
  if (!played) setTimeout(() => { played = true; }, 1500);
  return el;
};

function go(view) {
  state.view = view;
  if (view === 'help') state.help = { path: [], problem: '' };
  render();
  scrollTo(0, 0);
  if (['account', 'scan'].includes(view) && state.settings.token) refreshAccount().then((changed) => changed && draw(), () => {});
}

function render() {
  const { id: focused, selectionStart, selectionEnd } = document.activeElement ?? {};
  $('#platforms').replaceChildren(
    ...PLATFORMS.map((p) =>
      h('li', {}, h('button', {
        id: `nav-${p.id}`,
        ...(p.id === state.platform && state.view === 'scan' && { 'aria-current': 'page' }),
        onclick: () => { state.platform = p.id; go('scan'); },
      }, p.name)),
    ),
    h('li', {}, h('button', {
      id: 'nav-sent',
      ...(state.view === 'sent' && { 'aria-current': 'page' }),
      onclick: () => go('sent'),
    }, 'Comments and DMs')),
  );
  const platform = PLATFORMS.find((p) => p.id === state.platform);
  const scan = state.scans[platform.id];
  const busyHere = state.busy?.platform === platform.id;
  const agreed = hasRequired(state.consent);
  const screens = { sent: sentScreen, help: helpScreen, account: accountScreen, data: yourData, scan: () => (scan.items.length || busyHere ? results(platform, scan) : setup(platform, scan)) };
  const screen = !agreed ? welcome() : state.settings.token || ['help', 'data'].includes(state.view) ? screens[state.view]() : signInScreen();
  for (const id of ['help', 'account', 'data']) {
    const button = $(`#nav-${id}`);
    button.disabled = !agreed;
    if (agreed && state.view === id) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  }
  $('#main').replaceChildren(...screen.flat().filter(Boolean));
  const again = focused && document.getElementById(focused);
  if (again) {
    again.focus({ preventScroll: true });
    if (selectionStart != null) again.setSelectionRange(selectionStart, selectionEnd); // keeps the cursor in place
  }
}

// Asked before anything is read. Nothing is ticked for the user, each thing is
// asked separately, and the button stays off until they have ticked them all.
function welcome() {
  let age = '';
  const parent = h('input', { type: 'checkbox', id: 'agree-parent', onchange: () => ready() });
  const parentRow = h('label', { className: 'check', hidden: true }, parent, h('span', {}, PARENT));
  const tooYoung = h('p', { className: 'notice', hidden: true, role: 'alert' }, 'Backscroll isn’t for anyone under 13, so it stops here. Nothing was saved. The social networks it checks aren’t for under-13s either.');
  const ready = () => { start.disabled = !(age === 'adult' || (age === 'teen' && parent.checked)) || !boxes.every((b) => b.box.checked); };
  const ages = h('fieldset', { className: 'ages' }, h('legend', {}, 'How old are you?'), Object.entries(AGES).map(([id, text]) =>
    h('label', { className: 'check' }, h('input', { type: 'radio', name: 'age', id: `age-${id}`, onchange: () => {
      age = id;
      parent.checked = false;
      parentRow.hidden = id !== 'teen';
      tooYoung.hidden = id !== 'child';
      ready();
    } }), h('span', {}, text))));
  const boxes = Object.entries(REQUIRED).map(([id, text]) => {
    const box = h('input', { type: 'checkbox', id: `agree-${id}`, onchange: () => ready() });
    return { id, text, box };
  });
  const start = h('button', {
    id: 'agree', className: 'primary', disabled: true,
    onclick: () => {
      state.consent.age = record(AGES[age]);
      if (age === 'teen') state.consent.parent = record(PARENT);
      for (const { id, text } of boxes) state.consent[id] = record(text);
      save();
      render();
      scrollTo(0, 0);
    },
  }, 'Agree and continue');
  const fact = (name, text) => [h('dt', {}, name), h('dd', {}, text)];
  return [
    hero(h('div', {}, title('Before Backscroll', 'reads anything'),
      h('p', { className: 'lede' }, 'Backscroll looks through your own public posts and reposts for things you may not want tied to your name. Here is what that involves.')), feed()),
    h('dl', { className: 'facts' },
      fact('What it reads', 'Captions, hashtags, transcripts, and words shown in videos and pictures you’ve posted or reposted. Not saves or likes. Comments and private messages only if you choose to give it a copy of your data.'),
      fact('Where it goes', 'Nowhere. Everything is read on this computer, unless you later turn on the AI check, which asks you first. Comments and messages are never sent.'),
      fact('What’s kept', 'In this browser, links, captions and what was flagged, until you delete them. On our server, your email, plan and credits.'),
      fact('Passwords', 'We never ask for a social media password. Backscroll has its own account, with your email and a new password.'),
      fact('Cookies', 'None, and no tracking or ads.'),
      fact('The risk', 'Social networks’ terms restrict automated browsing. They could limit or suspend your account.')),
    h('p', {}, 'Read the full ', h('a', { href: 'terms.html', target: '_blank' }, 'terms of use'), ' and ', h('a', { href: 'privacy.html', target: '_blank' }, 'privacy notice'), '.'),
    h('div', { className: 'consent' }, ages, tooYoung, parentRow, boxes.map(({ box, text }) => h('label', { className: 'check' }, box, h('span', {}, text))),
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
    const data = { ...rest, settings: { ...settings, token: settings.token && '(hidden)' }, account: state.account };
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
    hero(h('div', {}, title('Your', 'data'),
      h('p', { className: 'lede' }, 'Your results are only in this browser. Your email, plan and credits are on our server. There are no cookies.'))),
    h('h2', {}, 'What you agreed to'),
    h('dl', { className: 'facts' }, Object.values(consent).map((r) => [h('dt', {}, when(r)), h('dd', {}, r.text)])),
    h('div', { className: 'actions' },
      consent.claude && h('button', {
        id: 'withdraw-claude', className: 'quiet', disabled: !!state.busy,
        onclick: () => { delete consent.claude; state.settings.depth = 0; save(); render(); },
      }, 'Stop sending words to the AI'),
      consent.sent && h('button', {
        id: 'withdraw-sent', className: 'quiet', disabled: !!state.busy,
        onclick: () => { delete consent.sent; Object.assign(state.sent, { items: [], checked: 0, name: '', notice: '' }); save(); render(); },
      }, 'Stop checking comments and messages'),
      h('button', { id: 'withdraw', className: 'quiet', disabled: !!state.busy, onclick: () => wipe('Withdraw your agreement? This also deletes your results and settings.') }, 'Withdraw everything')),
    h('h2', {}, 'Download or delete'),
    h('div', { className: 'actions' },
      h('button', { id: 'download', className: 'quiet', onclick: download }, 'Download my data'),
      h('button', { id: 'delete', className: 'danger', disabled: !!state.busy, onclick: () => wipe(`Delete all your results, settings and agreements? This can’t be undone. Your account stays, so you can sign in again.`) }, 'Delete my data')),
    state.settings.token && h('p', { className: 'fine' }, 'To delete what’s on our server too, go to Account.'),
    h('p', {}, h('a', { href: 'terms.html', target: '_blank' }, 'Terms of use'), ' and ', h('a', { href: 'privacy.html', target: '_blank' }, 'privacy notice')),
  ];
}

const PRESETS = [
  { id: 'all', name: 'Everything', ids: CATEGORIES.map((c) => c.id).filter((id) => id !== 'language') },
  { id: 'travel', name: 'Travel and visas', ids: CATEGORIES.filter((c) => c.matters.includes('travel')).map((c) => c.id) },
  { id: 'work', name: 'Jobs and school', ids: CATEGORIES.filter((c) => c.matters.includes('work') && c.id !== 'language').map((c) => c.id) },
];
const sameSet = (a, b) => a.length === b.length && a.every((x) => b.includes(x));
const onlyIn = (ids, preset) => sameSet(ids, PRESETS.find((p) => p.id === preset).ids);
const MATTERS = { travel: 'visas', work: 'jobs' };

/** The categories and watch words, shared by every scan. */
function lookFor() {
  const { settings } = state;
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
    return h('label', { className: 'check' }, box, h('span', {}, c.name, h('small', {}, locked ? 'Needs the AI check' : c.hint)));
  };
  const watch = h('input', { id: 'watch', value: settings.watch, autocomplete: 'off', oninput: () => { settings.watch = watch.value; save(); } });
  return h('fieldset', {},
    h('legend', {}, 'Look for'),
    h('div', { className: 'presets' }, PRESETS.map(({ id, name, ids }) => h('button', {
      type: 'button', id: `preset-${id}`, 'aria-pressed': String(sameSet(ids, chosen)),
      onclick: () => { settings.off = CATEGORIES.map((c) => c.id).filter((c) => !ids.includes(c)); save(); draw(); },
    }, name))),
    onlyIn(chosen, 'travel') && h('p', { className: 'fine' }, 'Visa forms can ask for every account you’ve used, including deleted ones. Taking posts down doesn’t change that, so list your accounts truthfully. Leaving one out can count as lying on the form.'),
    h('details', { open: state.picking, ontoggle: (e) => { state.picking = e.target.open; } },
      h('summary', { id: 'pick' }, `Choose them yourself (${enabledCategories().length} of ${CATEGORIES.length} on)`),
      h('button', { type: 'button', id: 'preset-none', className: 'link-button', onclick: () => { settings.off = CATEGORIES.map((c) => c.id); save(); draw(); } }, 'Turn them all off'),
      GROUPS.map((group) => [
        h('h3', {}, group.name),
        h('div', { className: 'categories' }, group.categories.map(categoryCard)),
      ])),
    h('label', { className: 'watch' }, 'Your own watch words', watch,
      h('small', {}, 'Names, schools, places or slang you don’t want tied to you. Separate them with commas. These never leave this browser.')));
}

/** What a scan at this depth would use, in the same order as openScan in server/accounts.js. */
function costOf(steps) {
  const { account } = state;
  const checks = Math.min(steps, account.checks);
  const credits = (steps - checks) * account.checkCost;
  const all = steps * account.checkCost;
  if (credits > account.credits && all <= account.freeCredits) return { uses: `${all} free credits`, free: true, enough: true };
  return { uses: [checks && plural(checks, 'check'), credits && `${credits} credits`].filter(Boolean).join(' and '), enough: credits <= account.credits };
}

/** Like "4 checks and 300 free credits". */
function youHave({ checks, credits, freeCredits }) {
  const parts = [checks && plural(checks, 'check'), credits && `${credits.toLocaleString()} credits`, freeCredits && `${freeCredits} free credits`].filter(Boolean);
  return parts.length ? new Intl.ListFormat('en-GB').format(parts) : 'no credits';
}

function depthPicker() {
  const { settings, consent, account } = state;
  const adult = isAdult(consent);
  const level = depth();
  const slider = h('input', { type: 'range', id: 'depth', min: 0, max: DEPTHS.length - 1, step: 1, value: level, disabled: !adult || !!state.busy, 'aria-valuetext': `${DEPTHS[level].name}. ${DEPTHS[level].about}`, 'aria-describedby': 'depth-cost', oninput: () => { settings.depth = Number(slider.value); save(); draw(); } });
  const cost = level && account ? costOf(level) : null;
  const agree = h('input', { type: 'checkbox', id: 'agree-claude', checked: isCurrent(consent.claude), onchange: () => {
    if (agree.checked) consent.claude = record(CLAUDE);
    else delete consent.claude;
    save();
    draw();
  } });
  return h('section', { className: 'depth' },
    h('label', { htmlFor: 'depth' }, 'Depth: how hard should it look?'),
    h('div', { className: 'dial' }, slider,
      // The slider does the same for keyboards and screen readers.
      h('div', { className: 'stops', 'aria-hidden': 'true' }, DEPTHS.map((d, i) => h('p', {
        className: i === level ? 'on' : '', onclick: () => { if (slider.disabled) return; settings.depth = i; save(); draw(); },
      }, h('b', {}, d.name), h('span', {}, d.about))))),
    h('p', { className: 'price', id: 'depth-cost', 'aria-live': 'polite' },
      !adult ? 'The AI check is for people 18 and over, so scans stay on this computer.'
      : !level ? 'Free, however often you scan.'
      : !cost ? 'Couldn’t load your credits. Check your connection.'
      : `This scan uses ${cost.uses}, even if nothing is found. You have ${youHave(account)}. It covers up to ${account.maxPosts.toLocaleString()} posts.${cost.free ? ' Free credits use a smaller AI than Pro and bought credits, so expect a few more mistakes.' : ''}`),
    cost && !cost.enough && h('p', { className: 'notice', id: 'not-enough' }, 'That’s more than you have left. Choose less depth, or see ', h('button', { type: 'button', id: 'more-credits', className: 'link-button', onclick: () => go('account') }, 'your account'), ' for more.'),
    level > 0 && h('label', { className: 'check' }, agree, h('span', {}, CLAUDE)));
}

function setup(platform, scan) {
  // The AI check has to be agreed to and affordable. Word match always works.
  const ready = !state.busy && enabledCategories().length > 0 && (!depth() || (claudeOn() && !!state.account && costOf(depth()).enough));
  const username = h('input', { id: 'username', value: scan.username, placeholder: platform.placeholder, autocomplete: 'off', oninput: () => { scan.username = username.value; } });
  const complain = (text) => { scan.notice = text; draw(); };
  // Deleting your own Reddit posts can't be undone, so that always gets a look first.
  const auto = h('input', { type: 'checkbox', id: 'auto', checked: !!scan.auto, onchange: async () => {
    scan.auto = auto.checked && !!(await hasPro('removeAll', ...removeAllPitch(platform)));
    save();
    draw();
  } });

  const steps = depth();
  const price = !steps ? ', free' : state.account ? ` for ${costOf(steps).uses}` : '';
  return [
    h('form', {
      className: 'setup',
      onsubmit: (e) => {
        e.preventDefault();
        if (!ready) return;
        const name = platform.cleanUsername(username.value);
        if (!name) return complain(`Enter your ${platform.name} name, like ${platform.placeholder}.`);
        scan.username = name;
        find(platform, name);
      },
    },
      hero(h('div', {}, title(...platform.headline), h('p', { className: 'lede' }, platform.intro),
        h('div', { className: 'scan-box' },
          h('label', {}, `Your ${platform.name} name`, username),
          h('button', { className: 'primary', disabled: !ready }, `Scan my ${platform.noun}s${price}`)),
        scan.notice && h('p', { className: 'notice', role: 'alert' }, scan.notice),
        steps > 0 && !claudeOn() && h('p', { className: 'notice', id: 'agree-first' }, 'To use the AI, tick “I agree” under Depth first.'),
        h('p', { className: 'fine' }, `Sign in to ${platform.name} in this browser first. Backscroll only scans the account you’re signed in to.`)), feed()),
      depthPicker(),
      lookFor(),
      platform.canRemoveEvery && h('label', { className: 'check auto' }, auto, h('span', {}, `${platform.removeVerb} everything flagged as soon as the scan ends (Pro)`,
        h('small', {}, 'You won’t be asked to check them first, and some will be false alarms. Any that seem to criticise something are left for you.'))),
      h('p', { className: 'fine' }, `Backscroll never asks for your ${platform.name} password. It opens a second tab and moves through ${platform.name} there. Chrome shows a “started debugging” bar while it works. ${platform.name}’s terms don’t allow automated browsing, so there is some risk to your account.`),
    ),
  ];
}

/** Makes the first number in a headline huge. */
const bigNumber = (text) => text.split(/(\d[\d,]*)/).map((part, i) => (i === 1 ? h('b', {}, part) : part));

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
  const listed = items.filter((i) => ['flagged', 'removed', 'kept'].includes(i.status) || (i.status === 'clear' && i.error));
  const chosen = flagged.filter((i) => i.selected);
  const left = by('waiting').length;
  const done = items.length - left - by('reading').length;

  const jump = (item) => document.getElementById(`r-${item.id}`)?.scrollIntoView({ behavior: 'smooth' });
  const names = { waiting: 'Not read yet', reading: 'Reading', clear: 'Nothing flagged', flagged: 'Flagged', failed: 'Not fully read', removed: platform.removedLabel, kept: 'Kept' };

  return [
    hero(h('div', {},
    h('h1', { className: 'count', 'aria-live': 'polite' }, bigNumber(headline(platform, scan))),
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
      !busy && h('button', { id: 'restart', className: 'quiet', onclick: () => { scan.items = []; scan.notice = ''; scan.partial = false; scan.auto = false; scan.ai = null; save(); draw(); } }, 'Start over')))),
    flagged.length > 0 && breakdown(flagged),
    listed.some((i) => i.checkedBy === 'basic') && h('p', { className: 'fine' }, 'Word match only sees words, so expect some false alarms and some misses. The AI check reads for meaning. Choose it with the depth slider before a scan.'),
    (flagged.length > 0 || (platform.canRemoveEvery && items.some((i) => !['removed', 'kept'].includes(i.status)))) && h('div', { className: 'toolbar' },
      h('span', { className: 'status' }, platform.remove ? `${chosen.length} of ${flagged.length} flagged selected` : `${flagged.length} flagged`),
      platform.remove
        ? h('button', { id: 'remove-all', className: 'danger big', disabled: !!state.busy, onclick: () => unrepostAll(platform, scan) }, `${removeVerb.toUpperCase()} ALL`, h('small', {}, 'Pro'))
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
    // The more often it came up, the heavier the word.
    h('ul', {}, counts.map(([id, n]) => {
      const name = h('span', {}, categoryName(id));
      name.style.fontWeight = 300 + Math.round((500 * n) / counts[0][1]);
      return h('li', {}, name, h('b', {}, n.toLocaleString()));
    })));
}

const nameOf = (item) => !item.author ? 'Unknown author' : /^r\/| /.test(item.author) ? item.author : `@${item.author}`;

function mattersFor(id) {
  const who = CATEGORIES.find((c) => c.id === id)?.matters ?? [];
  return who.length > 0 && h('small', {}, `Can matter for ${who.map((w) => MATTERS[w]).join(' and ')}`);
}

const findingsList = (item) => h('ul', { className: 'findings' }, item.findings.map((f) =>
  h('li', {}, icon(f.category), h('span', {}, h('strong', {}, categoryName(f.category)), ` ${f.where.toLowerCase()}: `, h('q', {}, f.quote),
    f.critical && ' This may be criticising it, not supporting it.', mattersFor(f.category)))));

function card(platform, item) {
  const busy = !!state.busy;
  const active = item.status === 'flagged';
  const box = h('input', { type: 'checkbox', id: `pick-${item.id}`, checked: active && item.selected, disabled: !active || busy, 'aria-label': `Select ${platform.noun}, ${nameOf(item)}`, onchange: () => { item.selected = box.checked; save(); draw(); } });
  const cover = h('a', { className: 'cover', href: item.url, target: '_blank', 'aria-label': `Open ${platform.noun}, ${nameOf(item)}` },
    item.cover && h('img', { src: item.cover, alt: `Cover of the ${platform.noun} by ${nameOf(item)}`, onerror: (e) => e.target.remove() }), icon('play'));
  const set = (status) => () => { item.status = status; save(); draw(); };
  return h('article', { id: `r-${item.id}`, className: `repost${active ? '' : ' done'}` },
    platform.remove ? box : h('span'), cover,
    h('div', {},
      h('h3', {}, nameOf(item)),
      h('p', { className: 'caption' }, item.caption || 'No caption'),
      h('a', { className: 'link', href: item.url, target: '_blank' }, item.url),
      findingsList(item),
      item.findings.some((f) => f.category === 'runaway' || f.category === 'toxic') && active &&
        h('p', { className: 'fine' }, 'If any of this is about how things are for you right now, it’s worth telling someone you trust.'),
      item.gaps?.length > 0 && h('p', { className: 'fine' }, `Couldn’t read: ${item.gaps.join(', ')}.`),
      item.error && (active || item.status === 'clear') && h('p', { className: 'status' }, item.error)),
    h('div', { className: 'side' },
      h('a', { id: `open-${item.id}`, className: 'quiet small', href: item.url, target: '_blank' }, `Open on ${platform.name}`),
      item.removing ? h('span', { className: 'status' }, 'Working…')
      : active ? [
          platform.remove
            ? h('button', { id: `remove-${item.id}`, className: 'quiet small', disabled: busy, onclick: () => confirmRemoval(platform, [{ items: [item] }]) }, platform.removeVerb)
            : h('button', { id: `remove-${item.id}`, className: 'quiet small', onclick: set('removed') }, 'I removed it'),
          h('button', { id: `keep-${item.id}`, className: 'quiet small', disabled: busy, onclick: set('kept') }, 'Keep'),
        ]
      : item.status === 'kept' ? h('button', { id: `unkeep-${item.id}`, className: 'quiet small', disabled: busy, onclick: set('flagged') }, 'Undo keep')
      : item.status === 'removed' && h('span', { className: 'status' }, platform.removedLabel)));
}

// ---------- account ----------

const SIGN_IN = {
  signup: { title: ['Make your', 'account'], lede: 'You get 300 free credits, enough for three AI checks. Scanning with word match is always free.', button: 'Sign up', password: 'Choose a password (at least 8 characters)' },
  signin: { title: ['Welcome back', 'Sign in'], lede: 'This is your Backscroll account, not a social media one.', button: 'Sign in', password: 'Password' },
  reset: { title: ['Choose a new', 'password'], lede: 'We’ll email you a code to confirm it’s you.', button: 'Email me a code', password: 'New password (at least 8 characters)' },
  code: { title: ['Check your', 'email'], button: 'Confirm' },
};

function signInScreen() {
  const { signIn } = state;
  const { title: words, lede, button, password } = SIGN_IN[signIn.mode];
  const to = (mode) => () => { Object.assign(signIn, { mode, problem: '' }); render(); };
  const email = h('input', { id: 'email', type: 'email', required: true, value: signIn.email, autocomplete: 'email', oninput: () => { signIn.email = email.value; } });
  const secret = signIn.mode === 'code'
    ? h('input', { id: 'code', inputMode: 'numeric', pattern: '\\d{6}', maxLength: 6, required: true, autocomplete: 'one-time-code' })
    : h('input', { id: 'password', type: 'password', required: true, minLength: signIn.mode === 'signin' ? 1 : 8, autocomplete: signIn.mode === 'signin' ? 'current-password' : 'new-password' });
  const send = h('button', { id: 'enter', className: 'primary' }, button);
  const submit = async (event) => {
    event.preventDefault();
    send.disabled = true;
    try {
      const answer = await enter(state.settings, signIn.mode, { email: signIn.email, [signIn.mode === 'code' ? 'code' : 'password']: secret.value });
      if (answer.verify) Object.assign(signIn, { mode: 'code', problem: '' });
      else {
        state.settings.token = answer.token;
        state.signIn = { mode: 'signin', email: '', problem: '' };
        await save();
        await refreshAccount();
      }
    } catch (err) {
      if (!(err instanceof ServerError)) throw err;
      signIn.problem = err.message;
      send.disabled = false;
      const box = $('#sign-in-problem'); // changed in place, so what was typed stays
      if (box) { box.textContent = err.message; box.hidden = false; return; }
    }
    draw();
  };
  return [
    hero(h('div', {}, title(...words), h('p', { className: 'lede' }, lede ?? `If ${signIn.email} can be used, a 6-digit code is on its way there. It lasts 15 minutes.`)), feed()),
    h('form', { className: 'consent sign-in', onsubmit: submit },
      signIn.mode !== 'code' && h('label', {}, 'Email', email),
      h('label', {}, password ?? 'Code', secret),
      h('p', { className: 'notice', id: 'sign-in-problem', role: 'alert', hidden: !signIn.problem }, signIn.problem),
      h('div', { className: 'actions' }, send,
        signIn.mode !== 'signup' && h('button', { type: 'button', id: 'to-signup', className: 'quiet', onclick: to('signup') }, 'Make an account'),
        signIn.mode !== 'signin' && h('button', { type: 'button', id: 'to-signin', className: 'quiet', onclick: to('signin') }, signIn.mode === 'code' ? 'Go back' : 'I have an account'),
        signIn.mode === 'signin' && h('button', { type: 'button', id: 'to-reset', className: 'quiet', onclick: to('reset') }, 'Forgot your password?')),
      h('p', { className: 'fine' }, 'Your email is used for your account, codes and refund replies. No marketing. Don’t reuse a social media password here.')),
  ];
}

const PLAN_NAMES = { free: 'Free', monthly: 'Pro, monthly', lifetime: 'Pro, lifetime' };
let accountProblem = '';
function accountScreen() {
  const { account } = state;
  const out = async () => {
    await signOut(state.settings).catch(() => {}); // signed out here either way
    await leave();
  };
  const remove = async () => {
    if (!confirm(`Delete your account from our server? Your plan, checks and credits go with it, and can’t come back. If you want a refund, ask under Help first.`)) return;
    try {
      await deleteAccount(state.settings);
    } catch (err) {
      if (!(err instanceof ServerError)) throw err;
      accountProblem = `${err.message} Your account wasn’t deleted.`;
      return draw();
    }
    accountProblem = '';
    delete state.consent.claude;
    await leave();
  };
  const row = (name, ...value) => [h('dt', {}, name), h('dd', {}, value)];
  return [
    hero(h('div', {}, title('Your', 'account'), account && h('p', { className: 'lede' }, account.email))),
    !account && h('p', { className: 'notice' }, 'Couldn’t load your account. Check your connection, then open this page again.'),
    account && h('dl', { className: 'facts', id: 'plan' },
      row('Plan', PLAN_NAMES[account.plan], account.until && `, until ${new Date(account.until).toLocaleDateString([], { dateStyle: 'long' })}`),
      account.plan !== 'free' && row(account.plan === 'monthly' ? 'Checks left until then' : 'Checks left', account.checks.toLocaleString()),
      row('Credits', account.credits.toLocaleString(), account.freeCredits > 0 && `, and ${account.freeCredits} free ones`, ` (${account.checkCost} for each check)`),
      account.refunds.length > 0 && row('Refund', { open: 'Asked for. We’ll reply by email.', refunded: 'Paid back', declined: 'Declined' }[account.refunds.at(-1).status])),
    account?.plan !== 'lifetime' && [h('h2', {}, 'Pro'), h('p', {}, PRO_INCLUDES), h('ul', { className: 'prices white' }, prices()),
      !(BUY.monthly || BUY.lifetime) && h('p', { className: 'fine' }, 'Pro isn’t on sale yet.')],
    h('h2', {}, 'More credits'),
    isAdult(state.consent) ? h('p', {}, 'US$5 for 500 credits, which is five checks. ', BUY.credits ? h('a', { href: BUY.credits, target: '_blank' }, 'Buy credits') : 'Credits aren’t on sale yet.') : h('p', {}, 'Credits are only for the AI check, which is for people 18 and over.'),
    h('h2', {}, 'Leaving'),
    h('div', { className: 'actions' },
      h('button', { id: 'sign-out', className: 'quiet', disabled: !!state.busy, onclick: out }, 'Sign out'),
      h('button', { id: 'delete-account', className: 'danger', disabled: !!state.busy, onclick: remove }, 'Delete my account')),
    accountProblem && h('p', { className: 'notice', role: 'alert' }, accountProblem),
    h('p', { className: 'fine' }, 'Results in this browser stay until you delete them under “Your data”.'),
  ];
}

// ---------- help ----------

function helpScreen() {
  const { help, account } = state;
  const open = (id) => () => {
    help.path.push(id);
    help.problem = '';
    render();
    const last = document.querySelector('.chat .turn:last-of-type');
    last?.scrollIntoView({ block: 'nearest' });
    last?.focus({ preventScroll: true });
  };
  const ask = async (reason) => {
    try {
      await askRefund(state.settings, reason);
      await refreshAccount();
      help.problem = '';
    } catch (err) {
      if (!(err instanceof ServerError)) throw err;
      help.problem = err.message;
    }
    draw();
  };
  const last = help.path.at(-1);
  const topic = TOPICS[last];
  const asked = account?.refunds.some((r) => r.status === 'open');
  const options = topic ? topic.next : START;
  return [
    hero(h('div', {}, title('Get', 'help'), h('p', { className: 'lede' }, 'Pick a question. The answers are written in advance, so this isn’t a person or an AI.'))),
    h('div', { className: 'chat' },
      h('p', { className: 'says' }, 'Hi. What do you need help with?'),
      help.path.map((id) => h('div', { className: 'turn', tabIndex: -1 },
        h('p', { className: 'asks' }, TOPICS[id].ask),
        TOPICS[id].say.map((text) => h('p', { className: 'says' }, text)))),
      topic?.refund && h('div', { className: 'says', id: 'refund-box' },
        !state.settings.token ? 'Sign in to ask for a refund, so we know which payment it’s about.'
        : asked ? h('p', { role: 'status' }, 'You’ve asked for a refund. We’ll reply by email.')
        : [h('p', {}, `This sends us your email and the reason: “${topic.ask}”`), h('button', { id: 'send-refund', className: 'primary', onclick: () => ask(topic.refund) }, 'Ask for a refund')],
        help.problem && h('p', { className: 'notice', role: 'alert' }, help.problem)),
      h('div', { className: 'options', role: 'group', 'aria-label': 'Questions' },
        options.map((id) => h('button', { id: `ask-${id}`, className: 'quiet', onclick: open(id) }, TOPICS[id].ask)),
        topic && h('button', { id: 'ask-again', className: 'quiet', onclick: () => go('help') }, 'Ask about something else')),
      help.path.length > 1 && h('p', { className: 'fine' }, 'Still stuck? Write to ', contact(), '.')),
  ];
}

for (const id of ['help', 'account', 'data']) $(`#nav-${id}`).onclick = () => go(id);

await closeLeftovers();
const saved = await chrome.storage.local.get(['settings', 'consent', 'scans', 'sent']);
Object.assign(state.consent, saved.consent);
Object.assign(state.settings, saved.settings);
Object.assign(state.sent, saved.sent);
for (const [id, scan] of Object.entries(saved.scans ?? {})) {
  // Anything mid-read when the page closed starts again.
  scan.items = scan.items.map((i) => (i.status === 'reading' ? { ...i, status: 'waiting' } : i));
  Object.assign(state.scans[id], scan);
}
if (state.settings.token) await refreshAccount().catch(() => {}); // works offline too
render();

fillFooter($('footer'));
$('#cookie-notice').hidden = !state.settings.cookieNotice;
$('#cookie-ok').onclick = () => {
  state.settings.cookieNotice = false;
  $('#cookie-notice').hidden = true;
  save();
};

// Closing this tab mid-scan would end the scan, so Chrome asks first.
addEventListener('beforeunload', (event) => state.busy && event.preventDefault());
