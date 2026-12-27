import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';

process.env.BACKSCROLL_DATA = join(mkdtempSync(join(tmpdir(), 'backscroll-')), 'accounts.json');
const { makeServer } = await import('./server.js');
const { addCredits, closeRefund, openRefunds, setPlan, MAX_POSTS } = await import('./accounts.js');
const { toResults } = await import('./check.js');

const item = { segments: [{ where: 'Caption', text: 'hello' }] };
const inbox = [];
const depths = [];
let fail = false;
const servers = [];
const listen = async (options) => {
  const server = makeServer({ tries: 1000, ...options });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  servers.push(server);
  const base = `http://127.0.0.1:${server.address().port}`;
  return async (route, body, token) => {
    const [method, path] = route.split(' ');
    const res = await fetch(base + path, { method, headers: token ? { authorization: `Bearer ${token}` } : {}, body: body && JSON.stringify(body) });
    return { status: res.status, body: await res.json() };
  };
};
let call; // email is checked
let plain; // email isn't set up
before(async () => {
  const check = async (items, categories, depth) => {
    depths.push(depth);
    if (fail) throw new Error('down');
    return items.map(() => []);
  };
  call = await listen({ check, mail: async (m) => { inbox.push(m); } });
  plain = await listen({ check, mail: null });
});
after(() => servers.forEach((s) => s.close()));

const password = 'correct horse';
const join_ = async (email) => (await plain('POST /v1/signup', { email, password })).body.token;
const account = async (token) => (await plain('GET /v1/account', null, token)).body;

test('sign-up needs the emailed code, and gives 300 credits once', async () => {
  const email = 'Ann.B@gmail.com';
  assert.deepEqual((await call('POST /v1/signup', { email, password })).body, { verify: true });
  assert.equal((await call('POST /v1/signin', { email, password })).body.token, undefined, 'not before the code');
  const { code, to } = inbox.at(-1);
  assert.equal(to, email);
  assert.equal((await call('POST /v1/code', { email, code: code === '000000' ? '111111' : '000000' })).status, 400);
  const { token } = (await call('POST /v1/code', { email, code })).body;
  assert.equal((await account(token)).credits, 300);
  assert.equal((await call('POST /v1/code', { email, code })).status, 400, 'a code works once');
  assert.equal((await call('POST /v1/signup', { email: 'annb+again@gmail.com', password })).status, 409, 'same inbox, same account');
  assert.ok((await call('POST /v1/signin', { email, password })).body.token);

  await call('DELETE /v1/account', null, token);
  assert.equal((await call('GET /v1/account', null, token)).status, 401);
  assert.doesNotMatch(readFileSync(process.env.BACKSCROLL_DATA, 'utf8'), /Ann\.B/i, 'the address is gone');
  await call('POST /v1/signup', { email, password });
  const again = (await call('POST /v1/code', { email, code: inbox.at(-1).code })).body.token;
  assert.equal((await account(again)).credits, 0, 'no second lot of free credits');
});

test('a code stops working after five wrong guesses', async () => {
  const email = 'guess@example.com';
  await call('POST /v1/signup', { email, password });
  const { code } = inbox.at(-1);
  for (let i = 0; i < 5; i++) await call('POST /v1/code', { email, code: code === '000000' ? '111111' : '000000' });
  assert.equal((await call('POST /v1/code', { email, code })).status, 400);
});

test('resetting a password needs the code, signs out other devices, and never says who has an account', async () => {
  const email = 'reset@example.com';
  const old = await join_(email);
  const before = inbox.length;
  assert.deepEqual((await call('POST /v1/reset', { email: 'nobody@example.com', password })).body, { verify: true });
  assert.equal(inbox.length, before);
  assert.deepEqual((await call('POST /v1/reset', { email, password: 'brand new one' })).body, { verify: true });
  assert.equal((await plain('POST /v1/signin', { email, password: 'brand new one' })).status, 401, 'not until the code');
  assert.ok((await call('POST /v1/code', { email, code: inbox.at(-1).code })).body.token);
  assert.equal((await account(old)).error, 'You’ve been signed out. Sign in again.');
  assert.equal((await plain('POST /v1/signin', { email, password })).status, 401);
  assert.ok((await plain('POST /v1/signin', { email, password: 'brand new one' })).body.token);
});

