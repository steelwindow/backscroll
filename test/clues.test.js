import assert from 'node:assert/strict';
import { test } from 'node:test';
import { codesIn, followClues } from '../extension/src/clues.js';
import { CATEGORIES } from '../extension/src/rules.js';
import { results, scan, start } from './harness.js';
import { account } from './sites.js';

const all = CATEGORIES.map((c) => c.id);
const about = (...segments) => followClues(segments.map(([where, text]) => ({ where, text })), all);

test('capitals hidden in a word are read', () => {
  for (const text of ['jokER', 'the jokER era', 'supERior']) assert.ok(codesIn(text).some((c) => c.category === 'terror' && /Elliot/.test(c.means)), text);
  for (const text of ['joker', 'JOKER', 'Joker', 'The jokers', 'iPhone', 'McDonald', 'YouTube']) assert.deepEqual(codesIn(text), [], text);
});

test('codes that depend on capitals or symbols need them', () => {
  for (const text of ['41 days left', 'battery at 41', 'my hero', 'tcc']) assert.deepEqual(codesIn(text).filter((c) => /%|[A-Z]{2}/.test(c.term)), [], text);
});

test('one weak hint is nothing, two are listed with the reasons', () => {
  assert.deepEqual(about(['Caption', 'the grapes of wrath']), []);
  assert.deepEqual(about(['Caption', 'my outfit'], ['Sound', 'Pumped Up Kicks']), []);
  const [f] = about(['Mirrored words', 'WRATH'], ['Caption', 'rampaging again'], ['Sound', 'Pumped Up Kicks']);
  assert.equal(f.category, 'terror');
  assert.match(f.unsure, /WRATH|wrath/);
  assert.match(f.unsure, /could also be harmless/);
});

test('commenters who agree count, and a rude few don’t', () => {
  const comments = (...texts) => texts.map((t) => ['Comments', t]);
  assert.equal(about(['Caption', 'fit check'], ...comments('columbine lol', 'the TCC fit', 'klebold??', 'nice', 'ok'))[0].category, 'terror');
  assert.deepEqual(about(['Caption', 'my cat'], ...comments('ur a bitch', 'retarded cat', 'spaz', 'cute')), []);
});

test('a scan follows the clues around a video, and never ticks a post for them alone', { timeout: 90_000 }, async (t) => {
  const was = account.tiktok;
  account.tiktok = 'clues';
  const { app, stop } = await start();
  t.after(async () => { account.tiktok = was; await stop(); });
  await scan(app, 'tiktok', 'clues');
  await app.locator('#restart').waitFor({ timeout: 60_000 });
  const cards = await app.locator('article').allInnerTexts();
  if (process.env.SHOTS) await app.screenshot({ path: `${process.env.SHOTS}/clues.png`, fullPage: true });
  assert.equal(cards.length, 2, cards.join('\n---\n'));
  assert.match(cards.join(), /jokER[\s\S]*Elliot Rodger/);
  assert.match(cards.join(), /3 of 4 comments point to it, sound “pumped up kicks”/);
  assert.doesNotMatch(cards.join(), /columbine fit/, 'other people’s comments aren’t kept');
  assert.equal(await app.locator('article input:checked').count(), 0);
});
