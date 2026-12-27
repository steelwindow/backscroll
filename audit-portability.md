# Backscroll — Portability, Responsive UI & Identity/Abuse audit

Read-only review. Branch `claude/vibrant-einstein-u2ahe1`. No code changed, nothing committed.

**Build/tests:** `npm install` (root + `server/`) clean. `npm test` → 15 extension tests + 7 server tests, **all pass**. Playwright Chromium loads the unpacked extension and the full-page app via `test/harness.js`.

Screenshots referenced below live in `/tmp/claude-0/s/266624116208/scratchpad/shots/`.

---

## 1. Portability — which browsers can actually run this?

### The hard constraint: `chrome.debugger` (CDP)

The entire scanning engine drives a real tab through the Chrome DevTools Protocol. `extension/src/browser.js` calls `chrome.debugger.attach`, `.sendCommand`, `.onEvent`/`.onDetach`, and issues CDP methods `Page.enable`, `Emulation.setFocusEmulationEnabled`, `Page.navigate`, `Page.startScreencast`, `Page.captureScreenshot`, `Runtime.evaluate`, `Input.dispatchMouseEvent`. **`chrome.debugger` is a Chromium-only API.** It does not exist in Firefox or Safari, and there is no equivalent. Everything else (scan, read, take-down) is built on it, so a browser without `chrome.debugger` cannot run the product at all — not in degraded form.

Other platform features used, and their portability (all are fine on the Chromium target):

| Feature | Where used | Portability |
|---|---|---|
| MV3 service-worker background | `background.js`, manifest | Chromium yes; Firefox MV3 differs (background scripts); moot — blocked by `debugger` anyway |
| `chrome.debugger` / CDP | `src/browser.js` | **Chromium only** — the blocker |
| `chrome.storage.session` | `src/browser.js` | Chrome 102+, Edge, Brave |
| `chrome.runtime.getContexts` | `background.js` | Chrome 116+ (covered by min 120) |
| `unlimitedStorage` + `chrome.storage.local` | manifest, `app.js` | Chromium |
| module `Worker` timer | `src/timer.js`, `src/browser.js` | all modern browsers |
| `OffscreenCanvas` / `createImageBitmap` / `convertToBlob` | `src/ocr.js`, `src/reader.js` | all modern browsers |
| `DecompressionStream('deflate-raw')` | `src/sent.js` (zip reader) | Chrome 103+, FF 113+, Safari 16.4+ |
| Tesseract SIMD **WASM** + `wasm-unsafe-eval` CSP | `src/ocr.js`, manifest CSP | Chromium; the CSP token is MV3-Chromium syntax |
| `navigator.hardwareConcurrency` | `src/ocr.js` | all modern browsers |

### Browser support table

| Browser | Installs? | Core scan (CDP) | Verdict |
|---|---|---|---|
| **Chrome ≥120, desktop** | Yes | Yes | **Supported.** The only target with any live testing (TikTok signed-out only — see README). |
| **Edge (Chromium), desktop** | Yes (repackage/sideload) | Yes — supports `chrome.debugger` | **Very likely works; untested.** Worth a smoke test. |
| **Brave, desktop** | Yes | Yes | **Likely works; untested.** Brave Shields may alter the social sites' DOM and break selectors; test with Shields down. |
| **Opera / Vivaldi (Chromium)** | Yes | Yes | Likely works; untested. |
| **Firefox (any)** | **No** — no `chrome.debugger` | **No** | **Not supported.** Would require a full rewrite of the driving engine; there is no CDP equivalent. |
| **Safari (macOS/iOS)** | **No** — needs Xcode conversion; no `chrome.debugger` | **No** | **Not supported.** |
| **Any mobile browser** | **No** — no extension + multi-tab + debugger model | **No** | **Not supported. Desktop-only by nature.** |

`minimum_chrome_version: "120"` in the manifest is a correct **install-time gate**: Chrome below 120 refuses to load the extension rather than half-running. Good.

### Does it degrade sanely on an unsupported browser?

**Mostly by accident, and there is a gap.**

- **Firefox/Safari:** the manifest itself won't load, so a user never reaches a broken app — acceptable, but there is no store listing or doc line telling a Firefox/Safari user "Chromium only" beyond README prose. Low priority.
- **Runtime capability gap (the real finding):** `app.html` is a plain DOM page; it renders fully even if the extension APIs are absent. There is **no feature detection** anywhere (grep for `typeof chrome`, `chrome.debugger` guards, browser sniffing → none). If the app ever runs where `chrome.debugger`/`chrome.storage.session` is missing (an odd Chromium fork, a future API removal, or someone opening `app.html` outside the extension context), the landing page paints normally and the failure only surfaces **after** the user types a name and clicks Scan: `job()`'s catch sets `scan.notice = err.message`, showing a raw technical string like "Cannot read properties of undefined". That's not *silent*, but it's cryptic and late.
- **Recommendation (advice only):** add a one-time capability check at startup (`if (!chrome.debugger || !chrome.storage?.session) showUnsupported()`) that disables the Scan button and shows a plain "Backscroll needs desktop Chrome 120+ (or a Chromium browser)" banner. Cheap, closes the gap, and makes the desktop/Chromium requirement explicit in-product.

