// Talks to the Backscroll server. For the AI check, only the words found in a
// post are sent: no video, no pictures, no links, no usernames.

export class ServerError extends Error {}

async function call(settings, path, body, method = body ? 'POST' : 'GET') {
  if (!/^(https:\/\/|http:\/\/(localhost|127\.0\.0\.1)(:|\/|$))/.test(settings.server)) throw new ServerError('The server address has to start with https://');
  let res;
  try {
    res = await fetch(settings.server.replace(/\/+$/, '') + path, {
      method,
      headers: { 'content-type': 'application/json', ...(settings.token && { authorization: `Bearer ${settings.token}` }) },
      body: body && JSON.stringify(body),
    });
  } catch {
    throw new ServerError('Couldn’t reach the Backscroll server. Check your connection and try again.');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new ServerError(data.error ?? `The server answered with an error (${res.status}).`), { status: res.status });
  return data;
}

/** what: signup, signin, reset (each takes {email, password}) or code ({email, code}). → {token} or {verify: true} */
export const enter = (settings, what, body) => call(settings, `/v1/${what}`, body);
/** {email, plan, until, tabs, removeAll, sent, checks, checksLeft: {tiktok…}, credits, checkCost, maxPosts, refunds} */
export const getAccount = (settings) => call(settings, '/v1/account');
export const signOut = (settings) => call(settings, '/v1/signout', {});
export const deleteAccount = (settings) => call(settings, '/v1/account', undefined, 'DELETE');
export const askRefund = (settings, reason) => call(settings, '/v1/refund', { reason });

/** Pays for one scan's AI check. → {scan, checks, credits, maxPosts} */
export const openScan = (settings, platform, depth) => call(settings, '/v1/scan', { platform, depth });
/** Gives it back if nothing was checked. */
export const cancelScan = (settings, scan) => call(settings, '/v1/cancel', { scan });

/** items: [{segments}] → array of findings lists, in the same order. */
export async function checkWithClaude(settings, scan, items, categories) {
  const { results } = await call(settings, '/v1/check', {
    scan,
    categories,
    items: items.map((i) => ({ segments: i.segments })),
  });
  return results;
}
