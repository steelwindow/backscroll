import { Workspace, Stopped, closeLeftovers, sleep } from './src/browser.js';
import { fillFooter } from './src/business.js';
import { icon } from './src/icons.js';
import { NeedsPerson, thumbnail } from './src/reader.js';
import tiktok from './src/platforms/tiktok.js';
import instagram from './src/platforms/instagram.js';
import x from './src/platforms/x.js';
import youtube from './src/platforms/youtube.js';
import reddit from './src/platforms/reddit.js';
import { startOcr } from './src/ocr.js';
import { CATEGORIES, GROUPS, checkLocally, checkWatchWords } from './src/rules.js';
import { AGES, CLAUDE, PARENT, REQUIRED, SENT, hasRequired, isAdult, isCurrent, record } from './src/consent.js';
import { sentBy } from './src/sent.js';
import { ServerError, checkWithClaude, deleteKey, getPlan } from './src/api.js';

// Each platform has its own menu, because each needs its own process.
const PLATFORMS = [tiktok, instagram, x, youtube, reddit];
const BATCH = 10; // reposts per Claude request
const PRICE = {
  monthly: ['US$5 a month', 'Covers 31 days. Doesn’t renew by itself.'],
  lifetime: ['US$20 once', 'Works for as long as Backscroll runs.'],
};
// Checkout pages. Empty means that plan can't be bought yet, and the app says so.
const BUY = { monthly: '', lifetime: '' };
const ERASED = 'Deleted doesn’t mean erased. People may still have screenshots or copies, and the sites can keep their own records.';

