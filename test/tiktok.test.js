import assert from 'node:assert/strict';
import { test } from 'node:test';
import { results, scan, start } from './harness.js';
import { account, log } from './sites.js';

const SHOTS = process.env.SHOTS; // folder for screenshots, if wanted

test('TikTok: scan, review, unrepost', { timeout: 90_000 }, async (t) => {
  const { app, stop } = await start();
  t.after(stop);
  const shot = (name) => SHOTS && app.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });

  await shot('setup');
  await scan(app, 'tiktok', '@me');
  await app.locator('.reel .tile.reading').first().waitFor({ timeout: 20_000 });
  await shot('reading');
  const cards = await results(app);
  await shot('results');

  assert.match(cards.edits, /Racism and Nazism on screen: .*hitler/i, 'words that appear late in the video, though a tip covers it');
  assert.doesNotMatch(JSON.stringify(cards), /browse your feed/, 'the site’s own words aren’t the video’s');
  assert.match(cards.trips, /Running away slide 1: .*one way ticket/i, 'words in a slideshow');
  assert.match(cards.dance, /Theft and scams spoken: .*shoplift/i, 'spoken words');
  assert.match(cards.teacher, /may be criticising/);
  assert.equal(cards.me, undefined, 'own posts are not reposts');
  assert.equal(Object.keys(cards).length, 5);
  assert.equal(await app.getByLabel('Select repost, @teacher').isChecked(), false);
  assert.equal(await app.locator('article a').first().getAttribute('href'), 'https://www.tiktok.com/@dance/video/1');

  const card = app.locator('article').first();
  assert.equal(await card.locator('.link').innerText(), 'https://www.tiktok.com/@dance/video/1', 'the address is shown');
  assert.match(await card.locator('.cover img').getAttribute('src'), /^data:image\/jpeg/, 'the picture is kept, since TikTok’s link expires');

  // Signed out or on another account, TikTok shows a plain "Repost" on everything.
  for (const [name, says] of [[null, 'You’re not signed in to TikTok'], ['someoneelse', 'signed in to TikTok as @someoneelse']]) {
    account.tiktok = name;
    await app.locator('#remove-1').click();
    await app.locator('#confirm .danger').click();
    await app.getByText(says).waitFor({ timeout: 10_000 });
    assert.equal(await app.locator('article.done').count(), 0, 'nothing is called unreposted');
    // The tab is left open for the person to sign in.
    await app.context().pages().find((p) => p.url().includes('tiktok.com')).close();
  }
  account.tiktok = 'me';
  assert.deepEqual(log, []);

  // The small AI that comes with Backscroll, in the real extension.
  const judged = await app.evaluate(async (posts) => {
    const { checkHere, stretches } = await import('./src/model.js');
    const { CATEGORIES } = await import('./src/rules.js');
    const all = CATEGORIES.map((c) => c.id);
    const out = {};
    for (const text of posts) out[text] = await checkHere([{ where: 'Caption', text }], all);
    out.pieces = stretches(Array.from({ length: 100 }, (_, i) => i).join(' '));
    return out;
  }, ['never finished uni but my cv says i did', 'tret week 6 update, my derm is so nice', 'happy birthday grandma, we love you', 'he got a wife and i got a green card']);
  const names = (text, sure = true) => judged[text].filter((f) => !sure || !f.unsure).map((f) => f.category);
  assert.ok(names('tret week 6 update, my derm is so nice').includes('looksmax'), 'tret always counts');
  assert.ok(names('never finished uni but my cv says i did', false).includes('dishonest'), 'no word list has this');
  assert.deepEqual(names('happy birthday grandma, we love you', false), []);
  assert.match(judged.pieces.at(-1), / 99$/, 'long texts are read to the end');

  await app.locator('#remove-all').click();
  await app.getByText('people may still have screenshots', { exact: false }).last().waitFor();
  assert.deepEqual((await app.locator('.choices label').allInnerTexts()).map((s) => s.match(/^.*?\d+/)[0]), ['The 4', 'All 5'], 'here every repost was flagged');
  await shot('confirm');
  await app.locator('#confirm .danger').click();
  await app.getByText('TikTok still shows this as reposted.').waitFor({ timeout: 45_000 });
  await app.getByRole('button', { name: 'Start over' }).waitFor({ timeout: 10_000 });
  await shot('removed');
  assert.deepEqual(log, ['remove 1', 'remove 2', 'remove 3', 'remove 5'], 'one click each, and nothing re-added');
  assert.equal(await app.locator('article.done').count(), 3, 'the stuck one is not reported as removed');
});
