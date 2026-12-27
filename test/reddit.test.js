import assert from 'node:assert/strict';
import { test } from 'node:test';
import { results, scan, start } from './harness.js';
import { log } from './sites.js';

const opts = { timeout: 60_000 };

test('Reddit: posts and comments, deletes only what was chosen', opts, async (t) => {
  const { app, stop } = await start();
  t.after(stop);
  await scan(app, 'reddit', 'u/myname');
  const cards = await results(app);
  assert.deepEqual(Object.keys(cards).sort(), ['r/ask', 'r/teens']);
  await app.getByLabel('Select post, r/ask').uncheck();
  await app.getByRole('button', { name: 'Delete 1 selected' }).click();
  await app.locator('#confirm .danger').click();
  await app.getByRole('heading', { name: '1 post to look at' }).waitFor({ timeout: 30_000 });
  assert.deepEqual(log.filter((l) => l.startsWith('reddit')), ['reddit delete t3_aa']);
});
