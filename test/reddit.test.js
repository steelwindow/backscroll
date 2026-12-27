import assert from 'node:assert/strict';
import { test } from 'node:test';
import { goPro, results, scan, start } from './harness.js';
import { log } from './sites.js';

const opts = { timeout: 60_000 };

test('Reddit: posts and comments, deletes only what was chosen', opts, async (t) => {
  const { app, stop } = await start();
  t.after(stop);
  await scan(app, 'reddit', 'u/myname');
  const cards = await results(app);
  assert.deepEqual(Object.keys(cards).sort(), ['r/ask', 'r/teens']);
  await app.getByLabel('Select post, r/ask').uncheck();
  t.after(await goPro(app));
  await app.getByRole('button', { name: 'DELETE ALL' }).click();
  assert.equal(await app.getByText('Every post in this scan').count(), 0, 'deleting can’t be undone, so only flagged ones are offered');
  await app.locator('#confirm .danger').click();
  await app.getByRole('heading', { name: '1 post to look at' }).waitFor({ timeout: 30_000 });
  assert.deepEqual(log.filter((l) => l.startsWith('reddit')), ['reddit delete t3_aa']);
});
