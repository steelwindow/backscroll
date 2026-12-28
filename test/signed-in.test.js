import assert from 'node:assert/strict';
import { test } from 'node:test';
import { results, scan, start } from './harness.js';
import { account, opened } from './sites.js';

const mine = { tiktok: 'me', x: 'me', instagram: 'me', youtube: 'mychannel', reddit: 'myname' };
const closeSite = (app, home) => app.context().pages().find((p) => p.url().includes(home))?.close();

test('only the signed-in account can be scanned, on every site', { timeout: 90_000 }, async (t) => {
  const { app, stop } = await start();
  t.after(stop);

  for (const [site, name] of Object.entries(mine)) {
    for (const [signedIn, says] of [[null, 'You’re not signed in to'], ['someoneelse', `as @someoneelse, not @${name}`]]) {
      account[site] = signedIn;
      opened.length = 0;
      await scan(app, site, name);
      await app.getByText(says).waitFor({ timeout: 15_000 });
      assert.deepEqual(opened.filter((u) => new RegExp(`/@?${name}\\b`).test(u) && !u.includes('/api/me.json')), [], `${site}: nothing of theirs was opened`);
      assert.equal(await app.locator('article, .tile').count(), 0);
      await closeSite(app, site === 'x' ? '//x.com' : `${site}.com`);
      await app.locator('#main form .primary:enabled').waitFor();
    }
    account[site] = name;
  }
  assert.equal(await app.locator('main textarea, main input[type=file]').count(), 0, 'no way to give it someone else’s links');
});

test('switching accounts after stopping a scan doesn’t let it carry on', { timeout: 60_000 }, async (t) => {
  const { app, stop } = await start();
  t.after(stop);
  await scan(app, 'tiktok', 'me');
  await app.locator('.tile.reading').first().waitFor({ timeout: 20_000 });
  await app.locator('#stop').click();
  account.tiktok = 'someoneelse';
  await app.locator('#continue').click();
  await app.getByText('as @someoneelse, not @me').waitFor({ timeout: 15_000 });
  await closeSite(app, 'tiktok.com');
  account.tiktok = 'me';
  await app.locator('#continue').click();
  await app.locator('#stop').waitFor(); // it has really started again
  assert.equal(Object.keys(await results(app)).length, 5);
});
