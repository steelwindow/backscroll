// Reads the comments and messages someone wrote, out of a copy of their own data that they
// downloaded from the site. Nobody else's messages are kept or checked: they
// are dropped here, before anything looks at the words.

/** Picks files out of a zip without unpacking the rest of it. */
// The most a single file inside a zip may expand to. A real data download's
// files are well under this; anything larger is almost certainly a zip bomb.
const MAX_UNPACKED = 64 * 1024 * 1024;

async function readCapped(stream, name) {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let out = '';
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > MAX_UNPACKED) {
      await reader.cancel();
      throw new Error(`${name} has a file in it that’s far too big to open here. Unzip it and choose the files inside.`);
    }
    out += decoder.decode(value, { stream: true });
  }
  return out + decoder.decode();
}

async function unzip(file, wanted) {
  const at = async (from, size) => new DataView(await file.slice(from, from + size).arrayBuffer());
  const tailFrom = Math.max(0, file.size - 65_557);
  const tail = await at(tailFrom, file.size - tailFrom);
  let end = tail.byteLength - 22;
  while (end >= 0 && tail.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error(`${file.name} isn’t a complete zip file. Try downloading it again.`);
  const size = tail.getUint32(end + 12, true);
  const start = tail.getUint32(end + 16, true);
  if (start === 0xffffffff) throw new Error('That zip is too big to open here. Unzip it, then choose the message files inside.');
  const list = await at(start, size);
  const found = [];
  for (let i = 0; i + 46 <= list.byteLength && list.getUint32(i, true) === 0x02014b50;) {
    const method = list.getUint16(i + 10, true);
    const packed = list.getUint32(i + 20, true);
    const nameSize = list.getUint16(i + 28, true);
    const from = list.getUint32(i + 42, true);
    const name = new TextDecoder().decode(new Uint8Array(list.buffer, i + 46, nameSize));
    if (wanted.test(name)) {
      const header = await at(from, 30);
      const body = from + 30 + header.getUint16(26, true) + header.getUint16(28, true);
      const bytes = file.slice(body, body + packed).stream();
      found.push(await readCapped(method ? bytes.pipeThrough(new DecompressionStream('deflate-raw')) : bytes, file.name));
    }
    i += 46 + nameSize + list.getUint16(i + 30, true) + list.getUint16(i + 32, true);
  }
  return found;
}

const WANTED = /(^|\/)(user_data[^/]*\.json|message_\d+\.json|direct-messages(-group)?(-part\d+)?\.js|account\.js|tweets?(-part\d+)?\.js|(post|reels)_comments(_\d+)?\.json|comments[^/]*\.csv)$/;

// Instagram writes accents and emoji as if each byte were a letter.
function mend(text) {
  if (!/[\x80-\xff]/.test(text) || /[^\x00-\xff]/.test(text)) return text;
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(text, (c) => c.charCodeAt(0)));
  } catch {
    return text;
  }
}

/** Every [key, value] pair in a nested object. */
function* pairs(value) {
  if (!value || typeof value !== 'object') return;
  for (const [k, v] of Object.entries(value)) {
    yield [k, v];
    yield* pairs(v);
  }
}

/** The person who is in the most conversations, if one clearly is. */
function commonest(chats) {
  const count = new Map();
  for (const { people } of chats) for (const p of new Set(people)) count.set(p, (count.get(p) ?? 0) + 1);
  const [first, second] = [...count].sort((a, b) => b[1] - a[1]);
  return first && first[1] > (second?.[1] ?? 0) ? first[0] : null;
}

/** Rows of a CSV file as objects, keyed by lower-case column name. */
function csv(text) {
  // A hand scanner, so a crafted file with unbalanced quotes can't make a
  // regex backtrack and freeze the tab (CSV comes from an untrusted download).
  const rows = [[]];
  let field = '';
  let quoted = false;
  for (let i = text.charCodeAt(0) === 0xfeff ? 1 : 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') field += c;
      else if (text[i + 1] === '"') { field += '"'; i++; }
      else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === ',') { rows.at(-1).push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      rows.at(-1).push(field); field = '';
      rows.push([]);
    } else field += c;
  }
  rows.at(-1).push(field);
  const [head, ...body] = rows;
  return body.filter((r) => r.length === head.length).map((r) => Object.fromEntries(r.map((v, i) => [head[i].trim().toLowerCase(), v])));
}

// YouTube stores a comment as pieces: {"text":"a"},{"text":"b"}
function youtubeText(raw) {
  try {
    return JSON.parse(`[${raw}]`).map((p) => p.text ?? '').join('');
  } catch {
    return raw;
  }
}

