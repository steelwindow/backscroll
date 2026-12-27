// Accounts in a JSON file. Fine for one server and a few hundred customers;
// move to a real database before running more than one copy.
// Every change is one load, edit and save with no await in between, so two
// requests can't both spend the same credits.
import { createHash, randomBytes, randomInt, scrypt, timingSafeEqual } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

export const PLATFORMS = ['tiktok', 'instagram', 'x', 'youtube', 'reddit'];
export const FREE_CREDITS = 300;
export const CHECK_COST = 100; // credits for one check when a plan's own checks have run out
// One check covers this many posts; the rest of a longer scan gets the word check.
// This is what stops one huge account costing more than its owner paid.
export const MAX_POSTS = Number(process.env.BACKSCROLL_MAX_POSTS ?? 200);

// tabs = posts read at once. checks = AI checks a month, for each social network.
const PRO = { tabs: 6, checks: 4, removeAll: true, sent: true };
export const PLANS = {
  free: { tabs: 1, checks: 0, removeAll: false, sent: false },
  monthly: { ...PRO, days: 31 }, // US$5 a month
  lifetime: PRO, // US$20 once
};

const DAY = 86_400_000;
const FILE = process.env.BACKSCROLL_DATA ?? fileURLToPath(new URL('./data/accounts.json', import.meta.url));
const sha = (text) => createHash('sha256').update(text).digest('hex');
const month = () => new Date().toISOString().slice(0, 7);
const scryptAsync = promisify(scrypt);
const problem = (status, message) => Object.assign(new Error(message), { status });

function load() {
  try {
    return JSON.parse(readFileSync(FILE, 'utf8'));
  } catch (err) {
    if (err.code === 'ENOENT') return { accounts: {}, usedFree: {} };
    throw err;
  }
}

function save(data) {
  for (const a of Object.values(data.accounts)) for (const [id, s] of Object.entries(a.scans)) if (s.at < Date.now() - DAY) delete a.scans[id];
  mkdirSync(dirname(FILE), { recursive: true });
  writeFileSync(`${FILE}.tmp`, JSON.stringify(data, null, 2), { mode: 0o600 });
  renameSync(`${FILE}.tmp`, FILE);
}

/** One person, one account: ignores +tags, and the dots Gmail ignores. */
function idFor(email) {
  let [name, domain] = email.trim().toLowerCase().split('@');
  name = name.split('+')[0];
  if (domain === 'googlemail.com') domain = 'gmail.com';
  if (domain === 'gmail.com') name = name.replaceAll('.', '');
  return sha(`${name}@${domain}`);
}
const get = (data, id) => (Object.hasOwn(data.accounts, id) ? data.accounts[id] : null);

// ---------- passwords, codes and sessions ----------

async function hashPassword(password, salt = randomBytes(16).toString('hex')) {
  return `${salt}:${(await scryptAsync(password, salt, 32)).toString('hex')}`;
}
const NOBODY = await hashPassword(randomBytes(16).toString('hex'));

function newSession(account) {
  const token = `bs_${randomBytes(32).toString('hex')}`;
  const live = Object.entries(account.sessions).filter(([, until]) => until > Date.now()).slice(-9);
  account.sessions = { ...Object.fromEntries(live), [sha(token)]: Date.now() + 90 * DAY };
  return token;
}

/** Free credits are given once per address, even if the account is deleted and made again. */
function giveFreeCredits(data, id) {
  if (Object.hasOwn(data.usedFree, id)) return;
  data.usedFree[id] = true;
  data.accounts[id].credits += FREE_CREDITS;
}

function newCode(account, pass) {
  const code = String(randomInt(1_000_000)).padStart(6, '0');
  account.code = { hash: sha(code), pass, until: Date.now() + 15 * 60_000, tries: 0 };
  return { to: account.email, code };
}

/** verify: false signs them straight in. Otherwise returns {to, code} to be emailed. */
export async function signUp(email, password, verify) {
  const pass = await hashPassword(password);
  const data = load();
  const id = idFor(email);
  const old = get(data, id);
  if (old && (old.verified || !verify)) throw problem(409, 'There’s already an account with that email. Sign in instead.');
  const account = (data.accounts[id] = old ?? { email: email.trim(), pass, plan: 'free', credits: 0, verified: false, used: {}, sessions: {}, scans: {}, refunds: [] });
  const result = verify ? newCode(account, pass) : { token: newSession(account) };
  if (!verify) giveFreeCredits(data, id);
  save(data);
  return result;
}

/** The new password only counts once the emailed code is entered. Null if there's no such account. */
export async function resetPassword(email, password) {
  const pass = await hashPassword(password);
  const data = load();
  const account = get(data, idFor(email));
  if (!account) return null;
  const result = newCode(account, pass);
  save(data);
  return result;
}

export function useCode(email, code) {
  const data = load();
  const id = idFor(email);
  const account = get(data, id);
  const wrong = problem(400, 'That code is wrong or too old. Check it, or start again for a new one.');
  if (!account?.code || account.code.until < Date.now() || account.code.tries >= 5) throw wrong;
  if (account.code.hash !== sha(code)) {
    account.code.tries++;
    save(data);
    throw wrong;
  }
  Object.assign(account, { pass: account.code.pass, verified: true, sessions: {} }); // signs out everyone else
  delete account.code;
  giveFreeCredits(data, id);
  const token = newSession(account);
  save(data);
  return token;
}

