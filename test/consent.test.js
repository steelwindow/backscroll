import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { results, scan, start } from './harness.js';

process.env.BACKSCROLL_KEYS = join(mkdtempSync(join(tmpdir(), 'backscroll-')), 'keys.json');
const { makeServer } = await import('../server/server.js');
const { createKey } = await import('../server/keys.js');
const shot = (app, name) => process.env.SHOTS && app.screenshot({ path: `${process.env.SHOTS}/${name}.png`, fullPage: true });

test('nothing runs without consent, and the Claude check needs its own', { timeout: 60_000 }, async (t) => {
  const sent = [];
  const server = makeServer({
    check: async (items) => {
      sent.push(...items);
      return items.map((i) => (/cute dance/.test(JSON.stringify(i)) ? [{ category: 'other', where: 'Caption', quote: 'cute dance', critical: false }] : []));
    },
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const { app, stop } = await start({
    beforeConsent: async (page) => {
      await shot(page, 'consent');
      assert.equal(await page.locator('.consent input:checked').count(), 0, 'nothing pre-ticked');
      assert.equal(await page.locator('#agree').isDisabled(), true);
      assert.equal(await page.locator('#username').count(), 0);
    },
  });
  t.after(async () => { await stop(); server.close(); });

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
  await app.locator('#open-settings').click();
  await app.locator('#settings [name=key]').fill(createKey('plus'));
  await app.locator('#settings [name=server]').fill('http://evil.example');
  await app.getByRole('button', { name: 'Save key' }).click();
  await app.getByText('has to start with https').waitFor();
  await app.locator('#settings [name=server]').fill(`http://127.0.0.1:${server.address().port}`);
  await app.getByRole('button', { name: 'Save key' }).click();
  await app.getByText('only works if you agree').waitFor();
  await shot(app, 'license');
  await app.locator('#settings [name=claude]').check();
  await app.getByRole('button', { name: 'Save key' }).click();
  await app.locator('#settings').waitFor({ state: 'hidden' });

  await scan(app, 'tiktok', 'me');
  const cards = await results(app);
  assert.match(cards.dance, /Other controversial opinions caption: “?cute dance/);
  assert.match(cards.edits, /Your watch words caption/, 'watch words work alongside Claude');
  assert.equal(cards.gone, undefined, 'Claude’s answer is used, not the word list');
  assert.equal(sent.length, 5);
  assert.doesNotMatch(JSON.stringify(sent), /https?:|@me|"author"|Kingston/, 'only words are sent');

  await app.locator('#open-data').click();
  await shot(app, 'data');
  assert.match(await app.locator('.facts').innerText(), /I’m 18 or older[\s\S]*sent to the Backscroll server/);
  const [file] = await Promise.all([app.waitForEvent('download'), app.locator('#download').click()]);
  const data = JSON.parse(readFileSync(await file.path(), 'utf8'));
  assert.equal(data.settings.key, '(hidden)');
  assert.match(data.consent.claude.text, /Anthropic/);
  assert.equal(data.scans.tiktok.items.some((i) => 'segments' in i), false, 'full text is not kept');

  await app.locator('#withdraw-claude').click();
  await app.locator('#nav-tiktok').click();
  await app.locator('#restart').click();
  await scan(app, 'tiktok', 'me');
  assert.match((await results(app)).gone, /Looksmaxxing/, 'back to the word list');
  assert.equal(sent.length, 5, 'nothing sent after withdrawing');

  app.on('dialog', (d) => d.accept());
  await app.locator('#open-data').click();
  await app.locator('#delete').click();
  await app.getByRole('heading', { name: 'Before Backscroll reads anything' }).waitFor();
});
