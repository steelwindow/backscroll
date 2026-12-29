import assert from 'node:assert/strict';
import { test } from 'node:test';
import { scan, start } from './harness.js';
import { flaky, log } from './sites.js';

test('it can scan and unrepost in one go, without anyone watching', { timeout: 90_000 }, async (t) => {
  const { app, stop } = await start();
  t.after(stop);
  flaky.times = 1;
  await app.locator('#auto').click();
  await app.waitForFunction(async () => (await chrome.storage.local.get('scans')).scans.tiktok.auto);
  await scan(app, 'tiktok', 'me');
  await app.getByText('TikTok still shows this as reposted.').waitFor({ timeout: 60_000 });
  await app.locator('#restart').waitFor();
  assert.deepEqual(log, ['remove 1', 'remove 2', 'remove 3', 'remove 5'], 'all but the one that may be criticising');

  await app.locator('#restart').click();
  assert.equal(await app.locator('#auto').isChecked(), false, 'chosen again for each scan');
  await app.locator('#nav-reddit').click();
  assert.equal(await app.locator('#auto').count(), 0, 'deleted Reddit posts can’t come back, so never there');
});
