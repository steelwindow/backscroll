import assert from 'node:assert/strict';
import { test } from 'node:test';
import { results, scan, start } from './harness.js';
import { log } from './sites.js';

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

  await app.getByRole('button', { name: 'Unrepost 4 selected' }).click();
  await shot('confirm');
  await app.locator('#confirm .danger').click();
  await app.getByText('TikTok still shows this as reposted.').waitFor({ timeout: 25_000 });
  await app.getByRole('button', { name: 'Start over' }).waitFor({ timeout: 10_000 });
  await shot('removed');
  assert.deepEqual(log, ['remove 1', 'remove 2', 'remove 3', 'remove 5'], 'one click each, and nothing re-added');
  assert.equal(await app.locator('article.done').count(), 3, 'the stuck one is not reported as removed');
});
