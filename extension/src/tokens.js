// Cuts text into the pieces the bundled language model knows, the way it was
// taught (BERT's lowercase WordPiece). vocab: one piece per line.
const PUNCT = /[\p{P}$+<=>^`|~]/u;
const CJK = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/u;

export function makeTokenizer(vocab) {
  const ids = new Map(vocab.split('\n').map((w, i) => [w.replace(/\r$/, ''), i]));
  const [CLS, SEP, UNK] = ['[CLS]', '[SEP]', '[UNK]'].map((t) => ids.get(t));
  const pieces = (word) => {
    const chars = [...word];
    if (chars.length > 100) return [UNK];
    const out = [];
    for (let start = 0; start < chars.length;) {
      let end = chars.length;
      let id;
      for (; end > start; end--) {
        id = ids.get((start ? '##' : '') + chars.slice(start, end).join(''));
        if (id !== undefined) break;
      }
      if (id === undefined) return [UNK];
      out.push(id);
      start = end;
    }
    return out;
  };
  /** → ids, at most max of them */
  return (text, max) => {
    const spaced = [...text.replace(/[\0\ufffd\p{Cc}\p{Cf}]/gu, (c) => (/\s/.test(c) ? ' ' : '')).toLowerCase().normalize('NFD').replace(/\p{Mn}/gu, '')]
      .map((c) => (PUNCT.test(c) || CJK.test(c) ? ` ${c} ` : c)).join('');
    return [CLS, ...spaced.split(/\s+/).filter(Boolean).flatMap(pieces).slice(0, max - 2), SEP];
  };
}
