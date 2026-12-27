// Talks to the Backscroll server. Only the words found in a repost are sent:
// no video, no pictures, no links, no usernames.

export class ServerError extends Error {}

async function call(settings, path, body, method = body ? 'POST' : 'GET') {
  let res;
  try {
    res = await fetch(settings.server.replace(/\/+$/, '') + path, {
      method,
      headers: { authorization: `Bearer ${settings.key}`, 'content-type': 'application/json' },
      body: body && JSON.stringify(body),
    });
  } catch {
    throw new ServerError('Couldn’t reach the Backscroll server.');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ServerError(data.error ?? `The server answered with an error (${res.status}).`);
  return data;
}

/** {plan, tabs, removeAll, sent, until, left} */
export const getPlan = (settings) => call(settings, '/v1/plan');

/** Erases everything the server holds about this key. The key stops working. */
export const deleteKey = (settings) => call(settings, '/v1/key', undefined, 'DELETE');

/** items: [{segments}] → array of findings lists, in the same order. */
export async function checkWithClaude(settings, items, categories) {
  const { results } = await call(settings, '/v1/check', {
    categories,
    items: items.map((i) => ({ segments: i.segments })),
  });
  return results;
}