test('without email set up, sign-up works but can’t take over an account', async () => {
  const token = await join_('first@example.com');
  assert.deepEqual([(await account(token)).verified, (await account(token)).credits], [false, 300]);
  assert.equal((await plain('POST /v1/signup', { email: 'first@example.com', password: 'something else' })).status, 409);
  assert.equal((await plain('POST /v1/reset', { email: 'first@example.com', password })).status, 503);
  await plain('POST /v1/signout', {}, token);
  assert.equal((await plain('GET /v1/account', null, token)).status, 401);
});

test('bad sign-ups are refused, and too many tries are stopped', async () => {
  for (const [body, says] of [
    [{ email: 'nope', password }, /email address/], [{ email: 'a@mailinator.com', password }, /temporary/], [{ email: 'a@example.com', password: 'short' }, /8 characters/], [{}, /format|email/i],
  ]) assert.match((await plain('POST /v1/signup', body)).body.error, says);
  assert.equal((await plain('POST /v1/signin', { email: '__proto__@x.co', password })).status, 401);
  const strict = await listen({ tries: 3 });
  for (let i = 0; i < 3; i++) assert.equal((await strict('POST /v1/signin', { email: 'a@example.com', password })).status, 401);
  assert.equal((await strict('POST /v1/signin', { email: 'a@example.com', password })).status, 429);
});

test('free: each depth costs 100 credits more, and it stops when they run out', async () => {
  const token = await join_('free@example.com');
  const one = await plain('POST /v1/scan', { platform: 'tiktok', depth: 1 }, token);
  assert.deepEqual([one.body.credits, one.body.checks], [100, 0]);
  assert.equal((await plain('POST /v1/scan', { platform: 'tiktok', depth: 3 }, token)).status, 402);
  assert.equal((await account(token)).credits, 200, 'a refused scan costs nothing');
  const two = await plain('POST /v1/scan', { platform: 'x', depth: 2 }, token);
  assert.equal((await account(token)).credits, 0);
  await plain('POST /v1/check', { scan: two.body.scan, categories: ['hate'], items: [item] }, token);
  assert.equal(depths.at(-1), 2);
  assert.equal((await plain('POST /v1/scan', { platform: 'x', depth: 4 }, token)).status, 400);
});

test('paid plans: 4 checks a month for each app, then credits', async (t) => {
  for (const plan of ['monthly', 'lifetime']) {
    const email = `${plan}@example.com`;
    const token = await join_(email);
    setPlan(email, plan);
    assert.equal((await plain('POST /v1/scan', { platform: 'tiktok', depth: 3 }, token)).body.checks, 3);
    const mixed = (await plain('POST /v1/scan', { platform: 'tiktok', depth: 3 }, token)).body;
    assert.deepEqual([mixed.checks, mixed.credits], [1, 200], 'the last check, then credits');
    assert.deepEqual((await account(token)).checksLeft, { tiktok: 0, instagram: 4, x: 4, youtube: 4, reddit: 4 });
  }
  assert.equal(addCredits('monthly@example.com', 500), 600);
  const token = (await plain('POST /v1/signin', { email: 'monthly@example.com', password })).body.token;
  const life = (await plain('POST /v1/signin', { email: 'lifetime@example.com', password })).body.token;
  const later = Date.now() + 40 * 86_400_000;
  t.mock.method(Date, 'now', () => later);
  const ended = await account(token);
  assert.deepEqual([ended.plan, ended.removeAll, ended.credits], ['free', false, 600], 'bought credits outlast the plan');
  assert.equal((await account(life)).plan, 'lifetime');
  addCredits('monthly@example.com', 0);
  assert.doesNotMatch(readFileSync(process.env.BACKSCROLL_DATA, 'utf8'), /"depth"/, 'details of old scans are gone after a day');
  setPlan('monthly@example.com', 'monthly');
  assert.equal((await account(token)).plan, 'monthly');
});

