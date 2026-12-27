import assert from 'node:assert/strict';
import { test } from 'node:test';
import { results, scan, start } from './harness.js';

const opts = { timeout: 60_000 };

test('YouTube: channel and playlists, adverts ignored', opts, async (t) => {
  const { app, stop } = await start();
  t.after(stop);
  await scan(app, 'youtube', '@mychannel');
  const cards = await results(app);
  assert.match(cards.me, /Political content spoken/);
  assert.doesNotMatch(cards.me, /Racism/, 'those words were in the advert');
  assert.match(cards.editor, /Racism and Nazism on screen/);
});
