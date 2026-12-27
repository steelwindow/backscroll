import assert from 'node:assert/strict';
import { test } from 'node:test';
import { goPro, results, scan, start } from './harness.js';
import { account, log } from './sites.js';

const SHOTS = process.env.SHOTS; // folder for screenshots, if wanted

test('TikTok: scan, review, unrepost', { timeout: 60_000 }, async (t) => {
  const { app, stop } = await start();
  t.after(stop);
  const shot = (name) => SHOTS && app.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });

  await shot('setup');
  await scan(app, 'tiktok', '@me');
  await app.locator('.reel .tile.reading').waitFor({ timeout: 20_000 });
  await shot('reading');
  const cards = await results(app);
  await shot('results');

  assert.match(cards.edits, /Racism and Nazism on screen: .*hitler/i, 'words that appear late in the video');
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
    account.name = name;
    await app.locator('#remove-1').click();
    await app.locator('#confirm .danger').click();
    await app.getByText(says).waitFor({ timeout: 10_000 });
    assert.equal(await app.locator('article.done').count(), 0, 'nothing is called unreposted');
    // The tab is left open for the person to sign in.
    await app.context().pages().find((p) => p.url().includes('tiktok.com')).close();
  }
  account.name = 'me';
  assert.deepEqual(log, []);

  await app.locator('#remove-all').click();
  await app.getByRole('heading', { name: 'Unrepost all is part of Pro' }).waitFor();
  await shot('pro');
  await app.locator('#pro').getByRole('button', { name: 'Close' }).click();
  t.after(await goPro(app));
  await app.locator('#remove-all').click();
  await app.getByText('people may still have screenshots', { exact: false }).last().waitFor();
  assert.deepEqual((await app.locator('.choices label').allInnerTexts()).map((s) => s.match(/^.*?\d+/)[0]), ['The 4', 'All 5'], 'here every repost was flagged');
  await shot('confirm');
  await app.locator('#confirm .danger').click();
  await app.getByText('TikTok still shows this as reposted.').waitFor({ timeout: 25_000 });
  await app.getByRole('button', { name: 'Start over' }).waitFor({ timeout: 10_000 });
  await shot('removed');
  assert.deepEqual(log, ['remove 1', 'remove 2', 'remove 3', 'remove 5'], 'one click each, and nothing re-added');
  assert.equal(await app.locator('article.done').count(), 3, 'the stuck one is not reported as removed');
});