const state = {
  platform: 'tiktok',
  showData: false,
  showSent: false, // the comments and messages screen
  sent: { items: [], checked: 0, name: '', notice: '' },
  busy: null, // null | {platform, kind: 'finding' | 'reading' | 'removing'}
  scans: Object.fromEntries(PLATFORMS.map((p) => [p.id, { items: [], notice: '', username: '' }])),
  settings: { key: '', server: 'http://localhost:8787', off: ['language'], watch: '', cookieNotice: true },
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
const claudeOn = () => !!state.settings.key && isAdult(state.consent) && isCurrent(state.consent.claude);
const enabledCategories = () =>
  CATEGORIES.filter((c) => !state.settings.off.includes(c.id) && (!c.claudeOnly || claudeOn())).map((c) => c.id);

// The words themselves are never saved, only what was flagged.
function save() {
  const scans = Object.fromEntries(Object.entries(state.scans).map(([id, { items, username, partial, auto }]) =>
    [id, { username, partial, auto, items: items.map(({ segments, removing, ...rest }) => rest) }]));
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
  if (state.busy || !hasRequired(state.consent)) return;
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

const find = async (platform, username) => {
  const finished = await job(platform, 'finding', async (workspace, scan) => {
    scan.items = [];
    scan.partial = true; // until the whole list has been found
    const tab = await workspace.openTab();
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
  if (await job(platform, 'reading', (workspace, scan) => readAll(platform, workspace, scan))) await autoRemove(platform);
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
  let useClaude = false;
  if (settings.key) {
    try {
      const plan = await getPlan(settings);
      tabs = plan.tabs;
      useClaude = claudeOn() && plan.left > 0;
      if (claudeOn() && !useClaude) scan.notice = 'You’ve used this month’s Claude checks, so this scan uses the basic word check.';
    } catch (err) {
      if (!(err instanceof ServerError)) throw err;
      scan.notice = `${err.message} This scan runs at the free speed, with the basic word check.`;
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

/** Asks the server whether this key covers a feature, and shows the prices if not. */
async function hasPro(feature, title, explain) {
  if (!state.settings.key) return showPro(title, explain);
  try {
    if ((await getPlan(state.settings))[feature]) return true;
    return showPro(title, explain);
  } catch (err) {
    if (!(err instanceof ServerError)) throw err;
    return showPro(title, explain, err.message);
  }
}

const PRO_INCLUDES = 'Pro includes taking everything down in one go, checking your comments and DMs, reading up to six posts at once, and up to 500 Claude checks a month.';
const prices = () => Object.entries(PRICE).map(([plan, [price, small]]) =>
  h('li', {}, h('b', {}, price), h('small', {}, small), BUY[plan] && h('a', { href: BUY[plan], target: '_blank' }, 'Buy')));

function showPro(title, explain, problem = '') {
  const dialog = $('#pro');
  const buy = Object.entries(BUY).filter(([, url]) => url);
  dialog.querySelector('h2').textContent = title;
  dialog.querySelector('.form-error').textContent = problem;
  dialog.querySelector('.explain').textContent = `${explain} ${PRO_INCLUDES}`;
  dialog.querySelector('.prices').replaceChildren(...prices());
  dialog.querySelector('.fine').textContent = buy.length ? `Those are the full prices. ${isAdult(state.consent) ? '' : 'Ask your parent or guardian to buy it. '}You’ll get a key to paste in under “Pro key”.` : 'Pro isn’t on sale yet. If you were given a key, enter it now.';
  dialog.returnValue = '';
  dialog.onclose = () => dialog.returnValue === 'key' && $('#open-settings').click();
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
      h('h1', { 'aria-live': 'polite' }, checking ? `Checked ${sent.checked.toLocaleString()} so far` : !done ? 'Check your comments and DMs'
        : flagged.length ? `${flagged.length.toLocaleString()} to look at` : sent.items.length ? 'All sorted' : 'Nothing flagged'),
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
      !state.settings.key ? h('div', { className: 'consent', id: 'sent-pro' },
        h('p', {}, 'Checking your comments and DMs is part of Pro.'),
        h('ul', { className: 'prices' }, prices()),
        h('div', { className: 'actions' }, h('button', { id: 'sent-key', className: 'primary', onclick: () => showPro('Comments and DMs are part of Pro', '') }, 'See what’s in Pro')))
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
        ...(p.id === state.platform && !state.showData && !state.showSent && { 'aria-current': 'page' }),
        onclick: () => { state.platform = p.id; state.showData = false; state.showSent = false; render(); scrollTo(0, 0); },
      }, icon(p.id), h('span', {}, p.name, h('small', {}, p.note)))),
    ),
    h('li', {}, h('button', {
      id: 'nav-sent',
      ...(state.showSent && !state.showData && { 'aria-current': 'page' }),
      onclick: () => { state.showData = false; state.showSent = true; render(); scrollTo(0, 0); },
    }, icon('sent'), h('span', {}, 'Comments and DMs', h('small', {}, 'From your data download')))),
  );
  const platform = PLATFORMS.find((p) => p.id === state.platform);
  const scan = state.scans[platform.id];
  const busyHere = state.busy?.platform === platform.id;
  const screen = !hasRequired(state.consent) ? welcome() : state.showData ? yourData() : state.showSent ? sentScreen() : scan.items.length || busyHere ? results(platform, scan) : setup(platform, scan);
  $('#main').replaceChildren(...screen.flat().filter(Boolean));
  if (focused) document.getElementById(focused)?.focus({ preventScroll: true });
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
    hero(h('div', {}, h('h1', {}, 'Before Backscroll reads anything'),
      h('p', { className: 'lede' }, 'Backscroll looks through your own public posts and reposts for things you may not want tied to your name. Here is what that involves.')), phones()),
    h('dl', { className: 'facts' },
      fact('What it reads', 'Captions, hashtags, transcripts, and words shown in videos and pictures you’ve posted or reposted. Not saves or likes. Comments and private messages only if you choose to give it a copy of your data.'),
      fact('Where it goes', 'Nowhere. Everything is read on this computer, unless you later add a Pro key and separately agree to the Claude check. Comments and messages are never sent.'),
      fact('What’s kept', 'Links, captions and what was flagged, in this browser, until you delete them.'),
      fact('Passwords', 'Never asked for. Backscroll uses the accounts you’re already signed in to here.'),
      fact('Cookies', 'None, and no tracking or ads.'),
      fact('The risk', 'Social networks’ terms restrict automated browsing. They could limit or suspend your account.')),
    h('p', {}, 'Read the full ', h('a', { href: 'terms.html', target: '_blank' }, 'terms of use'), ' and ', h('a', { href: 'privacy.html', target: '_blank' }, 'privacy notice'), '.'),
    h('div', { className: 'consent' }, ages, tooYoung, parentRow, boxes.map(({ box, text }) => h('label', { className: 'check' }, box, h('span', {}, text))),
      h('div', { className: 'actions' }, start),
      h('p', { className: 'fine' }, 'You can change your mind at any time under “Your data”.')),
  ];
}

let serverProblem = '';
async function forgetKey() {
  if (!confirm('Delete your Pro key and its record from the server? The key stops working for good. If you want a refund, ask for it first.')) return;
  try {
    await deleteKey(state.settings);
    serverProblem = '';
    state.settings.key = '';
    delete state.consent.claude;
    await save();
  } catch (err) {
    if (!(err instanceof ServerError)) throw err;
    serverProblem = `${err.message} The key wasn’t deleted.`;
  }
  draw();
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
      consent.sent && h('button', {
        id: 'withdraw-sent', className: 'quiet', disabled: !!state.busy,
        onclick: () => { delete consent.sent; Object.assign(state.sent, { items: [], checked: 0, name: '', notice: '' }); save(); render(); },
      }, 'Stop checking comments and messages'),
      h('button', { id: 'withdraw', className: 'quiet', disabled: !!state.busy, onclick: () => wipe('Withdraw your agreement? This also deletes your results and settings.') }, 'Withdraw everything')),
    h('h2', {}, 'Download or delete'),
    h('div', { className: 'actions' },
      h('button', { id: 'download', className: 'quiet', onclick: download }, 'Download my data'),
      h('button', { id: 'delete', className: 'danger', disabled: !!state.busy, onclick: () => wipe(`Delete all your results, settings and agreements? This can’t be undone.${state.settings.key ? ' Your Pro key will still work, so save a copy of it first.' : ''}`) }, 'Delete my data'),
      state.settings.key && h('button', { id: 'delete-key', className: 'quiet', disabled: !!state.busy, onclick: forgetKey }, 'Delete my Pro key from the server')),
    serverProblem && h('p', { className: 'notice', role: 'alert' }, serverProblem),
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
    return h('label', { className: `category${locked ? ' locked' : ''}` }, icon(c.id), h('span', {}, c.name, h('small', {}, locked ? 'Needs Pro and the Claude check' : c.hint)), box);
  };
  const watch = h('input', { id: 'watch', value: settings.watch, autocomplete: 'off', oninput: () => { settings.watch = watch.value; save(); } });
  return h('fieldset', {},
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
      h('small', {}, 'Names, schools, places or slang you don’t want tied to you. Separate them with commas. These never leave this browser.')));
}

