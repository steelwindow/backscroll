// License keys in a JSON file. Fine for one server and a few hundred
// customers; move to a real database before running more than one copy.
import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

// tabs = how many reposts are read at once. This is the speed people pay for;
// every plan reads each repost equally thoroughly.
export const PLANS = {
  plus: { tabs: 3, monthly: 1000 },
  pro: { tabs: 6, monthly: 10000 },
};

const FILE = process.env.BACKSCROLL_KEYS ?? fileURLToPath(new URL('./data/keys.json', import.meta.url));
const hash = (key) => createHash('sha256').update(key).digest('hex');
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
  save({ ...load(), [hash(key)]: { plan, month: month(), used: 0 } });
  return key;
}

export function findKey(key) {
  if (!key) return null;
  const id = hash(key);
  const keys = load();
  if (!Object.hasOwn(keys, id)) return null;
  const { plan, used, month: m } = keys[id];
  return { id, plan, used: m === month() ? used : 0 };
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
