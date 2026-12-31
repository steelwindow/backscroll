// Works out what a post is about from small hints that mean little alone: codewords,
// odd capitals, the sound, the account's name, what TikTok suggests searching for next,
// and what people say in the comments. What it finds is listed with the reasons, never selected.
import { CODES } from './codes.js';
import { CRITICISM, PATTERNS, undisguise } from './rules.js';

/** Things around a post, not in it. They only ever count as hints. */
export const AROUND = new Set(['Sound', 'Account', 'Related searches', 'Comments']);
const ENOUGH = 2;
// Rude, flirty or political comments turn up under anything, so for these they need something in the post too.
const NOISY = new Set(['bullying', 'ableism', 'sexual', 'language', 'politics', 'misogyny', 'misandry', 'threats', 'toxic', 'drinking', 'employer', 'lgbt']);

// Letters in capitals inside an ordinary word: jokER.
const HIDDEN = { ER: ['terror', 'Elliot Rodger, a mass killer'], TCC: ['terror', 'fans of mass killers'], NBK: ['terror', 'a school shooters’ code'], KKK: ['hate', 'the Ku Klux Klan'], SS: ['hate', 'the Nazi SS'], NS: ['hate', 'National Socialism'], BP: ['looksmax', 'blackpill'], JBG: ['looksmax', '“just be good-looking”'], MOG: ['looksmax', 'mogging'] };

