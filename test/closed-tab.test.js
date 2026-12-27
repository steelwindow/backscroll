import assert from 'node:assert/strict';
import { test } from 'node:test';
import { results, scan, start } from './harness.js';

test('closing the working tab pauses the scan instead of calling posts clear', async () => {
  const { app, stop } = await start();
  try {
    await scan(app, 'tiktok', 'me');
    await app.getByRole('heading', { name: 'Found 5 reposts so far' }).waitFor();
    const working = app.context().pages().find((p) => p.url().includes('tiktok.com'));
    await working.close();
    await app.getByText('The TikTok tab was closed').waitFor();
    await app.getByRole('heading', { name: 'Paused with 5 left to read' }).waitFor();
    await app.getByText('this list isn’t complete').waitFor();
    assert.equal(await app.title(), 'Backscroll');

    await app.locator('#continue').click();
    await app.getByRole('heading', { name: '5 reposts to look at' }).waitFor({ timeout: 30_000 });
    assert.equal(Object.keys(await results(app)).length, 5);
  } finally {
    await stop();
  }
});
