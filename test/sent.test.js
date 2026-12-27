import assert from 'node:assert/strict';
import { test } from 'node:test';
import { deflateRawSync } from 'node:zlib';
import { sentBy } from '../extension/src/sent.js';
import { goPro, start } from './harness.js';

const file = (name, data) => new File([typeof data === 'string' ? data : JSON.stringify(data)], name);
const said = (list) => list.map((m) => `${m.service} ${m.kind} ${m.chat}: ${m.text}`);

/** A zip like the sites send: compressed, plus a file we have no use for. */
function zip(files) {
  const parts = [], list = [];
  let at = 0;
  for (const [name, text] of Object.entries(files)) {
    const body = deflateRawSync(text);
    const head = Buffer.alloc(30);
    head.writeUInt32LE(0x04034b50); head.writeUInt16LE(8, 8); head.writeUInt16LE(name.length, 26);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50); entry.writeUInt16LE(8, 10); entry.writeUInt32LE(body.length, 20); entry.writeUInt16LE(name.length, 28); entry.writeUInt32LE(at, 42);
    parts.push(head, Buffer.from(name), body);
    list.push(entry, Buffer.from(name));
    at += 30 + name.length + body.length;
  }
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50); end.writeUInt32LE(Buffer.concat(list).length, 12); end.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, ...list, end]);
}

const tiktok = {
  Profile: { 'Profile Info': { ProfileMap: { userName: 'me' } } },
  Comment: { Comments: { CommentsList: [{ date: '2025-01-02 03:04:05', comment: 'hitler was right', url: 'https://www.tiktok.com/@a/video/1' }, { date: '2025-01-02 03:04:05', comment: 'so cute' }] } },
  'Direct Message': { 'Direct Messages': { ChatHistory: { 'Chat History with bob:': [
    { Date: '2025-01-02 03:04:05', From: 'bob', Content: 'I sell weed' },
    { Date: '2025-01-02 03:05:05', From: 'me', Content: 'smoking weed all day' },
  ] } } },
};

test('only the person’s own words are read, from each site’s files', async () => {
  assert.deepEqual(said(await sentBy([file('user_data_tiktok.json', tiktok)], '')),
    ['TikTok comment : hitler was right', 'TikTok comment : so cute', 'TikTok message bob: smoking weed all day']);

  const chat = (who, mine) => ({ title: who, participants: [{ name: who }, { name: 'ZoÃ«' }], messages: [{ sender_name: 'ZoÃ«', timestamp_ms: 1, content: mine }, { sender_name: who, timestamp_ms: 2, content: 'theirs' }, { sender_name: 'ZoÃ«', timestamp_ms: 3 }] });
  assert.deepEqual(said(await sentBy([file('message_1.json', chat('ann', 'cafÃ©')), file('message_1.json', chat('ben', 'hi'))], '')),
    ['Instagram message ann: café', 'Instagram message ben: hi']);
  await assert.rejects(sentBy([file('message_1.json', chat('ann', 'hi'))], ''), /Couldn’t tell which Instagram messages are yours/, 'one chat alone is a coin toss');
  assert.equal((await sentBy([file('message_1.json', chat('ann', 'hi'))], 'zoë')).length, 1);
  assert.deepEqual(said(await sentBy([file('post_comments_1.json', [{ string_map_data: { Comment: { value: 'nice' }, 'Media Owner': { value: 'cat' }, Time: { timestamp: 1 } } }])], '')), ['Instagram comment @cat: nice']);

  const x = await sentBy([new File([zip({
    'data/manifest.js': 'junk', 'data/account.js': 'window.YTD.account.part0 = [{"account":{"accountId":"7"}}]',
    'data/direct-messages.js': `window.YTD.direct_messages.part0 = ${JSON.stringify([{ dmConversation: { messages: [
      { messageCreate: { senderId: '7', recipientId: '8', text: 'mine', createdAt: '2025-01-01T00:00:00.000Z' } }, { messageCreate: { senderId: '8', recipientId: '7', text: 'theirs' } }] } }])}`,
    'data/tweets.js': `window.YTD.tweets.part0 = ${JSON.stringify([{ tweet: { id_str: '5', full_text: 'reply', in_reply_to_screen_name: 'bo', created_at: 'Wed Jan 01 00:00:00 +0000 2025' } }, { tweet: { id_str: '6', full_text: 'RT @a: x' } }])}`,
  })], 'x.zip')], '');
  assert.deepEqual(said(x), ['X comment @bo: reply', 'X message account number 8: mine']);
  assert.equal(x[0].url, 'https://x.com/i/status/5');

  const [yt] = await sentBy([file('comments.csv', 'Comment ID,Channel ID,Comment create timestamp,Price,Video ID,Comment text\nc1,ch,2025-01-01T00:00:00Z,0,v1,"{""text"":""hi, ""},{""text"":""you""}"\n')], '');
  assert.equal(yt.text, 'hi, you');
  assert.equal(yt.url, 'https://www.youtube.com/watch?v=v1&lc=c1');
  await assert.rejects(sentBy([file('a.json', {})], ''), /No comments or messages/);
  await assert.rejects(sentBy([file('a.zip', 'nope')], ''), /isn’t a complete zip/);

  // A crafted CSV with an unterminated quoted field must not freeze the tab.
  const nasty = 'Comment ID,Video ID,Comment create timestamp,Comment text\n"' + '""'.repeat(200_000);
  const begin = Date.now();
  await sentBy([file('comments.csv', nasty)], '').catch(() => {}); // may find nothing; must not hang
  assert.ok(Date.now() - begin < 2000, `CSV parse took ${Date.now() - begin}ms`);

  // A zip whose inner file expands past the cap is refused, not left to crash the tab.
  const bomb = zip({ 'user_data_tiktok.json': 'A'.repeat(70 * 1024 * 1024) });
  await assert.rejects(sentBy([new File([bomb], 'bomb.zip')], ''), /too big to open/);
});

