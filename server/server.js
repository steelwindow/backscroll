import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { checkItems, estimate } from './check.js';
import * as accounts from './accounts.js';
import { mail as brevo } from './mail.js';
import { CancelRequest, CheckRequest, CodeRequest, RefundRequest, ResetRequest, ScanRequest, SignInRequest, SignUpRequest } from './schema.js';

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

/** Counts tries per key in memory. Restarting the server clears it. */
function limiter() {
  const seen = new Map();
  setInterval(() => {
    for (const [key, entry] of seen) if (entry.until < Date.now()) seen.delete(key);
  }, 60_000).unref();
  return (key, most, minutes) => {
    const now = Date.now();
    let entry = seen.get(key);
    if (!entry || entry.until < now) seen.set(key, (entry = { n: 0, until: now + minutes * 60_000 }));
    if (++entry.n > most) throw Object.assign(new Error('Too many tries. Wait a while, then try again.'), { status: 429 });
  };
}

async function read(req, schema) {
  const parsed = schema.safeParse(await readJson(req));
  if (!parsed.success) {
    const custom = parsed.error.issues.find((i) => i.message.endsWith('.'));
    throw Object.assign(new Error(custom?.message ?? 'That request isn’t in the right format.'), { status: 400 });
  }
  return parsed.data;
}

/** mail: sends {to, code}. Null means email addresses aren't checked. */
export function makeServer({ check = checkItems, mail = brevo, tries = 30 } = {}) {
  const limit = limiter();
  // Behind a hosting company every visitor seems to come from its address, so
  // this names the header it puts the real one in.
  const header = process.env.CLIENT_IP_HEADER;
  const address = (req) => (header && req.headers[header]) || req.socket.remoteAddress;

  /** Emails the code if there is one, and says what the app should do next. */
  async function deliver(result) {
    if (!result?.code) return { token: result?.token, verify: !result?.token };
    limit(`mail ${result.to.toLowerCase()}`, 5, 60);
    try {
      await mail(result);
    } catch (err) {
      console.error('email failed:', err.message);
      throw Object.assign(new Error('The email with your code couldn’t be sent. Try again in a few minutes.'), { status: 502 });
    }
    return { verify: true };
  }

  const open = {
    'POST /v1/signup': async (req) => {
      const { email, password } = await read(req, SignUpRequest);
      return deliver(await accounts.signUp(email, password, !!mail));
    },
    'POST /v1/signin': async (req) => {
      const { email, password } = await read(req, SignInRequest);
      return deliver(await accounts.signIn(email, password, !!mail));
    },
    'POST /v1/code': async (req) => {
      const { email, code } = await read(req, CodeRequest);
      return { token: accounts.useCode(email, code) };
    },
    'POST /v1/reset': async (req) => {
      const { email, password } = await read(req, ResetRequest);
      if (!mail) throw Object.assign(new Error('Passwords can’t be reset yet, because email isn’t set up.'), { status: 503 });
      // Same answer either way, so this can't be used to look up who has an account.
      return deliver(await accounts.resetPassword(email, password));
    },
  };

  const signedIn = {
    'GET /v1/account': (req, id) => accounts.describe(id),
    'DELETE /v1/account': (req, id) => accounts.deleteAccount(id),
    'POST /v1/signout': (req, id, token) => accounts.signOut(id, token),
    'POST /v1/refund': async (req, id) => accounts.askRefund(id, (await read(req, RefundRequest)).reason),
    'POST /v1/scan': async (req, id) => accounts.openScan(id, (await read(req, ScanRequest)).depth),
    'POST /v1/cancel': async (req, id) => ({ returned: accounts.cancelScan(id, (await read(req, CancelRequest)).scan) }),
    'POST /v1/check': async (req, id) => {
      const { scan, items, categories } = await read(req, CheckRequest);
      const scanning = accounts.findScan(id, scan);
      const most = estimate(items, categories, scanning);
      // Set aside before the slow part, so parallel requests can't go over.
      while (!accounts.hold(id, scan, items.length, most)) await new Promise((r) => setTimeout(r, 300));
      try {
        const { results, cost } = await check(items, categories, scanning);
        accounts.settle(id, scan, items.length, most, cost, true);
        return { results };
      } catch (err) {
        accounts.settle(id, scan, items.length, most, err.cost ?? 0, false);
        // Never log request contents: they can reveal someone's politics or beliefs.
        console.error('check failed:', err.name, err.status ?? '', err.message);
        throw Object.assign(new Error('The AI check failed for some posts.'), { status: 502 });
      }
    },
  };

  return createServer(async (req, res) => {
    const send = (status, body) => {
      res.writeHead(status, {
        'content-type': 'application/json',
        // The session travels in a header, not a cookie, so any origin is fine.
        'access-control-allow-origin': '*',
        'access-control-allow-methods': 'GET, POST, DELETE',
        'access-control-allow-headers': 'authorization, content-type',
      });
      res.end(body && JSON.stringify(body));
    };
    try {
      if (req.method === 'OPTIONS') return send(204);
      const route = `${req.method} ${req.url}`;
      if (route === 'GET /health') return send(200, {});
      if (Object.hasOwn(open, route)) {
        limit(`auth ${address(req)}`, tries, 15);
        return send(200, await open[route](req));
      }
      const token = req.headers.authorization?.replace(/^Bearer /, '');
      const id = accounts.findSession(token);
      if (!id) return send(401, { error: 'You’ve been signed out. Sign in again.' });
      if (!Object.hasOwn(signedIn, route)) return send(404, { error: 'Not found.' });
      return send(200, (await signedIn[route](req, id, token)) ?? {});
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
  if (!brevo) console.warn('Email isn’t set up, so new accounts aren’t checked: anyone can make up an address and get free credits. See README.md.');
  makeServer().listen(port, host, () => console.log(`Backscroll server on http://${host}:${port}`));
}
