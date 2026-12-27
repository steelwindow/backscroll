import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';

process.env.BACKSCROLL_KEYS = join(mkdtempSync(join(tmpdir(), 'backscroll-')), 'keys.json');
const { makeServer } = await import('./server.js');
const { createKey, renewKey } = await import('./keys.js');
const { toResults } = await import('./check.js');

let base, server, key, fail = false;
const item = { segments: [{ where: 'Caption', text: 'hello' }] };

before(async () => {
  key = createKey('monthly');
  server = makeServer({
    check: async (items) => {
      if (fail) throw new Error('down');
      return items.map(() => []);
    },
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

const call = async (path, body, k = key) => {
  const res = await fetch(base + path, {
    method: body ? 'POST' : 'GET',
    headers: { authorization: `Bearer ${k}` },
    body: body && JSON.stringify(body),
  });
  return { status: res.status, body: await res.json() };
};

test('rejects unknown keys', async () => {
  assert.equal((await call('/v1/plan', null, 'nope')).status, 401);
});

test('checks count against the plan, failed ones do not', async () => {
  assert.equal((await call('/v1/plan')).body.left, 500);
  assert.deepEqual((await call('/v1/check', { categories: ['hate'], items: [item, item] })).body.results, [[], []]);
  assert.equal((await call('/v1/plan')).body.left, 498);
  fail = true;
  assert.equal((await call('/v1/check', { categories: ['hate'], items: [item] })).status, 502);
  fail = false;
  assert.equal((await call('/v1/plan')).body.left, 498);
});

test('rejects malformed requests', async () => {
  assert.equal((await call('/v1/check', { categories: ['nonsense'], items: [item] })).status, 400);
  assert.equal((await call('/v1/check', { categories: ['hate'], items: [] })).status, 400);
});

test('a repost Claude skipped is an error, not a pass', () => {
  assert.throws(() => toResults({ reposts: [] }, [item], ['hate']), /no verdict/);
});

test('findings outside the requested categories are dropped', () => {
  const finding = (category) => ({ category, segment: 0, quote: 'hello', critical: false });
  const out = toResults({ reposts: [{ number: 0, findings: [finding('hate'), finding('politics')] }] }, [item], ['hate']);
  assert.deepEqual(out, [[{ category: 'hate', where: 'Caption', quote: 'hello', critical: false }]]);
});

test('a monthly key runs out and can be renewed, a lifetime key never does', async (t) => {
  const lifetime = createKey('lifetime');
  assert.throws(() => createKey('free'), /Unknown plan/);
  assert.throws(() => renewKey(lifetime), /never runs out/);
  assert.equal((await call('/v1/plan')).body.removeAll, true);
  const later = Date.now() + 40 * 86_400_000;
  t.mock.method(Date, 'now', () => later);
  assert.equal((await call('/v1/plan')).status, 402);
  assert.equal((await call('/v1/check', { categories: ['hate'], items: [item] })).status, 402);
  assert.equal((await call('/v1/plan', null, lifetime)).body.removeAll, true);
  renewKey(key);
  assert.equal((await call('/v1/plan')).status, 200);
});

test('someone can have their key and its record deleted', async () => {
  const mine = createKey('lifetime');
  const res = await fetch(`${base}/v1/key`, { method: 'DELETE', headers: { authorization: `Bearer ${mine}` } });
  assert.equal(res.status, 200);
  assert.equal((await call('/v1/plan', null, mine)).status, 401);
  assert.equal((await call('/v1/plan')).status, 200, 'other keys are untouched');
});
