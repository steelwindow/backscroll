// Backscroll's own small language model. It comes with the extension and runs on
// this computer, so it needs no download and sends nothing. How it was trained
// and how well it does: training/README.md.
import * as ort from '../vendor/ort.wasm.bundle.min.mjs';
import { AROUND, followClues } from './clues.js';
import { CRITICISM, checkLocally } from './rules.js';
import { makeTokenizer } from './tokens.js';

const file = (name) => chrome.runtime.getURL(name);
const LONGEST = 64; // pieces it reads at once
const WORDS = 32; // so longer texts are cut up
const BATCH = 16;
const SPOKEN_LIMIT = 0.9; // talk is cut into stretches with no full stops, and it's easily misread
const PICTURE_LIMIT = 0.7; // words read off a picture are often garbled
const PICTURE = /^(Cover|Slide|Picture|On screen)/;

/** Long texts become overlapping stretches, so nothing is cut in half unseen. */
export function stretches(text) {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length <= WORDS) return [words.join(' ')];
  const out = [];
  for (let i = 0; i < words.length - WORDS / 2; i += WORDS / 2) out.push(words.slice(i, i + WORDS).join(' '));
  return out;
}

/**
 * A caption is read off every frame it's in, and some of those readings are garbled.
 * Judging them all is asking for false alarms, so this keeps the clearest reading of
 * each and drops the ones that are mostly junk. known: a Set of real words.
 */