test('a check comes back if nothing was looked at, but not otherwise', async () => {
  const token = await join_('back@example.com');
  const open = async () => (await plain('POST /v1/scan', { platform: 'reddit', depth: 1 }, token)).body.scan;
  let scan = await open();
  fail = true;
  assert.equal((await plain('POST /v1/check', { scan, categories: ['hate'], items: [item] }, token)).status, 502);
  fail = false;
  assert.equal((await plain('POST /v1/cancel', { scan }, token)).body.returned, true);
  assert.equal((await plain('POST /v1/cancel', { scan }, token)).body.returned, false, 'only once');
  assert.equal((await account(token)).credits, 300);
  scan = await open();
  // Cancelling while a check is running must not make it free.
  const [, cancelled] = await Promise.all([plain('POST /v1/check', { scan, categories: ['hate'], items: [item] }, token), new Promise((r) => setTimeout(r, 30)).then(() => plain('POST /v1/cancel', { scan }, token))]);
  assert.equal(cancelled.body.returned, false);
  assert.equal((await account(token)).credits, 200);
});

test('nobody can overspend, go past the post limit, or use someone else’s scan', async () => {
  const token = await join_('greedy@example.com');
  const opened = await Promise.all(Array.from({ length: 12 }, () => plain('POST /v1/scan', { platform: 'tiktok', depth: 1 }, token)));
  assert.equal(opened.filter((r) => r.status === 200).length, 3);
  assert.equal((await account(token)).credits, 0);
  const { scan } = opened.find((r) => r.status === 200).body;
  const checks = await Promise.all(Array.from({ length: MAX_POSTS / 10 + 5 }, () => plain('POST /v1/check', { scan, categories: ['hate'], items: Array(10).fill(item) }, token)));
  assert.equal(checks.filter((r) => r.status === 200).length, MAX_POSTS / 10);
  const other = await join_('other@example.com');
  for (const id of [scan, '__proto__', 'nope']) assert.equal((await plain('POST /v1/check', { scan: id, categories: ['hate'], items: [item] }, other)).status, 410);
  assert.equal((await plain('POST /v1/check', { scan, categories: ['nonsense'], items: [item] }, token)).status, 400);
});

test('refunds are asked for by picking a reason, one at a time', async () => {
  const token = await join_('refund@example.com');
  assert.equal((await plain('POST /v1/refund', { reason: 'because' }, token)).status, 400);
  assert.equal((await plain('POST /v1/refund', { reason: 'broken' }, token)).status, 200);
  assert.equal((await plain('POST /v1/refund', { reason: 'twice' }, token)).status, 409);
  assert.equal(openRefunds().find((r) => r.email === 'refund@example.com').reason, 'broken');
  closeRefund('refund@example.com', 'declined');
  assert.equal((await account(token)).refunds[0].status, 'declined');
});

test('passwords, codes and sessions are only stored scrambled', async () => {
  const token = await join_('secret@example.com');
  const file = readFileSync(process.env.BACKSCROLL_DATA, 'utf8');
  assert.equal([password, token, token.slice(3)].some((s) => file.includes(s)), false);
});

test('a repost Claude skipped is an error, not a pass', () => {
  assert.throws(() => toResults({ reposts: [] }, [item], ['hate']), /no verdict/);
});

test('findings outside the requested categories are dropped', () => {
  const finding = (category) => ({ category, segment: 0, quote: 'hello', critical: false });
  const out = toResults({ reposts: [{ number: 0, findings: [finding('hate'), finding('politics')] }] }, [item], ['hate']);
  assert.deepEqual(out, [[{ category: 'hate', where: 'Caption', quote: 'hello', critical: false }]]);
});
