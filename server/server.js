import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { checkItems } from './check.js';
import { deleteKey, findKey, spend, PLANS } from './keys.js';
import { CheckRequest } from './schema.js';

const MAX_BODY = 1_000_000;

async function readJson(req) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY) throw Object.assign(new Error('That request is too big.'), { status: 413 });
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString());
  } catch {
    throw Object.assign(new Error('That request isn’t valid JSON.'), { status: 400 });
  }
}

export function makeServer({ check = checkItems } = {}) {
  return createServer(async (req, res) => {
    const send = (status, body) => {
      res.writeHead(status, {
        'content-type': 'application/json',
        // The key travels in a header, not a cookie, so any origin is fine.
        'access-control-allow-origin': '*',
        'access-control-allow-methods': 'GET, POST, DELETE',
        'access-control-allow-headers': 'authorization, content-type',
      });
      res.end(body && JSON.stringify(body));
    };
    try {
      if (req.method === 'OPTIONS') return send(204);
      const key = findKey(req.headers.authorization?.replace(/^Bearer /, ''));
      if (!key) return send(401, { error: 'That license key isn’t valid.' });
      if (req.method === 'DELETE' && req.url === '/v1/key') {
        deleteKey(key.id);
        return send(200, {});
      }
      if (key.expired) return send(402, { error: 'Your Pro month has ended. Renew it to keep using Pro.' });
      const { tabs, monthly, removeAll, sent } = PLANS[key.plan];

      if (req.method === 'GET' && req.url === '/v1/plan') {
        return send(200, { plan: key.plan, tabs, removeAll, sent, until: key.until, left: monthly - key.used });
      }
      if (req.method === 'POST' && req.url === '/v1/check') {
        const parsed = CheckRequest.safeParse(await readJson(req));
        if (!parsed.success) return send(400, { error: 'That request isn’t in the right format.' });
        const { items, categories } = parsed.data;
        // Reserve before the slow part, so parallel requests can't overspend.
        if (!spend(key.id, items.length)) {
          return send(402, { error: 'You’ve used all your Claude checks for this month.' });
        }
        try {
          return send(200, { results: await check(items, categories) });
        } catch (err) {
          spend(key.id, -items.length);
          // Never log request contents: they can reveal someone's politics or beliefs.
          console.error('check failed:', err.name, err.status ?? '', err.message);
          return send(502, { error: 'The Claude check failed. You weren’t charged for it.' });
        }
      }
      return send(404, { error: 'Not found.' });
    } catch (err) {
      if (!err.status) console.error(err);
      return send(err.status ?? 500, { error: err.status ? err.message : 'Something broke on the server.' });
    }
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT ?? 8787);
  // Local only by default. Put it behind HTTPS before setting HOST=0.0.0.0.
  const host = process.env.HOST ?? '127.0.0.1';
  makeServer().listen(port, host, () => console.log(`Backscroll server on http://${host}:${port}`));
}