function setup(platform, scan) {
  const username = h('input', { id: 'username', value: scan.username, placeholder: platform.placeholder, autocomplete: 'off', oninput: () => { scan.username = username.value; } });
  const links = h('textarea', { id: 'links', placeholder: `${platform.home}/…` });
  const complain = (text) => { scan.notice = text; draw(); };
  // Deleting your own Reddit posts can't be undone, so that always gets a look first.
  const auto = h('input', { type: 'checkbox', id: 'auto', checked: !!scan.auto, onchange: async () => {
    scan.auto = auto.checked && !!(await hasPro('removeAll', ...removeAllPitch(platform)));
    save();
    draw();
  } });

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
      platform.canRemoveEvery && h('label', { className: 'check auto' }, auto, h('span', {}, `${platform.removeVerb} everything flagged as soon as the scan ends (Pro)`,
        h('small', {}, 'You won’t be asked to check them first, and some will be false alarms. Any that seem to criticise something are left for you.'))),
      scan.notice && h('p', { className: 'notice', role: 'alert' }, scan.notice),
      lookFor(),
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
  const listed = items.filter((i) => ['flagged', 'removed', 'kept'].includes(i.status) || (i.status === 'clear' && i.error));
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
      !busy && h('button', { id: 'restart', className: 'quiet', onclick: () => { scan.items = []; scan.notice = ''; scan.partial = false; scan.auto = false; save(); draw(); } }, 'Start over')))),
    flagged.length > 0 && breakdown(flagged),
    listed.some((i) => i.checkedBy === 'basic') && h('p', { className: 'fine' }, 'The basic check matches words, so expect some false alarms and some misses. The Claude check, which comes with Pro, reads for meaning.'),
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

// ---------- settings ----------

$('#open-settings').onclick = () => {
  const form = $('#settings form');
  form.key.value = state.settings.key;
  form.server.value = state.settings.server;
  form.claude.checked = isCurrent(state.consent.claude);
  form.querySelector('.check span').textContent = CLAUDE;
  // Under 18, nothing they've written leaves the computer.
  for (const el of form.querySelectorAll('.check, .check + .fine')) el.hidden = !isAdult(state.consent);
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
    try {
      await getPlan(next);
    } catch (err) {
      return complain(err.message);
    }
  }
  if (next.key && form.claude.checked && isAdult(state.consent)) {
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
render();
for (const [id, name] of [['open-settings', 'key'], ['open-data', 'data']]) document.getElementById(id).prepend(icon(name));

fillFooter($('footer'));
$('#cookie-notice').hidden = !state.settings.cookieNotice;
$('#cookie-ok').onclick = () => {
  state.settings.cookieNotice = false;
  $('#cookie-notice').hidden = true;
  save();
};

// Closing this tab mid-scan would end the scan, so Chrome asks first.
addEventListener('beforeunload', (event) => state.busy && event.preventDefault());
