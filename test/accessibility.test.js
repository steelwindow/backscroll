import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { goPro, results, scan, signUp, start } from './harness.js';

const AXE = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');

/** Contrast, alt text, labels and the rest of the automatic WCAG A and AA checks. */
async function check(page, name) {
  await page.evaluate(AXE);
  const problems = await page.evaluate(async () =>
    (await axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] })).violations
      .map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((n) => `${n.target} ${n.any[0]?.message ?? ''}`).join(' | ')}`));
  assert.deepEqual(problems, [], name);
}

test('every screen passes the accessibility checks', { timeout: 60_000 }, async (t) => {
  const { app, stop } = await start({ beforeConsent: (page) => check(page, 'welcome'), signUp: false });
  t.after(stop);
  await check(app, 'sign up');
  await signUp(app);
  await check(app, 'setup');
  await app.locator('#nav-sent').click();
  await check(app, 'comments and DMs, free');
  await goPro(app);
  await check(app, 'comments and DMs, Pro');
  await app.locator('#nav-data').click();
  await check(app, 'your data');
  await app.locator('#nav-account').click();
  await check(app, 'account');
  await app.locator('#nav-help').click();
  await app.locator('#ask-refund').first().click();
  await app.locator('#ask-broken').click();
  await check(app, 'help');
  await app.locator('#nav-tiktok').click();
  await app.locator('#depth').fill('2');
  await app.locator('#agree-claude').waitFor();
  await check(app, 'depth');
  await app.locator('#depth').fill('0');
  await app.locator('#agree-claude').waitFor({ state: 'detached' });
  await scan(app, 'tiktok', 'me');
  await results(app);
  await app.getByRole('button', { name: 'Keep', exact: true }).first().click();
  await app.locator('article.done').waitFor();
  await check(app, 'results');
  await app.locator('#remove-all').click();
  await app.locator('#confirm[open]').waitFor();
  await check(app, 'confirm');
  const base = app.url().replace('app.html', '');
  for (const file of ['privacy', 'terms', 'refunds', 'cookies', 'licenses']) {
    await app.goto(`${base}${file}.html`);
    await app.locator('.foot a').first().waitFor();
    await check(app, file);
    for (const link of await app.locator('a[href]:not([href^=mailto])').evaluateAll((as) => as.map((a) => a.href))) {
      assert.equal(await app.evaluate((u) => fetch(u).then((r) => r.ok, () => false), link), true, `${file} links to ${link}`);
    }
  }
});

test('the whole flow works with only a keyboard', { timeout: 60_000 }, async (t) => {
  const { app, stop } = await start();
  t.after(stop);
  const tabTo = async (selector) => {
    for (let i = 0; i < 80; i++) {
      await app.keyboard.press('Tab');
      if (await app.evaluate((s) => document.activeElement.matches(s), selector)) {
        const ring = await app.evaluate(() => getComputedStyle(document.activeElement).outlineStyle);
        assert.notEqual(ring, 'none', `${selector} shows where you are`);
        return;
      }
    }
    assert.fail(`couldn’t reach ${selector} with Tab`);
  };
  await app.reload();
  await tabTo('.skip');
  await app.keyboard.press('Enter');
  await tabTo('#username');
  await app.keyboard.type('me');
  await app.keyboard.press('Enter');
  await results(app);
  await tabTo('#remove-all');
  await app.keyboard.press('Enter');
  await app.locator('#pro[open]').waitFor();
  await app.keyboard.press('Escape');
  await app.locator('#pro[open]').waitFor({ state: 'detached' });
  await tabTo('#keep-1');
  await app.keyboard.press('Space');
  await app.locator('#unkeep-1').waitFor();
  await tabTo('#nav-sent');
  await app.keyboard.press('Enter');
  await app.getByRole('heading', { name: 'Check your comments and DMs' }).waitFor();
});
