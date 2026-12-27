import assert from 'node:assert/strict';
import { test } from 'node:test';
import { results, scan, start } from './harness.js';
import { account } from './sites.js';

const shot = (app, name) => process.env.SHOTS && app.screenshot({ path: `${process.env.SHOTS}/${name}.png`, fullPage: true });
const opts = { timeout: 60_000 };

test('Instagram: reads later slides and reels, removal is manual', opts, async (t) => {
  const { app, stop } = await start();
  t.after(stop);
  await scan(app, 'instagram', 'me');
  const cards = await results(app);
  assert.match(cards.trips, /Running away slide 2/);
  assert.match(cards.edits, /Racism and Nazism on screen/);
  assert.match(cards.edits, /Couldn’t read: speech/);
  assert.equal(cards.calm, undefined);
  assert.equal(await app.locator('#remove-all').count(), 0);
  await shot(app, 'instagram');
  await app.getByRole('button', { name: 'Start over' }).click();
  account.instagram = 'noreposts';
  await scan(app, 'instagram', 'noreposts');
  await app.getByText('Couldn’t open the Reposts tab').waitFor({ timeout: 20_000 });
});
