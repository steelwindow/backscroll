import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { results, scan, start } from './harness.js';

const shot = (app, name) => process.env.SHOTS && app.screenshot({ path: `${process.env.SHOTS}/${name}.png`, fullPage: true });

test('nothing runs without consent, and everything can be taken back', { timeout: 60_000 }, async (t) => {
  const { app, stop } = await start({
    beforeConsent: async (page) => {
      await shot(page, 'consent');
      assert.equal(await page.locator('.consent input:checked').count(), 0, 'nothing pre-ticked');
      assert.equal(await page.locator('#agree').isDisabled(), true);
      assert.equal(await page.locator('#username').count(), 0);
      await page.locator('#cookie-notice').getByText('sets no cookies').waitFor();
      for (const id of ['terms', 'sensitive']) await page.locator(`#agree-${id}`).check();
      await page.locator('#age-child').check();
      await page.getByText('isn’t for anyone under 13').waitFor();
      assert.equal(await page.locator('#agree').isDisabled(), true, 'under 13 stops here');
      await page.locator('#age-teen').check();
      assert.equal(await page.locator('#agree').isDisabled(), true, 'a parent has to agree');
      await page.locator('#agree-parent').check();
      assert.equal(await page.locator('#agree').isDisabled(), false);
      await shot(page, 'teen');
      await page.locator('#age-child').check();
      assert.equal(await page.locator('#agree').isDisabled(), true, 'changing the age clears it');
      assert.deepEqual(await page.evaluate(() => chrome.storage.local.get(['consent', 'scans'])), {}, 'nothing saved yet');
    },
  });
  t.after(stop);

  await app.locator('#preset-travel').click();
  await app.locator('#preset-travel[aria-pressed=true]').waitFor(); // redrawn on the next frame
  assert.equal(await app.locator('#cat-overstay').isChecked(), true);
  assert.equal(await app.locator('#cat-employer').isChecked(), false);
  await app.getByText('list your accounts truthfully').waitFor();
  await shot(app, 'travel');
  await app.locator('#preset-all').click();
  await app.locator('#preset-all[aria-pressed=true]').waitFor(); // redrawn on the next frame
  assert.equal(await app.locator('#cat-employer').isChecked(), true);

  await app.locator('#watch').fill('Kingston College, wait for it');
  await scan(app, 'tiktok', 'me');
  assert.match((await results(app)).edits, /Your watch words caption/);

  await app.locator('#nav-data').click();
  await shot(app, 'data');
  assert.match(await app.locator('.facts').innerText(), /I’m 18 or older\./);
  const [file] = await Promise.all([app.waitForEvent('download'), app.locator('#download').click()]);
  const data = JSON.parse(readFileSync(await file.path(), 'utf8'));
  assert.match(data.consent.terms.text, /only check accounts that are mine/);
  assert.equal(data.scans.tiktok.items.some((i) => 'segments' in i), false, 'full text is not kept');
  assert.equal(data.scans.tiktok.items.some((i) => i.status === 'clear' && (i.caption || i.cover)), false, 'nothing extra is kept about harmless posts');

  app.on('dialog', (d) => d.accept());
  await app.locator('#delete').click();
  await app.getByRole('heading', { name: 'Before Backscroll reads anything' }).waitFor();
});