---

## 2. Responsive UI

Layout is a CSS grid (`224px` rail + fluid main) with breakpoints at **1180px** (hides the decorative phones illustration) and **860px** (rail collapses to a horizontal scroll strip, category grid → single column, cards reflow). `prefers-reduced-motion` is honored. Viewport meta is correct. Checked at desktop (1360), tablet (820) and phone (400).

| Screen | Desktop 1360 | Phone 400 | Notes |
|---|---|---|---|
| Landing / categories | `01-landing-desk.png` | `01-landing-phone.png` | Clean. 3-col category grid → 1-col; scan box stacks; rail → horizontal nav. Good tap targets. |
| Settings (Pro key) dialog | `02-settings-desk.png` | `02-settings-phone.png` | `width: min(520px, 100vw−32px)` fits phone with margin. Fine. |
| Your data | `03-data-desk.png` | `03-data-phone.png` | Buttons wrap cleanly; Delete/Download reflow. Good. |
| Privacy / Terms / Refunds / Cookies / Licenses | `04-privacy-desk.png` … | `04-privacy-phone.png` … | Documents are max-width centered; reflow perfectly at 400px. |

**No layout breaks, overflow, or clipped controls found at any width.** Findings are minor/cosmetic:

1. **Rail horizontal scroll on narrow widths (by design).** At ≤860px the platform rail becomes a horizontally scrolling strip; the last items (YouTube, Reddit, Comments & DMs) are off-screen until scrolled (the "i" of Instagram's neighbor is clipped at the right edge in `03-data-phone.png`, signalling more). This is an intentional, common pattern and works, but there's no scroll affordance/fade hint — a user could miss that more platforms exist. Consider a right-edge fade or wrapping to two rows.
2. **Placeholder business details are visible app-wide.** The footer shows highlighted `[business name], [address], [email], [phone]`, and `privacy.html` shows `[business name]/[address]/[name, email]` and a yellow "Draft — have a Jamaican attorney review" banner. This is expected (CHECKLIST items 1–3, 16: "fill it in") and not a layout bug, but it must be filled before any public/paid release.

Tap targets (nav buttons, checkboxes, dialog buttons) are comfortably ≥40px. Focus styling, skip link (`a.skip`), and keyboard paths are present and covered by `test/accessibility.test.js` (axe-core) — out of scope here but noted as green.

---

## 3. Identity & abuse model

### What exists

No sign-in, no accounts, no email, no password — deliberate ("never log in"; users are already logged into the social networks in their own browser). **The only identity is a Pro license key** (`bs_` + 40 hex chars), validated server-side in `server/keys.js` + `server/server.js`. Keys are minted by hand (`make-key.js`); there is no checkout (`BUY` is empty in `app.js`). The server stores only a **sha256 hash** of the key, never the key itself.

The server meters exactly one thing: **Claude checks, capped at 500/month per key** (`PLANS.*.monthly`). Everything else that is "Pro" — `tabs: 6` (parallelism), `removeAll` (UNREPOST ALL), `sent` (comments/DMs screen) — is **client-gated only**. The README states this plainly: *"The extension's code is public, so someone could change how many posts it reads at once, or unlock UNREPOST ALL. The Claude check is what the server really controls."*

### Key sharing — does the cap bound abuse?

**For the metered resource (Claude), yes — fully.** I verified this with a bounded local robustness test (local server, stubbed Claude, moderate concurrency):

- 200 concurrent `/v1/plan` → all 200 OK.
- 100 valid + 50 bogus-key `/v1/check` → 100 OK, 50 → 401. Auth holds under load.
- **Overspend guard:** cap 500, fired 60 requests × 10 items = 600 attempted → exactly 50 requests (500 checks) succeeded, 10 → 402, remaining allowance floored at **0, never negative.** `spend()` reserves the quota *before* the slow Claude call, so parallel Pro requests (6 tabs) cannot overspend.
- Malformed/oversized bodies → 400/413, no crash; server stayed up throughout.

So one key shared by N people shares one 500/month Claude budget — **Claude cost is bounded per key regardless of sharing.** That is the one cost vector the operator pays for, and it's capped.

**For the client-gated features, there is nothing to share.** Because the extension is open-source and loaded unpacked, anyone can flip `removeAll`/`tabs`/`sent` in local JS with no key at all. But — crucially — these features cost the operator **nothing** (they drive the *user's own* logged-in session in the *user's own* browser; no server involvement). So "abuse" here is purely **foregone revenue** from people who patch instead of paying, not a cost or safety risk. `tabs`/`removeAll`/`sent` cannot be meaningfully enforced client-side and never will be; treat them as honor-system perks.

### Refund-then-keep-using, and lifetime cost risk

- **Refund then keep using:** nothing links a refund to a key. To actually revoke, the operator must `deleteKey(id)` by the key's hash (the DELETE `/v1/key` path exists, and `make-key`/`renew` tooling exists, but there's no listed admin "revoke by id" command). For monthly keys the exposure self-limits at renewal; for lifetime keys a refunded customer keeps Claude access indefinitely unless manually revoked. Minor, but add a revoke command before taking payments.
- **Lifetime key is the biggest economic exposure.** `lifetime` ($20 once) grants **500 Opus checks every month, forever.** A single $20 key can consume 500 Opus 5.6 checks/month indefinitely; depending on token sizes that can exceed $20 within months. The README flags it ("Measure real costs before raising the allowance of 500"), but the structural risk is the *perpetual monthly entitlement on a one-time payment*, not just the number 500.