/** Returns {token}, or {to, code} if their email still has to be checked. */
export async function signIn(email, password, verify) {
  const id = idFor(email);
  const pass = get(load(), id)?.pass;
  const [salt, hash] = (pass ?? NOBODY).split(':');
  const given = (await hashPassword(password, salt)).split(':')[1];
  const right = timingSafeEqual(Buffer.from(given), Buffer.from(hash));
  const data = load(); // again, since time has passed
  const account = get(data, id);
  if (!right || !account || account.pass !== pass) throw problem(401, 'That email and password don’t match.');
  const result = verify && !account.verified ? newCode(account, pass) : { token: newSession(account) };
  save(data);
  return result;
}

/** The account id a session belongs to, or null. */
export function findSession(token) {
  if (!token) return null;
  const hash = sha(token);
  return Object.entries(load().accounts).find(([, a]) => Object.hasOwn(a.sessions, hash) && a.sessions[hash] > Date.now())?.[0] ?? null;
}

export function signOut(id, token) {
  const data = load();
  delete data.accounts[id].sessions[sha(token)];
  save(data);
}

export function deleteAccount(id) {
  const data = load();
  delete data.accounts[id];
  save(data);
}

// ---------- plans, checks and credits ----------

const planOf = (a) => (a.until && Date.parse(a.until) < Date.now() ? 'free' : a.plan);
const usedOn = (a, platform) => (a.used.month === month() ? a.used[platform] ?? 0 : 0);
const checksLeft = (a, platform) => Math.max(0, PLANS[planOf(a)].checks - usedOn(a, platform));

export function describe(id) {
  const a = load().accounts[id];
  const plan = planOf(a);
  const { tabs, removeAll, sent, checks } = PLANS[plan];
  return {
    email: a.email, verified: a.verified, plan, until: plan === 'monthly' ? a.until : undefined, tabs, removeAll, sent, checks,
    checksLeft: Object.fromEntries(PLATFORMS.map((p) => [p, checksLeft(a, p)])),
    credits: a.credits, checkCost: CHECK_COST, maxPosts: MAX_POSTS, refunds: a.refunds,
  };
}

/** Pays for one scan. Depth 1 to 3 costs that many checks: the plan's own first, then credits. */
export function openScan(id, platform, depth) {
  const data = load();
  const a = data.accounts[id];
  const checks = Math.min(depth, checksLeft(a, platform));
  const credits = (depth - checks) * CHECK_COST;
  if (credits > a.credits) throw problem(402, `That needs ${credits} credits and you have ${a.credits}.`);
  a.credits -= credits;
  if (a.used.month !== month()) a.used = { month: month() };
  a.used[platform] = (a.used[platform] ?? 0) + checks;
  const scan = randomBytes(12).toString('hex');
  a.scans[scan] = { platform, depth, checks, credits, month: month(), at: Date.now(), posts: 0 };
  save(data);
  return { scan, checks, credits, maxPosts: MAX_POSTS };
}

/** Takes n posts from a scan that's been paid for (or gives them back, if n is negative). */
export function usePosts(id, scan, n) {
  const data = load();
  const a = get(data, id);
  const entry = a && Object.hasOwn(a.scans, scan) && a.scans[scan];
  if (!entry || entry.at < Date.now() - DAY) throw problem(410, 'This scan’s AI check has ended. A scan has to be finished within a day.');
  if (entry.posts + n > MAX_POSTS) throw problem(402, `One check covers up to ${MAX_POSTS} posts.`);
  entry.posts += n;
  save(data);
  return entry.depth;
}

/** Gives a check back, if nothing was looked at. */
export function cancelScan(id, scan) {
  const data = load();
  const a = data.accounts[id];
  const entry = Object.hasOwn(a.scans, scan) && a.scans[scan];
  if (!entry || entry.posts > 0) return false;
  a.credits += entry.credits;
  if (a.used.month === entry.month) a.used[entry.platform] -= entry.checks;
  delete a.scans[scan];
  save(data);
  return true;
}

export function askRefund(id, reason) {
  const data = load();
  const { refunds } = data.accounts[id];
  if (refunds.some((r) => r.status === 'open')) throw problem(409, 'You’ve already asked for a refund. We’ll reply by email.');
  refunds.push({ reason, at: new Date().toISOString(), status: 'open' });
  save(data);
}

// ---------- for the owner, through admin.js ----------

function byEmail(data, email) {
  const account = get(data, idFor(email));
  if (!account) throw new Error('No account with that email.');
  return account;
}

/** Monthly adds 31 days, from the end of the current month if there's one running. */
export function setPlan(email, plan) {
  if (!Object.hasOwn(PLANS, plan)) throw new Error(`Unknown plan "${plan}". Choose: ${Object.keys(PLANS).join(', ')}`);
  const data = load();
  const a = byEmail(data, email);
  const from = planOf(a) === 'monthly' ? Date.parse(a.until) : Date.now();
  a.plan = plan;
  if (PLANS[plan].days) a.until = new Date(from + PLANS[plan].days * DAY).toISOString();
  else delete a.until;
  save(data);
  return a.until;
}

export function addCredits(email, n) {
  if (!Number.isInteger(n)) throw new Error('Say how many credits, as a whole number.');
  const data = load();
  const a = byEmail(data, email);
  a.credits = Math.max(0, a.credits + n);
  save(data);
  return a.credits;
}

export const openRefunds = () =>
  Object.values(load().accounts).flatMap((a) => a.refunds.filter((r) => r.status === 'open').map((r) => ({ email: a.email, plan: planOf(a), credits: a.credits, ...r })));

export function closeRefund(email, status) {
  if (!['refunded', 'declined'].includes(status)) throw new Error('Choose refunded or declined.');
  const data = load();
  const open = byEmail(data, email).refunds.find((r) => r.status === 'open');
  if (!open) throw new Error('They haven’t asked for a refund.');
  open.status = status;
  save(data);
}
