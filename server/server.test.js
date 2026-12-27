import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';

process.env.BACKSCROLL_DATA = join(mkdtempSync(join(tmpdir(), 'backscroll-')), 'accounts.json');
const { makeServer } = await import('./server.js');
const { addCredits, closeRefund, openRefunds, setPlan, spending, CAP, FREE_BUDGET, FREE_CAP, MAX_POSTS, PRICES } = await import('./accounts.js');
const { costOf, estimate, toResults } = await import('./check.js');

const item = { segments: [{ where: 'Caption', text: 'hello' }] };
const inbox = [];
const scans = [];
let fail = false;
let cost = 0.001;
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
  const check = async (items, categories, scan) => {
    scans.push(scan);
    await new Promise((r) => setTimeout(r, 60));
    if (fail) throw Object.assign(new Error('down'), { cost: fail.cost });
    return { cost, results: items.map(() => []) };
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
  assert.equal((await account(token)).freeCredits, 300);
  assert.equal((await call('POST /v1/code', { email, code })).status, 400, 'a code works once');
  assert.equal((await call('POST /v1/signup', { email: 'annb+again@gmail.com', password })).status, 409, 'same inbox, same account');
  assert.ok((await call('POST /v1/signin', { email, password })).body.token);

  await call('DELETE /v1/account', null, token);
  assert.equal((await call('GET /v1/account', null, token)).status, 401);
  assert.doesNotMatch(readFileSync(process.env.BACKSCROLL_DATA, 'utf8'), /Ann\.B/i, 'the address is gone');
  await call('POST /v1/signup', { email, password });
  const again = (await call('POST /v1/code', { email, code: inbox.at(-1).code })).body.token;
  assert.equal((await account(again)).freeCredits, 0, 'no second lot of free credits');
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
  assert.deepEqual([(await account(token)).verified, (await account(token)).freeCredits], [false, 300]);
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

const scan_ = (depth, token) => plain('POST /v1/scan', { depth }, token);
const ask = (scan, token, n = 1) => plain('POST /v1/check', { scan, categories: ['hate'], items: Array(n).fill(item) }, token);

test('every sale makes money, even if every check costs its cap', () => {
  // The dearest fees found: about 29% of US$5 and 17% of US$20.
  const kept = { 5: 3.55, 20: 16.62 };
  for (const [name, { usd, checks }] of Object.entries(PRICES)) assert.ok(kept[usd] - checks * CAP > 0.5, name);
  assert.ok(3 * FREE_CAP < 0.151, 'what one new free account can cost');
});

test('free: each depth costs 100 credits more, uses the cheaper AI, and stops when they run out', async () => {
  const token = await join_('free@example.com');
  assert.equal((await scan_(1, token)).status, 200);
  assert.equal((await account(token)).freeCredits, 200);
  assert.equal((await scan_(3, token)).status, 402);
  assert.equal((await account(token)).freeCredits, 200, 'a refused scan costs nothing');
  const { scan } = (await scan_(2, token)).body;
  assert.equal((await account(token)).freeCredits, 0);
  await ask(scan, token);
  assert.deepEqual(scans.at(-1), { depth: 2, free: true });
  assert.equal((await scan_(4, token)).status, 400);
});

test('paid: a set number of checks for each purchase, then bought credits', async (t) => {
  const email = 'paid@example.com';
  const token = await join_(email);
  setPlan(email, 'monthly');
  const { scan } = (await scan_(3, token)).body;
  await ask(scan, token);
  assert.deepEqual(scans.at(-1), { depth: 3, free: false });
  assert.equal((await account(token)).checks, 1);
  addCredits(email, 500);
  await scan_(3, token);
  assert.deepEqual([(await account(token)).checks, (await account(token)).credits, (await account(token)).freeCredits], [0, 300, 300], 'the last check, then bought credits');
  setPlan(email, 'monthly');
  assert.equal((await account(token)).checks, 4, 'renewing adds four');

  const life = await join_('life@example.com');
  setPlan('life@example.com', 'lifetime');
  assert.equal((await account(life)).checks, 20);
  assert.throws(() => setPlan('life@example.com', 'monthly'), /already have lifetime/);

  const later = Date.now() + 80 * 86_400_000;
  t.mock.method(Date, 'now', () => later);
  const ended = await account(token);
  assert.deepEqual([ended.plan, ended.removeAll, ended.checks, ended.credits], ['free', false, 0, 300], 'bought credits outlast the plan');
  assert.equal((await account(life)).checks, 20, 'lifetime checks don’t run out, and don’t refill');
  setPlan(email, 'monthly');
  assert.equal((await account(token)).checks, 4, 'old checks don’t come back');
  assert.doesNotMatch(readFileSync(process.env.BACKSCROLL_DATA, 'utf8'), /"depth"/, 'details of old scans are gone after a day');
});

test('a check never costs more than its cap', async () => {
  const email = 'long@example.com';
  const token = await join_(email);
  setPlan(email, 'monthly');
  const before = Number(spending()[0]['all AI checks']);
  const { scan } = (await scan_(1, token)).body;
  cost = 0.1; // each request really costs this much
  const answers = [];
  for (let i = 0; i < 9; i++) answers.push((await ask(scan, token, 10)).status);
  cost = 0.001;
  const good = answers.filter((s) => s === 200).length;
  assert.ok(good >= 4 && good * 0.1 <= CAP, `${good} went through`);
  assert.equal(answers.at(-1), 402);
  assert.ok(Number(spending()[0]['all AI checks']) - before <= CAP + 0.01);
});

test('free credits stop for everyone once they’ve cost the month’s budget', async () => {
  const opened = [];
  for (let i = 0; opened.at(-1)?.status !== 503 && i < 60; i++) opened.push(await scan_(3, await join_(`many${i}@example.com`)));
  assert.equal(opened.at(-1).status, 503);
  assert.ok((opened.length - 1) * 3 * FREE_CAP <= FREE_BUDGET);
  const email = 'payer@example.com';
  const token = await join_(email);
  setPlan(email, 'monthly');
  assert.equal((await scan_(1, token)).status, 200, 'paying customers aren’t affected');
});

test('a check comes back if nothing was looked at, but not otherwise', async () => {
  const email = 'back@example.com';
  const token = await join_(email);
  setPlan(email, 'monthly');
  const cancel = async (scan) => (await plain('POST /v1/cancel', { scan }, token)).body.returned;
  let { scan } = (await scan_(1, token)).body;
  fail = {};
  assert.equal((await ask(scan, token)).status, 502);
  assert.equal(await cancel(scan), true);
  assert.equal(await cancel(scan), false, 'only once');
  assert.equal((await account(token)).checks, 4);
  // Failures that cost money are only given back three times a month.
  fail = { cost: 0.01 };
  const back = [];
  for (let i = 0; i < 4; i++) {
    ({ scan } = (await scan_(1, token)).body);
    await ask(scan, token);
    back.push(await cancel(scan));
  }
  fail = false;
  assert.deepEqual(back, [true, true, true, false]);
  // Cancelling while a check is running must not make it free.
  ({ scan } = (await scan_(1, token)).body);
  const running = ask(scan, token);
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(await cancel(scan), false);
  assert.equal((await running).status, 200);
  assert.equal((await account(token)).checks, 2);
});

test('nobody can overspend, go past the post limit, or use someone else’s scan', async () => {
  const email = 'greedy@example.com';
  const token = await join_(email);
  setPlan(email, 'monthly');
  const opened = await Promise.all(Array.from({ length: 12 }, () => scan_(3, token)));
  assert.equal(opened.filter((r) => r.status === 200).length, 1);
  const { scan } = opened.find((r) => r.status === 200).body;
  let done = 0;
  for (let i = 0; i < MAX_POSTS / 10 + 3; i++) done += (await ask(scan, token, 10)).status === 200;
  assert.equal(done, MAX_POSTS / 10);
  const other = await join_('other@example.com');
  for (const id of [scan, '__proto__', 'nope']) assert.equal((await ask(id, other)).status, 410);
  assert.equal((await plain('POST /v1/check', { scan, categories: ['nonsense'], items: [item] }, token)).status, 400);
});

test('costs are counted from the bill, including a model that declined first', () => {
  assert.equal(costOf({ model: 'claude-opus-5-6', usage: { input_tokens: 1e6, output_tokens: 1e6 } }), 24);
  assert.equal(costOf({ model: 'claude-opus-4-8', usage: { input_tokens: 1, output_tokens: 1, iterations: [
    { model: 'claude-opus-5-6', input_tokens: 1e6, output_tokens: 0 }, { model: 'claude-opus-4-8', input_tokens: 1e6, output_tokens: 1e6 }] } }), 34);
  assert.ok(estimate([item], ['hate'], { depth: 1, free: true }) < FREE_CAP / 10);
  assert.ok(estimate(Array(10).fill(item), ['hate'], { depth: 1, free: false }) < CAP / 4);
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