/** Comments, replies and posts. The files only ever hold the person's own. */
function readComments(data) {
  const found = [];
  for (const { tweet } of Array.isArray(data) ? data : []) {
    const text = tweet?.full_text;
    if (!text || /^RT @/.test(text)) continue; // reposts are checked under X
    const to = tweet.in_reply_to_screen_name;
    found.push({ service: 'X', kind: to ? 'comment' : 'post', chat: to ? `@${to}` : '', at: tweet.created_at, text, url: `https://x.com/i/status/${tweet.id_str}` });
  }
  for (const [key, value] of pairs(data)) {
    if (key === 'CommentsList' && Array.isArray(value)) {
      for (const c of value) found.push({ service: 'TikTok', kind: 'comment', chat: '', at: `${c.date ?? c.Date} UTC`, text: c.comment ?? c.Comment, url: c.url ?? c.Url });
    }
    if (key === 'string_map_data' && value?.Comment) {
      found.push({ service: 'Instagram', kind: 'comment', chat: value['Media Owner']?.value ? `@${value['Media Owner'].value}` : '', at: (value.Time?.timestamp ?? NaN) * 1000, text: mend(value.Comment.value ?? '') });
    }
  }
  return found;
}

function read(text) {
  if (/^\ufeff?"?(channel|comment|video) id\b[^\n]*comment text/i.test(text)) {
    return { me: null, chats: [], comments: csv(text).map((r) => ({
      service: 'YouTube', kind: 'comment', chat: '', at: r['comment create timestamp'], text: youtubeText(r['comment text']),
      url: r['video id'] && `https://www.youtube.com/watch?v=${r['video id']}&lc=${r['comment id']}`,
    })) };
  }
  const js = text.match(/^\s*window\.YTD\.\w+\.part\d+\s*=\s*/);
  const data = JSON.parse(js ? text.slice(js[0].length) : text);
  const chats = [];
  let me = null;
  let service = null;
  if (js) {
    for (const { account, dmConversation } of data) {
      if (account) [me, service] = [account.accountId, 'X'];
      const sent = (dmConversation?.messages ?? []).map((m) => m.messageCreate).filter(Boolean);
      if (sent.length) {
        chats.push({ service: 'X', chat: '', people: sent.map((m) => m.senderId),
          messages: sent.map((m) => ({ from: m.senderId, to: m.recipientId, at: m.createdAt, text: m.text })) });
      }
    }
  } else if (Array.isArray(data.messages) && Array.isArray(data.participants)) {
    chats.push({
      service: 'Instagram', chat: mend(data.title ?? ''), people: data.participants.map((p) => mend(p.name)),
      messages: data.messages.map((m) => ({ from: mend(m.sender_name ?? ''), at: m.timestamp_ms, text: mend(m.content ?? '') })),
    });
  } else {
    for (const [key, value] of pairs(data)) {
      if (key === 'userName' && typeof value === 'string' && !me) [me, service] = [value, 'TikTok'];
      const chat = key.match(/^Chat History with (.+?):?$/)?.[1];
      if (chat && Array.isArray(value)) {
        chats.push({ service: 'TikTok', chat, people: value.map((m) => m.From), messages: value.map((m) => ({ from: m.From, at: `${m.Date} UTC`, text: m.Content })) });
      }
    }
  }
  return { me, service, chats, comments: readComments(data) };
}

/**
 * files → [{service, kind, chat, at, text, url}], holding only what the person
 * wrote. kind is 'message', 'comment' or 'post'.
 * name is what they typed, needed only when the files don't say who they are.
 */
export async function sentBy(files, name) {
  const texts = [];
  for (const file of files) {
    try {
      if (/\.zip$/i.test(file.name)) texts.push(...(await unzip(file, WANTED)));
      else texts.push(await file.text());
    } catch (err) {
      // Keep our own friendly messages; turn a raw parser error into one too.
      throw err instanceof Error && /zip|too big|download/i.test(err.message)
        ? err
        : new Error(`${file.name} couldn’t be read. Choose the download exactly as the site gave it to you.`);
    }
  }
  const parts = texts.map((text) => {
    try {
      return read(text);
    } catch {
      throw new Error('One of those files couldn’t be read. Choose the download exactly as the site gave it to you, in JSON format.');
    }
  });
  const chats = parts.flatMap((p) => p.chats);
  const comments = parts.flatMap((p) => p.comments);
  if (!chats.length && !comments.length) throw new Error('No comments or messages in there. Check that you asked the site for them, and for JSON format, not HTML.');
  const same = (a, b) => a?.toLowerCase() === b?.toLowerCase();
  const day = (at) => (isNaN(new Date(at)) ? null : new Date(at).toISOString());
  const sent = comments.filter((c) => c.text).map((c) => ({ ...c, at: day(c.at), url: /^https:\/\//.test(c.url ?? '') ? c.url : null }));
  for (const service of new Set(chats.map((c) => c.service))) {
    const mine = chats.filter((c) => c.service === service);
    // Instagram's files don't say who asked for them. X and TikTok's do.
    const stated = parts.find((p) => p.me && p.service === service)?.me;
    const me = stated ?? (name || commonest(mine));
    // Guessing wrong would mean checking someone else's words.
    if (!me || !mine.some((c) => c.people.some((p) => same(p, me)))) {
      throw new Error(`Couldn’t tell which ${service} messages are yours. Type your name exactly as it shows in your chats, then try again.`);
    }
    for (const { chat, messages } of mine) {
      for (const m of messages) {
        if (!m.text || !same(m.from, me)) continue;
        sent.push({ service, kind: 'message', chat: chat || (m.to ? `account number ${m.to}` : 'a group'), at: day(m.at), text: m.text, url: null });
      }
    }
  }
  return sent;
}
