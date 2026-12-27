# Backscroll — Security Audit

Authorized local security review of the owner's own app only. Branch `claude/vibrant-einstein-u2ahe1`.
No third-party service was touched; no proxies or rate-limit evasion; all testing local against this codebase.

- Baseline: `npm test` = 22/22 pass (15 extension + 7 server).
- Test artifacts (scratchpad, not committed): `sent-attacks.mjs`, `server-attacks.mjs`, `load-test.mjs`,
  plus a Playwright storage-injection XSS test (run then removed).
- Scope covered: Pro gate, server auth/accounting/lifecycle, the `sent.js` zip/JSON/CSV parser,
  XSS/injection sinks, reload/interrupt states, storage/consent tampering, and a bounded load test.

## Severity summary (real issues, ranked)

| # | Severity | Issue | Status |
|---|----------|-------|--------|
| F1 | Medium | ReDoS (O(n²)) in `csv()` regex in `extension/src/sent.js` — tab freeze on crafted CSV | Vulnerable |
| F2 | Low | Zip bomb: unbounded decompression in `unzip()` (no output cap) | Vulnerable |
| F3 | Low | Malformed-zip paths throw raw `RangeError`/`TypeError` (not the friendly caught error) | Robustness |
| F4 | Low / by-design | Client Pro features (UNREPOST ALL, 6 tabs, comments/DM screen) fully bypassable locally | Documented, by design |
| F5 | Low / unverifiable | Age / under-18 gate is client-side only; server does no age check | By design, documented |
| F6 | Info | `javascript:` URL can reach an `href` via storage tampering (inert; CSP-blocked) | Defense-in-depth |
| F7 | Info | Auth accepts a raw key without the `Bearer ` prefix | Harmless |
| F8 | Info | CORS `*` on the license server | Acceptable (bearer header, not a cookie) |

**No high/critical issues found.** The server-side gate (real Claude access), the spend() accounting,
and the XSS surface are all sound. Full enumeration (70 vectors) below.

---

## 1. Pro gate — what is real vs. bypassable

The extension is public client code loaded unpacked, so anything the client decides is attacker-controlled.
The only real resource worth gating is **actual Claude API access**, which lives on the server behind a
valid license key + the server's `ANTHROPIC_API_KEY` + the monthly allowance.

| # | Vector | Result | Notes |
|---|--------|--------|-------|
| P1 | Edit `chrome.storage.local` to set a `settings.key` string | **No gain** | A key string alone is meaningless; server validates the hash. |
| P2 | Patch `app.js` so `hasPro()` returns `true` (UNREPOST ALL, 6 tabs, sent screen) | **Bypass — by design** | Client-only features. README says so. No access to Claude gained. |
| P3 | Patch `readAll()` to set `tabs=6` / skip `getPlan` | **Bypass — by design** | Concurrency is a client decision; not a protected resource. |
| P4 | Point `settings.server` at a localhost fake server returning `{removeAll,sent,tabs,left}` | **Bypass of client features only** | Unlocks UI gates; the fake server returns fake "Claude" results — the *real* Claude is never reached. |
| P5 | Replay a captured `getPlan` response | **N/A** | Client calls `getPlan` live over HTTPS each time; no MITM locally. |
| P6 | Forge a license key to call the real server's `/v1/check` | **Blocked (server)** | `findKey` returns null → 401. Key = `bs_`+160 random bits; unguessable. |
| P7 | Use an expired monthly key for Claude | **Blocked (server)** | `expired` → 402 before any `check()`; verified. |
| P8 | Exceed the 500/month Claude allowance | **Blocked (server)** | `spend()` enforces; no oversell even under race (see §7). |

**Conclusion (matches README):** UNREPOST ALL, the 6-tab speed-up, and the comments/DM screen are
client-side gates and are *fully bypassable locally by design*. The genuinely protected resource —
calls to Claude via the server's own API key, counted against a per-key monthly allowance — is enforced
server-side and was not bypassable. This is the correct security boundary; it is just worth stating
plainly in user-facing/marketing copy that local "Pro" tampering is possible and only the Claude check is server-enforced.