### Do they need emails/accounts at all?

**Recommendation: No — stay accountless.** For a privacy-first app under Jamaica's Data Protection Act 2020, collecting email would:

| | Keep accountless (current) | Add email/accounts |
|---|---|---|
| Privacy positioning | Matches the whole pitch ("never log in", collect no email) | Contradicts it; undermines marketing |
| Jamaica DPA 2020 burden | Minimal PII (key hash + usage counters) | Email = personal data: more to secure, breach-notify, delete; heavier OIC posture |
| Curbs the real leak? | — | **No** — client features stay unenforceable with or without accounts |
| Refund / key recovery | Manual | Easier (bind key ↔ person) |
| Cost control | Already capped per key | No improvement |

The only things accounts buy are refund/chargeback handling and key recovery — neither requires accounts to solve, and the metered resource is already capped per key, so sharing creates no runaway cost. **Note explicitly: the brief's "email verification to make sure people are real" describes a feature that does not and should not exist here** — there is no user you could email-verify; users authenticate to the social networks themselves. Do not build sign-in or email verification.

### Lightest options to curb key-sharing (if they ever want to) — do NOT implement

1. **Seat cap via random install ID (no PII).** Extension generates a random UUID per install, sends it as a header; server refuses a key after it's seen from more than N distinct install IDs in a month. Bounds sharing without any personal data. Lightest real fix.
2. **Remove the lifetime perpetual-Claude risk:** make lifetime cover only the client features, and sell Claude checks as **prepaid consumable credits** (top-ups). Then Claude spend can never exceed what was paid — kills the lifetime exposure entirely.
3. **Shorten the useful window:** monthly keys already expire/renew; lean on that and drop or reprice lifetime.
4. **Basic per-key/per-IP rate limit** (see below) — mild anti-abuse, no PII.

### Other server hardening notes (advice only)

- **No rate limiting on any endpoint** (confirmed — `server/server.js` has none). `/v1/plan`, DELETE, OPTIONS are unmetered; `/v1/check` is bounded only by the monthly quota. A valid key can hammer `/v1/plan` freely, and anyone can spray 401s. Add a cheap per-IP / per-key limiter before public launch.
- **`keys.json` read-modify-write is single-process-safe but races across processes** — `keys.js` already warns "move to a real database before running more than one copy." Honor that before scaling past one server. (Within one process my concurrency test showed no overspend, because `spend()` is synchronous fs before the `await`.)
- **Good practices confirmed:** key stored only as sha256 hash; errors never log request contents (deliberately, to avoid leaking politics/beliefs); refund path `spend(id, -n)` is floored at 0; `CORS: *` is safe here because auth is a header (not a cookie), so there is no CSRF surface.

---

## Summary of actionable items (none blocking; advice only)
1. Add a startup capability check + "desktop Chromium 120+ only" banner so an unsupported runtime fails clearly, not cryptically after a scan click.
2. Smoke-test on Edge and Brave (expected to work); document Firefox/Safari/mobile as unsupported in the store/README.
3. Add a scroll affordance to the collapsed rail so users see all platforms at ≤860px.
4. Fill business/legal placeholders (CHECKLIST 1–3, 16) before any paid release.
5. Rethink the lifetime plan's perpetual monthly Claude entitlement (prepaid credits or client-only lifetime); add a key-revoke command for refunds.
6. Add basic rate limiting; move keys to a real DB before running more than one server copy.
7. Stay accountless — do **not** add sign-in/email verification; if sharing ever needs curbing, use a random install-ID seat cap (no PII).
