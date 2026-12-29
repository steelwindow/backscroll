import assert from 'node:assert/strict';
import { test } from 'node:test';
import { scan, start } from './harness.js';
import { account, many, opened } from './sites.js';

test('a long list is checked without opening every post, then the videos are watched', { timeout: 80_000 }, async (t) => {
  account.tiktok = 'many';
  many.count = 400;
  const { app, stop } = await start();
  t.after(stop);
  await scan(app, 'tiktok', 'many');
  await app.getByText('watching the videos that came up clean', { exact: false }).waitFor({ timeout: 60_000 });
  const pages = () => opened.filter((u) => /\/video\//.test(u)).length;
  assert.ok(pages() <= 3, 'nothing was opened for the first pass');
  assert.equal(await app.locator('.reel .tile.flagged').count(), 8);
  assert.match(await app.locator('h1').innerText(), /of 392 videos/i, 'what’s already flagged isn’t watched');
  if (process.env.SHOTS) await app.screenshot({ path: `${process.env.SHOTS}/watching.png` });

  await app.locator('#stop').click();
  await app.locator('#watch-rest').waitFor();
  assert.match(await app.locator('#unwatched').innerText(), /39\d videos haven’t been watched/);
  assert.equal(await app.locator('article').count(), 8, 'and the results are there');
  assert.match(await app.locator('article').first().innerText(), /lied on my resume/);
  assert.equal(await app.locator('#remove-all').isEnabled(), true);
  if (process.env.SHOTS) await app.screenshot({ path: `${process.env.SHOTS}/unwatched.png`, fullPage: true });

  const before = pages();
  await app.reload();
  await app.locator('#watch-rest').click();
  await app.locator('#stop').waitFor();
  await app.waitForTimeout(3000);
  assert.ok(pages() > before, 'it carries on after a restart');
});
