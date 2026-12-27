import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EMAIL, goPro, results, scan, start } from './harness.js';

const { openRefunds } = await import('../server/accounts.js');
const shot = (app, name) => process.env.SHOTS && app.screenshot({ path: `${process.env.SHOTS}/${name}.png`, fullPage: true });

test('sign up with an emailed code, spend credits, get help, and ask for a refund', { timeout: 90_000 }, async (t) => {
  const inbox = [];
  let down = true;
  const { app, stop } = await start({
    signUp: false,
    mail: async (m) => { inbox.push(m); },
    check: async (items) => { if (down) throw new Error('down'); return { cost: 0.001, results: items.map(() => []) }; },
  });
  t.after(stop);
  assert.equal(await app.locator('#username').count(), 0, 'nothing works before signing up');
  await shot(app, 'signup');
  await app.locator('#email').fill('x@mailinator.com');
  await app.locator('#password').fill('correct horse');
  await app.locator('#enter').click();
  await app.getByText('not a temporary one').waitFor();
  assert.equal(await app.locator('#password').inputValue(), 'correct horse', 'what was typed stays');
  await app.locator('#email').fill(EMAIL);
  await app.locator('#enter').click();
  await app.locator('#code').fill('000000');
  await app.locator('#enter').click();
  await app.getByText('wrong or too old').waitFor();
  await app.locator('#code').fill(inbox[0].code);
  await app.locator('#enter').click();
  await app.locator('#username').waitFor();

  // The AI is down: word match steps in, and the credits come back.
  await app.locator('#depth').fill('1');
  await app.locator('#agree-claude').check();
  await app.locator('#main form .primary:enabled').waitFor();
  await scan(app, 'tiktok', 'me');
  assert.match((await results(app)).gone, /Looksmaxxing/);
  await app.getByText('Those got word match instead').waitFor();
  await app.locator('#restart').click();
  await app.getByText('You have 300 free credits').waitFor();

  down = false;
  await scan(app, 'tiktok', 'me');
  await results(app);
  await app.getByRole('heading', { name: 'Nothing flagged' }).waitFor();
  await app.locator('#restart').click();
  await app.getByText('You have 200 free credits').waitFor();

  await app.locator('#depth').fill('3');
  await app.locator('#not-enough').waitFor();
  assert.equal(await app.getByRole('button', { name: 'Scan my reposts' }).isDisabled(), true);
  await goPro(app, 'monthly');
  await app.getByText('This scan uses 3 checks, even if nothing is found. You have 4 checks and 200 free credits.').waitFor();
  await shot(app, 'depth-pro');
  await app.locator('#nav-account').click();
  await shot(app, 'account');

  await app.locator('#nav-help').click();
  assert.equal(await app.locator('main input, main textarea').count(), 0, 'nothing to type into');
  await app.locator('#ask-refund').click();
  await app.locator('#ask-broken').click();
  await shot(app, 'help');
  await app.getByRole('button', { name: 'Ask for a refund' }).click();
  await app.getByText('You’ve asked for a refund').waitFor();
  assert.deepEqual(openRefunds().map((r) => [r.email, r.reason]), [[EMAIL, 'broken']]);

  // Every answer opens, and every question leads somewhere that exists.
  const { START, TOPICS } = await import('../extension/src/support.js');
  for (const id of [...START, ...Object.values(TOPICS).flatMap((x) => x.next)]) assert.ok(TOPICS[id], id);
  assert.deepEqual(Object.keys(TOPICS).filter((id) => ![...START, ...Object.values(TOPICS).flatMap((x) => x.next)].includes(id)), []);

  await app.locator('#nav-account').click();
  await app.locator('#sign-out').click();
  await app.getByRole('heading', { name: 'Sign in' }).waitFor();
  await app.locator('#to-reset').click();
  await app.locator('#email').fill(EMAIL);
  await app.locator('#password').fill('a new password');
  await app.locator('#enter').click();
  await app.locator('#code').waitFor();
  await app.locator('#code').fill(inbox.at(-1).code);
  await app.locator('#enter').click();
  await app.locator('#username').waitFor();
});