const EMOJI = /\p{Extended_Pictographic}/u;
const words = (text) => text.toLowerCase().normalize('NFKC').replaceAll('’', "'").match(/[\p{L}\p{N}]+(?:['/.-][\p{L}\p{N}]+)*/gu) ?? [];
const phrases = new Map(); // "natural selection" → [[category, weight, means]]
const tags = new Map(); // the same without spaces, for hashtags and account names
const exact = []; // ones that only count with these capitals or symbols: TCC, jokER, 41%
const pictures = []; // emoji
let longest = 1;
for (const [category, list] of Object.entries(CODES)) {
  for (const [term, weight, means] of list) {
    const code = [category, weight, means, term];
    const add = (map, key) => map.set(key, [...(map.get(key) ?? []), code]);
    if (EMOJI.test(term) && !/[\p{L}]/u.test(term)) { pictures.push(code); continue; }
    const capitals = /^[A-Z]{2,5}$/.test(term) || /\p{Ll}\p{Lu}{2}|\p{Lu}{2,}\p{Ll}/u.test(term);
    if (capitals || /[^\p{L}\p{M}\p{N}\s'’/.#-]/u.test(term)) {
      const literal = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      exact.push([new RegExp(`(?<![\\p{L}\\p{N}])${literal}(?![\\p{L}\\p{N}])`, capitals ? 'u' : 'iu'), code, capitals]);
      continue;
    }
    const parts = words(term);
    if (!parts.length) continue;
    longest = Math.max(longest, parts.length);
    add(phrases, parts.join(' '));
    const joined = parts.join('').replace(/[^\p{L}\p{N}]/gu, '');
    if (joined.length > 3 || term.startsWith('#')) add(tags, joined);
  }
}

/** Every code in one text. → [{category, weight, means, term, quote}] */
export function codesIn(text, shouted = false) {
  const found = new Map();
  const hit = ([category, weight, means, term], quote) => {
    const key = `${category} ${term}`;
    if (!found.has(key)) found.set(key, { category, weight, means, term, quote });
  };
  for (const list of new Set([words(text), words(undisguise(text).text)])) {
    for (let i = 0; i < list.length; i++) {
      for (let n = 1; n <= longest && i + n <= list.length; n++) {
        const said = list.slice(i, i + n).join(' ');
        phrases.get(said)?.forEach((c) => hit(c, said));
      }
    }
  }
  for (const tag of text.match(/#[\p{L}\p{N}_]+/gu) ?? []) tags.get(tag.slice(1).toLowerCase().replaceAll('_', ''))?.forEach((c) => hit(c, tag));
  for (const code of pictures) if (text.includes(code[3])) hit(code, code[3]);
  const capitals = (text.match(/\p{Lu}/gu) ?? []).length / Math.max(1, (text.match(/\p{L}/gu) ?? []).length);
  for (const [sign, code, cased] of exact) if ((!cased || (!shouted && capitals < 0.6)) && sign.test(text)) hit(code, code[3]);
  for (const [word, inner] of text.matchAll(/(?<![\p{L}\p{N}])\p{Lu}?\p{Ll}{2,}(\p{Lu}{2,5})\p{Ll}*(?![\p{L}\p{N}])/gu)) {
    if (HIDDEN[inner]) hit([HIDDEN[inner][0], 2, HIDDEN[inner][1], `hidden ${inner}`], word);
  }
  return [...found.values()];
}

const lookalike = (text, category) => {
  const lower = text.toLowerCase().replaceAll('’', "'");
  for (const p of PATTERNS[category] ?? []) { const m = lower.match(p); if (m) return m[0]; }
  return null;
};

/**
 * segments: [{where, text}], the post's and the ones in AROUND, a comment each.
 * hunch: {category: 0 to 1}, how much the model suspects the post itself.
 * crowd: the same for each comment, in order.
 * → findings like checkLocally's
 */
export function followClues(segments, enabled, hunch = {}, crowd = []) {
  const byWhere = segments.map((s) => ({ ...s, codes: codesIn(s.text, s.where.startsWith('Cover') || s.where === 'Mirrored words') }));
  const comments = byWhere.filter((s) => s.where === 'Comments');
  const findings = [];
  for (const category of enabled) {
    const clues = new Map(); // one for each word, however often it's said or listed
    for (const { where, text, codes } of byWhere) {
      if (where === 'Comments') continue;
      for (const c of codes) {
        if (c.category !== category) continue;
        if (where === 'Spoken' && c.weight < 2) continue; // ordinary words come up in any talk
        const weight = AROUND.has(where) ? Math.min(1, c.weight) : c.weight;
        const key = c.quote.toLowerCase().replace(/^#/, '');
        if (weight > (clues.get(key)?.weight ?? 0)) clues.set(key, { where, quote: c.quote, means: c.means, weight, text });
      }
      const said = AROUND.has(where) && lookalike(text, category);
      if (said && !clues.has(said)) clues.set(said, { where, quote: said, means: '', weight: 1, text });
    }
    const agree = comments.filter((s, i) => s.codes.some((c) => c.category === category) || lookalike(s.text, category) || (crowd[i]?.[category] ?? 0) >= 0.7).length;
    if (agree >= 2) {
      const many = agree >= 3 && agree / comments.length >= 0.15 && !NOISY.has(category);
      clues.set('comments', { where: 'Comments', quote: `${agree} of ${comments.length} comments`, means: '', weight: many ? 2 : 1, text: '' });
    }
    const list = [...clues.values()].sort((a, b) => AROUND.has(a.where) - AROUND.has(b.where) || b.weight - a.weight);
    if (!list.length) continue;
    const suspicion = (hunch[category] ?? 0) >= 0.12 ? 1 : 0;
    if (list.reduce((n, c) => n + c.weight, suspicion) < ENOUGH) continue;
    const say = ({ where, quote, means }) => (where === 'Comments' ? `${quote} point to it` : `${AROUND.has(where) ? `${where.toLowerCase()} ` : ''}“${quote}”${means ? ` (${means})` : ''}`);
    findings.push({
      category, where: list[0].where, quote: list[0].quote, critical: CRITICISM.test(list.map((c) => c.text).join(' ').toLowerCase()),
      unsure: `Clues: ${list.slice(0, 4).map(say).join(', ')}. It could also be harmless.`,
    });
  }
  return findings;
}
