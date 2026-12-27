import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { results, scan, start } from './harness.js';

const shot = (app, name) => process.env.SHOTS && app.screenshot({ path: `${process.env.SHOTS}/${name}.png`, fullPage: true });

test('nothing runs without consent, and the Claude check needs its own', { timeout: 60_000 }, async (t) => {
  const sent = [];
  const depths = [];
  const { app, stop } = await start({
    check: async (items, categories, { depth }) => {
      sent.push(...items);
      depths.push(depth);
      return { cost: 0.001, results: items.map((i) => (/cute dance/.test(JSON.stringify(i)) ? [{ category: 'other', where: 'Caption', quote: 'cute dance', critical: false }] : [])) };
    },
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
  assert.match(await app.locator('#depth-cost').innerText(), /^Free/, 'the slider starts on free');
  await app.locator('#depth').fill('2');
  await app.getByText('This scan uses 200 free credits, even if nothing is found. You have 300 free credits.').waitFor();
  const go = app.getByRole('button', { name: 'Scan my reposts' });
  await app.locator('#username').fill('me');
  assert.equal(await go.isDisabled(), true, 'the AI check is agreed to separately');
  await app.locator('#agree-claude').check();
  await app.locator('#main form .primary:enabled').waitFor();
  await shot(app, 'depth');

  await scan(app, 'tiktok', 'me');
  const cards = await results(app);
  assert.match(cards.dance, /Other controversial opinions caption: “?cute dance/);
  assert.match(cards.edits, /Your watch words caption/, 'watch words work alongside Claude');
  assert.equal(cards.gone, undefined, 'Claude’s answer is used, not the word list');
  assert.equal(sent.length, 5);
  assert.deepEqual([...new Set(depths)], [2]);
  assert.doesNotMatch(JSON.stringify(sent), /https?:|@me|"author"|Kingston/, 'only words are sent');

  await app.locator('#nav-data').click();
  await shot(app, 'data');
  assert.match(await app.locator('.facts').innerText(), /I’m 18 or older\.[\s\S]*sent to the Backscroll server/);
  const [file] = await Promise.all([app.waitForEvent('download'), app.locator('#download').click()]);
  const data = JSON.parse(readFileSync(await file.path(), 'utf8'));
  assert.equal(data.settings.token, '(hidden)');
  assert.match(data.consent.claude.text, /Anthropic/);
  assert.equal(data.scans.tiktok.items.some((i) => 'segments' in i), false, 'full text is not kept');
  assert.equal(data.scans.tiktok.items.some((i) => i.status === 'clear' && (i.caption || i.cover)), false, 'nothing extra is kept about harmless posts');

  await app.locator('#withdraw-claude').click();
  await app.locator('#nav-tiktok').click();
  await app.locator('#restart').click();
  await app.locator('#depth-cost').getByText('Free').waitFor();
  await scan(app, 'tiktok', 'me');
  assert.match((await results(app)).gone, /Looksmaxxing/, 'back to the word list');
  assert.equal(sent.length, 5, 'nothing sent after withdrawing');

  app.on('dialog', (d) => d.accept());
  await app.locator('#nav-account').click();
  await app.locator('#delete-account').click();
  await app.getByRole('heading', { name: 'Sign in' }).waitFor();
  const { accounts } = JSON.parse(readFileSync(process.env.BACKSCROLL_DATA, 'utf8'));
  assert.deepEqual(accounts, {}, 'gone from the server too');
  await app.locator('#nav-data').click();
  await app.locator('#delete').click();
  await app.getByRole('heading', { name: 'Before Backscroll reads anything' }).waitFor();
});