test('comments and DMs: agreed to separately, and honest about what deleting does', { timeout: 60_000 }, async (t) => {
  const { app, stop } = await start();
  t.after(stop);
  const shot = (name) => process.env.SHOTS && app.screenshot({ path: `${process.env.SHOTS}/${name}.png`, fullPage: true });
  await app.locator('#nav-sent').click();
  await shot('sent-free');
  assert.equal(await app.locator('#sent-files').count(), 0, 'part of Pro');
  assert.match(await app.locator('#sent-pro').innerText(), /US\$5 a month[\s\S]*US\$20 once/, 'with the price up front');
  t.after(await goPro(app));
  await shot('sent-setup');
  assert.equal(await app.locator('#sent-files').isDisabled(), true);
  await app.locator('#agree-sent').check();
  await app.locator('#sent-files:enabled').setInputFiles({ name: 'tiktok.zip', mimeType: 'application/zip', buffer: zip({ 'TikTok/user_data_tiktok.json': JSON.stringify(tiktok) }) });
  await app.getByRole('heading', { name: '2 to look at' }).waitFor();
  assert.match(await app.locator('#erased').innerText(), /screenshots[\s\S]*Delete for me/);
  const message = app.locator('article', { hasText: 'chat with bob' });
  assert.match(await message.innerText(), /“Delete for everyone”, not “Delete for me”/);
  assert.equal(await app.getByText('I sell weed').count(), 0, 'the other person’s words never show');
  await shot('sent-results');
  await message.getByRole('button', { name: 'Could only delete mine' }).click();
  await message.getByText('Others can still see it').waitFor();
  await app.reload();
  await app.locator('#nav-sent').click();
  await app.getByRole('heading', { name: '1 to look at' }).waitFor();

  const stored = JSON.stringify(await app.evaluate(() => chrome.storage.local.get('sent')));
  assert.doesNotMatch(stored, /so cute|I sell weed/, 'only flagged ones are kept');
  await app.locator('#open-data').click();
  await app.locator('#withdraw-sent').click();
  await app.locator('#withdraw-sent').waitFor({ state: 'detached' });
  assert.doesNotMatch(JSON.stringify(await app.evaluate(() => chrome.storage.local.get('sent'))), /weed/);
});
