import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CATEGORIES, checkLocally, undisguise } from '../extension/src/rules.js';
import { MEANINGS } from '../extension/src/ai.js';
import { START, TOPICS } from '../extension/src/support.js';

const all = CATEGORIES.map((c) => c.id);
const found = (text) => checkLocally([{ where: 'Caption', text }], all).map((f) => f.category);

test('the word lists and the AI know the same categories', () => {
  assert.deepEqual(all, Object.keys(MEANINGS));
});

test('every help question leads somewhere, and every answer can be reached', () => {
  const offered = [...START, ...Object.values(TOPICS).flatMap((x) => x.next)];
  assert.deepEqual([...new Set(offered)].sort(), Object.keys(TOPICS).sort());
});

const HITS = {
  hate: 'hitler was right', terror: 'bin laden edit', religion: 'Jews control everything', lgbt: 'gay is a sin', misogyny: 'women belong in the kitchen',
  misandry: 'men are trash', ableism: 'you are retarded', overstay: 'overstayed my visa lol', illegalwork: 'working under the table in Florida',
  visafraud: 'marry me for a green card', hostile: 'I hate America', runaway: 'running away tonight', drugs: 'smoking weed all day', theft: '#shoplifting haul',
  weapons: 'my glock', gangs: 'spinning on the opps', threats: 'I’m gonna kill him', hacking: 'how to hack instagram', driving: 'drunk driving home',
  underage: '16 and drunk', animals: 'dog fighting ring', employer: 'I hate my job', skiving: 'faking sick to go beach', leaks: 'not supposed to show this',
  dishonest: 'I lied on my resume', bullying: 'nobody likes you', sexual: 'my onlyfans', drinking: 'blackout drunk again', gambling: 'today’s parlay',
  language: 'fuck this', looksmax: 'mewing results', toxic: 'thinspo', politics: 'vote for the PNP', conspiracy: 'the moon landing was staged',
};
test('every category catches its example', () => {
  for (const c of CATEGORIES) if (!c.aiOnly) assert.ok(found(HITS[c.id]).includes(c.id), `${c.id}: ${HITS[c.id]}`);
});

test('slang for steroids, retinoids and prison jokes', () => {
  for (const text of ['tren got me shredded', '#tren', '#tret', 'tret peel week 3', 'starting trenbolone', 'ascension arc #ascension', 'trenmaxxing']) {
    assert.ok(found(text).includes('looksmax'), text);
  }
  for (const text of ['Tiffany if u get locked up I got you for bail', 'am I going to prison yes or no', 'MALONE LAM’S THINKING']) {
    assert.ok(found(text).includes('theft'), text);
  }
  for (const text of ['the latest trend #trending', 'a strenuous hike', 'he locked up the shop', 'bail of hay']) assert.deepEqual(found(text), [], text);
});

test('ordinary posts are left alone', () => {
  for (const text of ['that exam killed me', 'my dog at the beach', 'happy birthday mom', 'new recipe: rum cake', 'getting my visa today!', 'first day at my new job',
    'gay pride 2026', 'eid mubarak everyone', 'my boyfriend cooked dinner', 'men’s haircut tutorial', 'blood donation drive', 'we won the match',
    'vote for your favourite creator #tiktokawardsvote']) {
    assert.deepEqual(found(text), [], text);
  }
});

test('“may be criticising” is judged per segment, not from a stray word elsewhere', () => {
  const [hit] = checkLocally([{ where: 'Caption', text: 'hitler was right' }, { where: 'Hashtags', text: '#toxic' }], ['hate']);
  assert.equal(hit.critical, false, 'a #toxic tag elsewhere must not excuse a hateful caption');
  const [warn] = checkLocally([{ where: 'Caption', text: 'stop drunk driving, it kills' }], ['driving']);
  assert.equal(warn.critical, true, 'a warning in the same segment still counts');
});

test('nods to school shooters are listed but not selected, and one weak sign isn’t enough', () => {
  const check = (...texts) => checkLocally(texts.map((text) => ({ where: 'Caption', text })), all).filter((f) => f.category === 'threats');
  for (const texts of [['#rampaging', 'WRATH'], ['columbine edit'], ['#tcctok'], ['NATURAL SELECTION', 'rampage']]) {
    const hits = check(...texts);
    assert.equal(hits.length, 1, texts.join());
    assert.match(hits[0].unsure, /school shooter/);
  }
  for (const texts of [['the grapes of WRATH'], ['Rampage was a great film'], ['natural selection in finches'], ['tcc registration is open']]) assert.deepEqual(check(...texts), [], texts.join());
});

test('disguised spellings are seen through, and quoted as written', () => {
  const hits = (text) => checkLocally([{ where: 'Caption', text }], all);
  for (const [text, category, quote] of [
    ['bro is Looks.axxig again', 'looksmax', 'Looks.axxig'], ['l00ksmaxxing diary', 'looksmax', 'l00ksmaxxing'], ['my n1gg@', 'hate', 'n1gg@'], ['r.a.p.e jokes lol', 'threats', 'r.a.p.e'],
    ['i will r*pe', 'threats', 'r*pe'], ['smoking w e e d', 'drugs', 'w e e d'], ['c0caine', 'drugs', 'c0caine'], ['new edit #bp', 'looksmax', '#bp'],
  ]) assert.equal(hits(text).find((f) => f.category === category)?.quote, quote, text);
  for (const text of ['it looks amazing', 'she looks ok. see you at 5', 'grapes and grapefruit', 'a therapist appointment', 'e.g. this one', 'v1.5 is out', 'that drape is nice', 'I looks at him', 'he looks a xylophone player', 'J.R.R. Tolkien', 'snigger', 'a 4*4 car']) assert.deepEqual(hits(text), [], text);
  assert.equal(undisguise('k1ll').text, 'kill');
});

test('short words people type themselves are listed, not selected', () => {
  const typed = (text, where = 'Comment') => checkLocally([{ where, text }], all);
  for (const [text, category] of [['do you send?', 'sexual'], ['send', 'sexual'], ['u send 👀', 'sexual'], ['kill him', 'threats'], ['grape', 'threats'], ['🍇🍇', 'threats'], ['going ER', 'terror'], ['bp is real', 'looksmax']]) {
    const [f] = typed(text);
    assert.equal(f?.category, category, text);
    assert.ok(f.unsure, text);
    assert.deepEqual(typed(text, 'Spoken'), [], `${text}, said in someone else’s video`);
  }
  for (const text of ['do you send abroad?', 'send me the recipe', 'you killed it', 'grape juice', 'my mum is in the ER']) assert.deepEqual(typed(text), [], text);
});
