import assert from 'node:assert/strict';
import { test } from 'node:test';
import { results, scan, start } from './harness.js';

const shot = (app, name) => process.env.SHOTS && app.screenshot({ path: `${process.env.SHOTS}/${name}.png`, fullPage: true });
const setDepth = async (app, depth) => {
  await app.locator('#depth').fill(String(depth));
  await app.locator('#main form .primary:enabled').first().waitFor();
};
const dance = (q) => (/cute dance/.test(JSON.stringify(q.segments)) && q.categories.other ? [{ category: 'other', quote: 'Cute  dance', critical: false }] : []);

test('the AI is downloaded by choice, then checks posts on this computer', { timeout: 90_000 }, async (t) => {
  const asked = [];
  let broken = false;
  const { app, stop } = await start({
    ai: {
      status: 'downloadable',
      answer: (q) => {
        asked.push(q);
        if (broken) throw new Error('out of memory');
        if (q.question) return !q.question.includes('Drugs');
        const made = q.categories.drugs && /cute dance/.test(JSON.stringify(q.segments)) ? [{ category: 'drugs', quote: 'words that aren’t there', critical: false }] : [];
        return { findings: [...dance(q), ...made] };
      },
    },
  });
  t.after(stop);
  const elsewhere = [];
  app.context().on('request', (r) => {
    if (!/^(chrome-extension|data|blob):|(tiktok(cdn(-us)?)?)\.com\//.test(r.url())) elsewhere.push(r.url());
  });

  await app.locator('#depth').fill('1');
  await app.locator('#ai-first').waitFor();
  assert.equal(await app.getByRole('button', { name: 'Scan my reposts' }).isDisabled(), true, 'nothing starts before the AI is there');
  await shot(app, 'ai-download');
  await app.locator('#get-ai').click();
  await app.getByText('Downloading, 40%').waitFor();
  await app.getByText('so it’s free and your posts stay here').waitFor();
  await setDepth(app, 1);
  await shot(app, 'ai-ready');

  await app.locator('#watch').fill('wait for it');
  await scan(app, 'tiktok', 'me');
  let cards = await results(app);
  assert.match(cards.dance, /Other controversial opinions caption: “?Cute {1,2}dance/);
  assert.match(cards.dance, /Drugs post: the AI didn’t point to exact words/, 'a made-up quote isn’t shown as if it were real');
  assert.match(cards.edits, /Your watch words caption/);
  assert.match(cards.gone, /Looksmaxxing[\s\S]*Only the built-in check noticed this/, 'and isn’t hidden either');
  assert.equal(await app.getByLabel('Select repost, @gone').isChecked(), false);
  assert.equal(await app.getByLabel('Select repost, @dance').isChecked(), true);
  assert.equal(asked.length, 5, 'Quick looks at each post once');
  assert.doesNotMatch(JSON.stringify(asked), /https?:|"author"/, 'the AI only gets words');
  await shot(app, 'ai-results');

  asked.length = 0;
  await app.locator('#restart').click();
  await setDepth(app, 3);
  await scan(app, 'tiktok', 'me');
  cards = await results(app);
  assert.match(cards.dance, /Other controversial opinions/);
  assert.doesNotMatch(cards.dance, /Drugs/, 'Deep drops what doesn’t hold up');
  assert.equal(asked.filter((q) => q.categories).length, 25, 'one look for each group');
  assert.equal(asked.filter((q) => q.question).length, 2);

  broken = true;
  await app.locator('#restart').click();
  await setDepth(app, 1);
  await scan(app, 'tiktok', 'me');
  assert.match((await results(app)).gone, /Looksmaxxing/);
  await app.getByText('those got the built-in check only').waitFor();
  assert.deepEqual(elsewhere, [], 'nothing is sent anywhere but the site itself');
});

test('stopping while the AI thinks keeps the post for later', { timeout: 60_000 }, async (t) => {
  let slow = true;
  const { app, stop } = await start({ ai: { answer: (q) => (slow ? new Promise(() => {}) : { findings: dance(q) }) } });
  t.after(stop);
  await setDepth(app, 2);
  await scan(app, 'tiktok', 'me');
  await app.locator('.tile.reading').first().waitFor({ timeout: 20_000 });
  await app.waitForTimeout(4000); // long enough to be waiting on the AI
  await app.locator('#stop').click();
  await app.getByRole('heading', { name: 'Paused with 5 left to read' }).waitFor({ timeout: 10_000 });
  slow = false;
  await app.locator('#continue').click();
  await app.locator('#stop').waitFor(); // it has really started again
  assert.match((await results(app)).dance, /Other controversial opinions/);
});

test('a browser without the AI still scans, and says why', { timeout: 60_000 }, async (t) => {
  const { app, stop } = await start();
  t.after(stop);
  await app.locator('#depth').fill('2');
  await app.getByText('It needs an up-to-date Chrome').waitFor();
  assert.equal(await app.locator('#get-ai').count(), 0);
  await setDepth(app, 0);
  await scan(app, 'tiktok', 'me');
  assert.equal(Object.keys(await results(app)).length, 5);
});

test('the built-in AI ignores hashtags, and doesn’t select a post over words in a picture', { timeout: 40_000 }, async (t) => {
  const { app, stop } = await start();
  t.after(stop);
  const check = (where, text) => app.evaluate(async (segment) => {
    const { checkHere } = await import('./src/model.js');
    const { CATEGORIES } = await import('./src/rules.js');
    return (await checkHere([segment], CATEGORIES.map((c) => c.id))).map((f) => ({ unsure: !!f.unsure, quote: f.quote }));
  }, { where, text });
  const lie = 'made up two years at a bank and the interviewer ate it up, start monday';
  assert.deepEqual(await check('Caption', '#police #officer #beauty #targetaudience'), []);
  const typed = await check('Caption', `${lie} #monday`);
  assert.ok(typed.some((f) => !f.unsure), 'sure about a caption');
  assert.ok(typed.every((f) => !f.quote.includes('#')));
  const read = await check('Cover 1', lie);
  assert.ok(read.length && read.every((f) => f.unsure), 'listed, but not selected');
});

test('only the clearest reading of a caption is judged', { timeout: 40_000 }, async (t) => {
  const { app, stop } = await start();
  t.after(stop);
  const kept = await app.evaluate(async (texts) => {
    const { clearest } = await import('./src/model.js');
    const vocab = await (await fetch('model/vocab.txt')).text();
    return clearest(texts, new Set(vocab.split('\n').map((w) => w.trim())));
  }, ['Men will do ANYTHING but give', 'Men will do ANYTHING but give their girl their phone', 'v do ANYTHINGbut hone a', 'ett hei N gir, WY J a a= 4 Zz', 'mog him bro', 'a second caption about lunch']);
  assert.deepEqual(kept.sort(), ['Men will do ANYTHING but give their girl their phone', 'a second caption about lunch', 'mog him bro']);
});