## 2. License server (`server/`) — tested with `server-attacks.mjs`

| # | Vector | Result | Severity |
|---|--------|--------|----------|
| S1 | Missing `Authorization` | 401 | SAFE |
| S2 | `Bearer ` with empty key | 401 | SAFE |
| S3 | Unknown/wrong key | 401 | SAFE |
| S4 | Key without `Bearer ` prefix | **200** (authenticates) | F7 Info — `replace(/^Bearer /, '')` only strips the prefix if present; lenient but harmless (client always sends the prefix). |
| S5 | Auth timing oracle on the key | SAFE | `hash(key)` then O(1) `Object.hasOwn` map lookup — no byte-by-byte secret compare to time. |
| S6 | `OPTIONS` preflight / CORS | 204, `ACAO:*` | F8 Info — acceptable: auth is a bearer header, not an ambient cookie, so a cross-origin page can't act without the key. Keep `HOST=127.0.0.1` (default) to avoid DNS-rebinding exposure of a dev box. |
| S7 | Body > `MAX_BODY` (1 MB) | 413 | SAFE (enforced while streaming, before `JSON.parse`). |
| S8 | Malformed JSON | 400 | SAFE |
| S9 | Duplicate JSON keys | 200 (last wins, then schema-validated) | SAFE |
| S10 | `items` length > 10 | 400 | SAFE (zod cap; bounds `spend()` and memory). |
| S11 | Injected/invalid `category` | 400 | SAFE (zod enum — no plan/path injection via categories). |
| S12 | `segments`/`text` oversize | 400 | SAFE (zod `max(120)`, `max(20_000)`). |
| S13 | Unknown path | 404 | SAFE |
| S14 | Wrong method (`POST /v1/plan`) | 404 | SAFE (exact url+method match; no routing injection). |
| S15 | Path traversal in URL (`/v1/../`) | 404 | SAFE (string `===` compare, not a filesystem route). |
| S16 | Plan injection (`PLANS[key.plan]`) | N/A | `key.plan` is server-set at creation to a validated plan; not client-reachable. |
| S17 | Expired key → `/v1/plan` and `/v1/check` | 402 both | SAFE (no Claude spend). |
| S18 | Expired key → `DELETE /v1/key` | 200 | SAFE & correct — deletion right preserved even after expiry (DELETE is handled before the expiry check). |
| S19 | `DELETE /v1/key` then reuse | 401; other keys untouched | SAFE (server's own suite also asserts this). |
| S20 | Error leakage | SAFE | 500 logs full error server-side only; `/v1/check` failure logs `name/status/message`, never request contents (politics/belief data). Generic messages to client. |
| S21 | `spend()` refund on `check()` failure double-counts under race | SAFE | Refund reads fresh `used` and subtracts; `Math.max(0,…)` floors at 0. |
| S22 | Key deleted mid-request (`keys[id]` undefined in `spend`) | Minor | Would throw → generic 500. Self-inflicted (delete your own key mid-check). Low. Optional: guard `if (!entry) return false`. |

## 3. `extension/src/sent.js` parser (UNTRUSTED input) — tested with `sent-attacks.mjs`

| # | Vector | Result | Severity |
|---|--------|--------|----------|
| C1 | **Zip bomb** (81 KB → 80 MB, 1029:1) | **VULNERABLE (F2)** | `unzip()` pipes the entry through `DecompressionStream` into `new Response(...).text()` with **no output-size cap**; the whole thing is buffered. A ~1 MB crafted entry → ~1 GB → tab crash. Low (user's own file, but a third party could hand a victim a crafted "data download"). **Fix:** cap decompressed bytes (stop reading past e.g. 64 MB per entry and throw the friendly error), and/or sanity-check the central-directory uncompressed size. |
| C2 | Path traversal in entry name (`../../etc/message_1.json`) | SAFE | Names are only regex-matched and the bytes read as content — no filesystem write sink (browser extension). |
| C3 | ZIP64 marker (`cd offset == 0xffffffff`) | SAFE | Explicit friendly error "too big to open here". |
| C4 | Huge declared central-dir size (`0xffffffff`) | SAFE | `file.slice` clamps to file size; no OOB, no crash. |
| C5 | Local-header offset points past EOF | **F3 Robustness** | Throws raw `RangeError: Offset is outside the bounds of the DataView`. Surfaces to the user as that raw string (shown as a notice), not the friendly "couldn't be read". No crash. |
| C6 | Corrupt deflate stream | **F3 Robustness** | Raw `TypeError` from `DecompressionStream`, same raw-message issue. |
| C7 | `nameSize` override huge → `new Uint8Array(buffer, i+46, nameSize)` | **F3 Robustness** | Raw `RangeError: Invalid typed array length`. |
| C8 | Non-deflate method (bzip2/AES) | Robustness | Any nonzero method is treated as `deflate-raw` → decompression error (same as C6). Benign. |
| C9 | Overlapping / crafted CD entry sizes | SAFE | Loop index increases ≥46 each step → always terminates; no infinite loop. |
| — | **F3 fix:** wrap the `unzip()` call in `sentBy()` (or the per-entry read) in the same try/catch that produces "One of those files couldn't be read…" so malformed zips never surface a raw engine error. |
| C10 | **Prototype pollution** via `__proto__`/`constructor` keys walked by `pairs()` | SAFE | `pairs()` only *reads* keys (`Object.entries`) and compares them; there is no `obj[key]=…` assignment sink. `Object.prototype` stays clean (verified). |
| C11 | **ReDoS** in `csv()` regex `(?:"((?:[^"]|"")*)"|…)` | **VULNERABLE (F1)** | Catastrophic O(n²) backtracking on an unterminated quoted field full of `""`: 60 K→656 ms, 120 K→2.6 s, 240 K→10.6 s, 480 K→**51 s** (clean doubling → quadratic). A ~0.5 MB crafted `comments.csv` freezes the tab's main thread for ~a minute (`sentBy` runs before the first `await sleep(0)`). Medium. **Fix:** use an unrolled, non-backtracking quoted-field pattern, e.g. `"([^"]*(?:""[^"]*)*)"`, or a hand-written scanner. |
| C12 | ReDoS in `WANTED` regex | SAFE | Linear (2000× on a 50 K name = 33 ms); no nested quantifiers over overlapping classes. |
| C13 | ReDoS in `readComments`/`parseLinks` regexes | SAFE | Single-level quantifiers; linear. |
| C14 | CSV / formula injection (`=cmd…` in a YouTube comment) | Info | Stored and shown via `textContent` (not executed, not exported to a spreadsheet by the app). Inert here; would only matter if the user re-exported "Your data" into a spreadsheet. |
| C15 | `youtubeText` parsing attacker JSON (`[${raw}]`) | SAFE | Only `.text` fields are concatenated; no sink; falls back to raw on parse error. |
| C16 | No cap on message/comment count | Info | 200 K messages parsed to memory in ~340 ms; no count cap, but it's the user's own file and only flagged items (text sliced to 280 chars) are persisted. |
| C17 | Wrong-owner attribution (someone else's words shown as yours) | SAFE | `me` must be a participant (`mine.some(... same(p, me))`) or it throws; a single 2-person Instagram chat (a coin-toss) is rejected. |
| C18 | `mend()` latin1→utf-8 reinterpret | SAFE | Guarded by regex + `fatal:true` decode with try/catch fallback. |

## 4. XSS / injection sinks — tested with a Playwright storage-injection test

Payloads (`<img onerror>`, `"><script>…`, `<svg onload>`, `javascript:` URL) were injected into stored
scan and sent items, then rendered through the real `card()`, `findingsList()`, `nameOf()`, `sentCard()` paths.
Result: **no `<script>` injected, no rogue `onerror` img, `window.__xss` never set, no dialog, payload shown as literal escaped text.**

| # | Sink | Result | Notes |
|---|------|--------|-------|
| X1 | Caption → `h('p',{}, caption)` | SAFE | `h()` passes children to `el.append(...)` → **text nodes**, never innerHTML. |
| X2 | Finding `quote`/`where` → `<q>`, `<span>` | SAFE | Text nodes. |
| X3 | `nameOf(item.author)` → `<h3>` | SAFE | Text node. |
| X4 | Chat name / message text (sent) → `sentCard` | SAFE | Text nodes. |
| X5 | `icon(name)` `svg.innerHTML = PATHS[name] ?? PATHS.other` | SAFE | `name` only *indexes* a fixed map; it is never interpolated into the HTML string. Unknown category → fixed `PATHS.other`. |
| X6 | `title`/`aria-label` attributes | SAFE | Set via `el.title = …` (property) as strings; no attribute-break. |
| X7 | `img src = item.cover` | SAFE | Even a `javascript:`/`data:text/html` string never executes as an image source; normal flow is a canvas data-URL from `thumbnail()`. |
| X8 | `href = item.url` (`javascript:` URL) | **F6 Info** | A `javascript:` string *can* be placed in an `href` (observed `jsHrefs=1`). It is inert at render; clicking is blocked by the page CSP (`script-src 'self'`, no `unsafe-inline`); and it's unreachable via normal flows (scan URLs are built as `https://…`; `sentBy` filters `url` to `^https://`). Reaching it needs direct storage tampering. **Hardening:** have the renderer drop any `href` whose protocol isn't `http(s):`. |
| X9 | `browser.js run()` builds `(${fn})(...${JSON.stringify(args)})` eval'd in the page | SAFE-ish | Runs in the *third-party page's* origin, not the extension — no privilege escalation, and `JSON.stringify` escapes quotes. Note only: prefer passing args via CDP `arguments` over string interpolation. |
| X10 | CSP review (`manifest.json`) | SAFE | `script-src 'self' 'wasm-unsafe-eval'; object-src 'self'` — no `unsafe-inline`/`unsafe-eval`; blocks injected inline/`javascript:` execution. |

## 5. Reload / interrupt mid-action (no payment exists)

| # | Vector | Result | Notes |
|---|--------|--------|-------|
| R1 | Reload / close tab mid-scan | SAFE | `beforeunload` warns while `state.busy`; `closeLeftovers()` tidies orphan tabs; items mid-`reading` reset to `waiting` on load. Covered by `closed-tab.test.js` ("pauses instead of calling posts clear"). |
| R2 | Stop mid-scan | SAFE | AbortController; already-read posts still get a verdict in `finally`. |
| R3 | Reload mid-removal → false "removed" | SAFE | Status is set to `removed` only *after* `platform.remove` succeeds; `save()` runs each loop iteration and strips the transient `removing` flag. A killed page leaves the item `flagged`. |
| R4 | Double-remove on retry | SAFE | `remove()` re-verifies live state and returns early if already not-reposted; TikTok/X/Reddit re-check after clicking. |
| R5 | Reload mid Pro-key save | SAFE | `settings` is assigned and saved only after `getPlan()` succeeds; interrupted save simply doesn't persist — no gate left half-open. |
| R6 | `autoRemove` after a stopped/broken scan | SAFE | Only runs when `job()` returns `finished===true`; a stop/abort returns falsy. |

## 6. Storage / consent tampering

| # | Vector | Result | Notes |
|---|--------|--------|-------|
| T1 | Forge a consent record (age/terms/claude/sent) in storage | **By design (F5)** | All consent lives in user-controlled `chrome.storage.local`; a user can forge their own records. This is the user lying to themselves; CHECKLIST item 17 states "Ages can't be verified." |
| T2 | Consent version downgrade | SAFE | `isCurrent` requires exact `version ===`; an old record is treated as absent → re-prompted. |
| T3 | Reach Claude with under-18 consent | By design / server-gap | UI blocks it (`claudeOn()` requires `isAdult`), but a patched client + a real key could send under-18 users' words to the server/Claude: **the server performs no age check.** Inherent to a client-side age gate. If this matters legally, the only real control is to stop gating age purely client-side. |
| T4 | Age gate flip teen→child after enabling | SAFE | `onchange` resets `parent.checked` and re-runs `ready()`; child disables the button and shows the refusal. |
| T5 | Enable Claude while under 18 via settings | SAFE (UI) | `onsubmit` only records `claude` consent when `isAdult`; otherwise deletes it. |
| T6 | "Delete my data" / "Withdraw everything" | SAFE | `chrome.storage.local.clear()` + reload; server key record deletion is a separate explicit action (`forgetKey` → `DELETE /v1/key`). |
| T7 | Stored `scans`/`sent` with hostile fields | SAFE | Covered by §4 — rendered as text. |

## 7. Bounded local load / stress (robustness) — `load-test.mjs`

- **Spend race / oversell:** 80 concurrent `/v1/check` × 10 items against a 500 allowance, with 120 ms of
  injected latency to maximize overlap across the `await`: exactly **50 succeeded (×10 = 500 charged), 30 denied,
  `left` reached 0 and never negative.** `spend()` is a fully synchronous read-modify-write
  (`readFileSync`→check→`writeFileSync`), so Node runs it to completion without yielding; the comment
  "Reserve before the slow part" holds. **No oversell. SAFE.**
- **HTTP robustness:** a real spawned `node server.js`, 3000 requests @ 100 concurrency (only `/v1/plan` +
  bad-auth — never `/v1/check`, so no Anthropic calls): 5725 rps, maxLatency 90 ms, **server stayed up**,
  auth enforced (2400 valid→200, 600 bad→401, 0 unexpected, 0 transport errors). SAFE.
- Note for production: the JSON-file key store is single-process (as the code comments say). The sync
  read-modify-write is safe for one process but will corrupt/oversell across multiple server copies — move
  to a real DB with atomic decrement before running more than one instance.

---

## Concrete fixes (by priority)

1. **F1 ReDoS (`csv()`):** replace `(?:"((?:[^"]|"")*)"|([^",\r\n]*))(,|\r?\n|$)` with a non-backtracking
   quoted-field pattern — `"([^"]*(?:""[^"]*)*)"` (unrolled) — or a hand-written character scanner. Verify
   the 480 KB fixture drops from ~51 s to milliseconds.
2. **F2 zip bomb:** in `unzip()`, cap decompressed output per entry (e.g. abort past ~64 MB and throw the
   existing friendly error); optionally reject if the central-directory uncompressed size is implausible.
3. **F3 ugly errors:** wrap the `unzip(file, WANTED)` call (and/or each entry decode) in the same
   try/catch that yields "One of those files couldn't be read…" so crafted zips never surface a raw
   `RangeError`/`TypeError`.
4. **F6 href hardening:** in the renderer, refuse any `href` whose protocol isn't `http:`/`https:`
   (defense-in-depth; CSP already blocks execution).
5. **F4/F5 clarity:** document (in-app/marketing) that local Pro tampering is possible and only the Claude
   check is server-enforced; if the under-18 rule must be guaranteed, don't rely on a client-only age gate.
6. **S22 (optional):** guard `spend()` against a key deleted mid-request (`if (!entry) return false`).
7. **Production:** replace the JSON key file with an atomic-decrement datastore before running >1 server.
