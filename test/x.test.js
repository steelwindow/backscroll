import assert from 'node:assert/strict';
import { test } from 'node:test';
import { goPro, results, scan, start } from './harness.js';
import { log } from './sites.js';

const opts = { timeout: 60_000 };

test('X: only reposts, no replies, undo works', opts, async (t) => {
  const { app, stop } = await start();
  t.after(stop);
  await scan(app, 'x', '@me');
  const cards = await results(app);
  assert.deepEqual(Object.keys(cards).sort(), ['pics', 'rater'], 'not my own post, not the cat, nothing blamed on replies');
  assert.match(cards.pics, /Running away picture 1/);
  t.after(await goPro(app, 'monthly'));
  await app.locator('#remove-all').click();
  await app.getByLabel('Every repost in this scan, 3 in all').check();
  await app.locator('#confirm .danger').click();
  await app.getByRole('heading', { name: 'All sorted' }).waitFor({ timeout: 30_000 });
  assert.deepEqual(log.filter((l) => l.startsWith('x')), ['x remove 11', 'x remove 12', 'x remove 13']);
});
