// License keys in a JSON file. Fine for one server and a few hundred
// customers; move to a real database before running more than one copy.
import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

// tabs = how many posts are read at once. Pro is faster and can take everything
// down in one go; free reads each post just as thoroughly.
// monthly = Claude checks a month. Each one costs you money, so test real usage
// before raising it, above all on lifetime keys, which are only paid for once.
const PRO = { tabs: 6, monthly: 500, removeAll: true, sent: true };
export const PLANS = {
  monthly: { ...PRO, days: 31 }, // US$5 a month
  lifetime: PRO, // US$20 once
};

const FILE = process.env.BACKSCROLL_KEYS ?? fileURLToPath(new URL('./data/keys.json', import.meta.url));
const hash = (key) => createHash('sha256').update(key).digest('hex');
const daysFrom = (start, days) => new Date(start + days * 86_400_000).toISOString();
const month = () => new Date().toISOString().slice(0, 7);

function load() {
  try {
    return JSON.parse(readFileSync(FILE, 'utf8'));
  } catch (err) {
    if (err.code === 'ENOENT') return {};
    throw err;
  }
}

function save(keys) {
  mkdirSync(dirname(FILE), { recursive: true });
  writeFileSync(`${FILE}.tmp`, JSON.stringify(keys, null, 2), { mode: 0o600 });
  renameSync(`${FILE}.tmp`, FILE);
}

/** Only a hash is stored, so the key is shown once and can't be read back. */
export function createKey(plan) {
  if (!Object.hasOwn(PLANS, plan)) throw new Error(`Unknown plan "${plan}". Choose: ${Object.keys(PLANS).join(', ')}`);
  const key = `bs_${randomBytes(20).toString('hex')}`;
  save({ ...load(), [hash(key)]: { plan, month: month(), used: 0, ...(PLANS[plan].days && { until: daysFrom(Date.now(), PLANS[plan].days) }) } });
  return key;
}

/** Adds another month to a monthly key, from its end date or from today if it has run out. */
export function renewKey(key) {
  const keys = load();
  const entry = Object.hasOwn(keys, hash(key)) && keys[hash(key)];
  if (!entry) throw new Error('No such key.');
  if (!entry.until) throw new Error('That key never runs out.');
  entry.until = daysFrom(Math.max(Date.now(), Date.parse(entry.until)), PLANS[entry.plan].days);
  save(keys);
  return entry.until;
}

export function findKey(key) {
  if (!key) return null;
  const id = hash(key);
  const keys = load();
  if (!Object.hasOwn(keys, id)) return null;
  const { plan, used, until, month: m } = keys[id];
  return { id, plan, until, expired: !!until && Date.parse(until) < Date.now(), used: m === month() ? used : 0 };
}

export function deleteKey(id) {
  const { [id]: _, ...rest } = load();
  save(rest);
}

/** Takes n checks from this month's allowance. False if there aren't enough. */
export function spend(id, n) {
  const keys = load();
  const entry = keys[id];
  if (entry.month !== month()) Object.assign(entry, { month: month(), used: 0 });
  if (entry.used + n > PLANS[entry.plan].monthly) return false;
  entry.used = Math.max(0, entry.used + n);
  save(keys);
  return true;
}
