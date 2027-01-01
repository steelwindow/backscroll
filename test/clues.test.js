import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { codesIn, followClues } from '../extension/src/clues.js';
import { agreed } from '../extension/src/look.js';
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

test('comments about suicide are enough by themselves, but not one or two', () => {
  const comments = (...texts) => texts.map((t) => ['Comments', t]);
  const [f] = about(['Caption', 'just do it'], ...comments('is he ok??', 'please reach out, you matter', 'nah this is about suicide', 'nike should sue', 'lol'));
  assert.equal(f.category, 'toxic');
  assert.match(f.unsure, /3 of 5 comments point to suicide or self-harm/);
  assert.deepEqual(about(['Caption', 'my exam results'], ...comments('kms', 'same', 'well done', 'proud of you', 'yay')), []);
});

test('what’s in the picture is a clue, not a verdict', () => {
  const [f] = about(['Caption', 'JUST DO IT!!! YOU CAN DO IT!!'], ['Seen', 'a high place']);
  assert.equal(f.category, 'toxic');
  assert.match(f.unsure, /JUST DO IT.*the picture seems to show a high place/);
  assert.equal(about(['Seen', 'a gun'])[0].category, 'weapons');
  assert.deepEqual(about(['Caption', 'just do it'], ['Account', 'nike']), []);
  assert.deepEqual(about(['Caption', 'view from the plane, goodbye Jamaica'], ['Seen', 'a high place']), []);
  assert.deepEqual(about(['Caption', 'beach day'], ['Seen', 'someone in underwear or swimwear']), []);
  assert.deepEqual(about(['Caption', 'my week'], ['Seen', 'gambling']), [], 'and it’s counted once');
  assert.deepEqual(followClues([{ where: 'On screen', text: 'er' }, { where: 'On screen', text: '40' }, { where: 'Account', text: 'erika' }], all, { terror: 0.2, weapons: 0.2, hate: 0.2 }), [], 'scraps and names');
  assert.deepEqual(agreed([['gun'], [], [], [], []]), [], 'one odd frame isn’t enough');
  assert.deepEqual(agreed([['gun'], ['gun'], [], [], []]), ['gun']);
});

test('pictures are looked at in the browser', { timeout: 60_000 }, async (t) => {
  const { app, stop } = await start();
  t.after(stop);
  const seen = (name) => app.evaluate(async (data) => (await import('./src/look.js')).look(data), `data:image/jpeg;base64,${readFileSync(new URL(`./media/${name}`, import.meta.url)).toString('base64')}`);
  assert.deepEqual(await seen('high.jpg'), ['height']);
  assert.deepEqual(await seen('gun.jpg'), ['gun']);
  assert.deepEqual(await seen('blank.png'), []);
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
