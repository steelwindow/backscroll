import assert from 'node:assert/strict';
import { test } from 'node:test';
import { goPro, scan, start } from './harness.js';
import { log } from './sites.js';

test('Pro can scan and unrepost in one go, without anyone watching', { timeout: 60_000 }, async (t) => {
  const { app, stop } = await start();
  t.after(stop);
  await app.locator('#auto').click();
  await app.getByRole('heading', { name: 'Unrepost all is part of Pro' }).waitFor();
  await app.locator('#pro').getByRole('button', { name: 'Close' }).click();
  await app.locator('#auto:not(:checked)').waitFor();

  t.after(await goPro(app));
  await app.locator('#auto').click();
  await app.waitForFunction(async () => (await chrome.storage.local.get('scans')).scans.tiktok.auto);
  await scan(app, 'tiktok', 'me');
  await app.getByText('TikTok still shows this as reposted.').waitFor({ timeout: 40_000 });
  await app.locator('#restart').waitFor();
  assert.deepEqual(log, ['remove 1', 'remove 2', 'remove 3', 'remove 5'], 'all but the one that may be criticising');

  await app.locator('#restart').click();
  assert.equal(await app.locator('#auto').isChecked(), false, 'chosen again for each scan');
  await app.locator('#nav-reddit').click();
  assert.equal(await app.locator('#auto').count(), 0, 'deleted Reddit posts can’t come back, so never there');
});