export function clearest(texts, known) {
  const reads = [...new Set(texts)].map((text) => {
    const words = text.toLowerCase().match(/[\p{L}\p{N}'’]+/gu) ?? [];
    const real = words.filter((w) => (w.length > 1 || w === 'a' || w === 'i') && w.split(/['’]/).every((part) => known.has(part)));
    // An unknown longer word may be slang. Unknown scraps are junk.
    const slang = words.filter((w) => /^\p{L}{3,}$/u.test(w) && !known.has(w)).length;
    return { text, real: new Set(real), share: (real.length + slang / 2) / Math.max(1, words.length) };
  }).filter((r) => r.real.size > 1 && r.share >= 0.7);
  const score = (r) => r.real.size * r.share ** 2;
  const kept = [];
  for (const r of reads.sort((a, b) => score(b) - score(a))) {
    const old = [...r.real].filter((w) => kept.some((k) => k.real.has(w))).length;
    if (old / r.real.size <= 0.6) kept.push(r);
  }
  return kept.map((r) => r.text);
}

let loading = null;
async function load() {
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.wasmPaths = { wasm: file('vendor/ort-wasm-simd-threaded.wasm') };
  const [session, vocab, limits] = await Promise.all([
    ort.InferenceSession.create(file('model/model.onnx')),
    fetch(file('model/vocab.txt')).then((r) => r.text()),
    fetch(file('model/limits.json')).then((r) => r.json()),
  ]);
  return { session, encode: makeTokenizer(vocab), limits, known: new Set(vocab.split('\n').map((w) => w.trim())) };
}

/** → for each text, a number from 0 to 1 for each category in limits.json. */
async function score({ session, encode }, texts) {
  const rows = [];
  for (let i = 0; i < texts.length; i += BATCH) {
    const some = texts.slice(i, i + BATCH).map((t) => encode(t, LONGEST));
    const width = Math.max(...some.map((s) => s.length));
    const ids = new BigInt64Array(some.length * width);
    const mask = new BigInt64Array(some.length * width);
    some.forEach((s, r) => s.forEach((id, c) => { ids[r * width + c] = BigInt(id); mask[r * width + c] = 1n; }));
    const shape = [some.length, width];
    const { scores } = await session.run({ ids: new ort.Tensor('int64', ids, shape), mask: new ort.Tensor('int64', mask, shape) });
    const n = scores.dims[1];
    some.forEach((_, r) => rows.push(scores.data.slice(r * n, (r + 1) * n)));
  }
  return rows;
}

const ready = () => (loading ??= load().catch((err) => { loading = null; throw err; }));

/** segments: [{where, text}] → {category: {score, where, quote, level}}, level: 'sure' | 'maybe' | 'no' */
export async function askModel(segments) {
  const model = await ready();
  const parts = segments.flatMap(({ where, text }) => stretches(text).map((quote) => ({ where, quote })));
  const rows = await score(model, parts.map((p) => p.quote));
  return Object.fromEntries(Object.entries(model.limits).map(([category, { sure, maybe }], c) => {
    let best = 0;
    rows.forEach((row, i) => { if (row[c] > rows[best][c]) best = i; });
    const value = rows[best]?.[c] ?? 0;
    return [category, { score: value, ...parts[best], level: value >= sure ? 'sure' : value >= (PICTURE.test(parts[best].where) ? Math.max(maybe, PICTURE_LIMIT) : maybe) ? 'maybe' : 'no' }];
  }));
}

/** → for each text, {category: score} */
async function scoreEach(texts) {
  if (!texts.length) return [];
  const model = await ready();
  const names = Object.keys(model.limits);
  return (await score(model, texts.map((t) => stretches(t)[0]))).map((row) => Object.fromEntries(names.map((c, i) => [c, row[i]])));
}

/**
 * The check every scan gets: word lists first, then the model, which adds what
 * they miss and never overrules them, then the clues around the post.
 * → [{category, where, quote, critical, unsure}], unsure: why it isn't selected for removal
 */
export async function checkHere(everything, enabled) {
  const segments = everything.filter((s) => !AROUND.has(s.where));
  const { found, hunch } = await checkPost(segments, enabled);
  const crowd = await scoreEach(everything.filter((s) => s.where === 'Comments').map((s) => s.text));
  const rest = enabled.filter((c) => !found.some((f) => f.category === c));
  return [...found, ...followClues(everything, rest, hunch, crowd)];
}

async function checkPost(segments, enabled) {
  const words = checkLocally(segments, enabled);
  // Hashtags aren't language, and the model guesses wildly at them. The word lists read those.
  // Nor is what's left of a picture turned round, which is mostly bits of words.
  const readable = segments
    .filter((s) => !['Hashtags', 'Tags', 'Mirrored words'].includes(s.where))
    .map((s) => ({ ...s, text: s.text.replace(/#[\p{L}\p{N}_]+/gu, ' ') }))
    .filter((s) => (s.text.match(/\p{L}{3,}/gu) ?? []).length > 1);
  if (!readable.length) return { found: words, hunch: {} };
  const { known } = await ready();
  const pictures = readable.filter((s) => PICTURE.test(s.where));
  const clear = new Set(clearest(pictures.map((s) => s.text), known));
  const judged = readable.filter((s) => !PICTURE.test(s.where) || clear.delete(s.text));
  if (!judged.length) return { found: words, hunch: {} };
  const spoken = judged.filter((s) => s.where === 'Spoken');
  const rest = judged.filter((s) => s.where !== 'Spoken');
  const model = rest.length ? await askModel(rest) : {};
  const hunch = Object.fromEntries(Object.entries(model).map(([category, m]) => [category, m.score]));
  for (const [category, m] of Object.entries(spoken.length ? await askModel(spoken) : {})) {
    if (m.score >= SPOKEN_LIMIT && m.level !== 'no' && (model[category]?.level ?? 'no') === 'no') model[category] = { ...m, level: 'maybe' };
  }
  const found = [...words];
  for (const category of enabled) {
    const m = model[category];
    if (!m || m.level === 'no' || words.some((f) => f.category === category)) continue;
    // Words read off a picture can come out garbled, and speech is easily misread, so the model alone doesn't get those selected.
    const doubtful = m.level === 'maybe' || PICTURE.test(m.where);
    found.push({ category, where: m.where, quote: m.quote, critical: CRITICISM.test(m.quote.toLowerCase()), ...(doubtful && { unsure: 'Backscroll isn’t certain about this one.' }) });
  }
  return { found, hunch };
}
