# Backscroll audit — code, UI, and legal/privacy review

Reviewer: automated read-only audit (Opus). Branch `claude/vibrant-einstein-u2ahe1`.
Scope: `extension/`, `server/`, `test/`, policy pages, repo hygiene. No code changed, nothing committed/pushed.

Suite status: `npm test` → **22 passing** (15 extension + 7 server). Playwright screenshots captured at 1360px and 400px for welcome/age-gate, scan setup, results + UNREPOST ALL, the removal confirm dialog, comments & DMs (free + Pro), the Pro dialog, and Your data. Screenshots: `/tmp/claude-0/s/266624116208/scratchpad/shots/{welcome,setup,results,confirm,sent-free,sent-pro,pro-dialog,yourdata}-{1360,400}.png`.

---

## 1. Top-line verdict

The app is well built, candid, and unusually privacy-conscious for what it does. The code matches almost every claim in the policy pages. The serious risks are **not** functional bugs — they are (a) the gap between the "only your own account" promise and what the code actually enforces, and (b) the legal/platform exposure of a *monetized* `chrome.debugger` automation tool. Address those before charging anyone.

---

## 2. Code bugs & robustness

### HIGH (design/correctness)
- **B1. Account ownership is never enforced when reading — only when removing.** `checkAccount()` is called only in `extension/src/platforms/tiktok.js:147` and `extension/src/platforms/x.js:71`, both inside `remove()`. `find()`/`resume()`/`readAll()` (`extension/app.js:111-228`) and every platform `list()`/`read()` run with **no** check that the scanned username is the signed-in user. Reddit/YouTube/Instagram have no signed-in check at all. Result: Backscroll will happily scan, OCR, transcribe, and categorize **any public account's** reposts/posts/comments. The "only accounts that are mine" promise is contractual only. This is the single most important issue — see L1. (Severity: High legal / Medium code.)

### MEDIUM
- **B2. Basic-check `critical` flag is computed per-post, not per-finding.** `checkLocally()` sets `const critical = CRITICISM.test(everything)` once over the whole post (`extension/src/rules.js:256-257`) and stamps it on every finding (`:269`). Selection then does `item.selected = findings.some(f => !f.critical)` (`extension/app.js:181`). Consequences: (1) any post containing a CRITICISM trigger word — which includes `toxic`, `anti`, `awareness`, `history`, `warning signs` (`rules.js:211`) — marks *all* its findings critical, so a genuinely harmful post that happens to contain such a word is left **unselected by default and excluded from auto-unrepost**; (2) spurious "This may be criticising it" labels appear on unrelated findings. The Claude check does this correctly per-finding; the basic check cannot, but the blast radius should be narrowed (e.g. only the segment that matched, not the whole post).

### LOW
- **B3. Dead condition.** `results()` includes `(i.status === 'clear' && i.error)` in `listed` (`extension/app.js:698`), but `settle()` only sets `item.error` for status `'failed'` (`app.js:174`). A `clear` item never carries `.error`; the branch is unreachable.
- **B4. Best-effort check refund.** On a Claude failure the server refunds with `spend(key.id, -items.length)` (`server/server.js:61`). If the process dies between the reserve (`:55`) and the refund, the user is silently over-charged checks for the month. Acceptable for a single-node JSON-file backend, but worth a note/monitor.
- **B5. YouTube scans third-party content.** Public playlists can contain other people's videos; `list()` sweeps them (`extension/src/platforms/youtube.js:30-38`) and they get OCR'd/flagged under the user's scan. Removal is manual so nothing is deleted, but it reads non-owned content (ties to B1/L1). Disclosed in the intro copy.
- **B6. No overall time budget on `readVideo`.** Up to 60 frames × (seek + OCR) per video (`extension/src/reader.js:111-156`), with a 3 s per-seek timeout. A long scan of many videos is CPU-heavy and slow; a pathological video could stall a worker for minutes. Not a correctness bug, but the only real "hang" surface.

### Highest-value missing tests
1. **Ownership gap is untested and unguarded** — there is no test asserting that reading a non-owned account is refused, because the code doesn't refuse it. If B1/L1 is fixed, this becomes the test to add first.
2. `checkSent()` end-to-end (`app.js:323-357`): Pro gating, abort mid-run, the 280-char truncation, the 200-item yield. `test/sent.test.js` covers `sentBy()` parsing only, not the app flow.
3. `unrepostAll()` choice construction and the same-length dedup (`app.js:278-290`) — currently only the happy TikTok path in `auto.test.js`/`tiktok.test.js` exercises removal.
4. Server `spend()` concurrency and month rollover + refund (`server/keys.js:72-80`) — only renew is tested.

---

## 3. UI / UX

Overall: polished, coherent Jamaican-palette design, strong type hierarchy, honest microcopy. No dark patterns found — consents are unticked by default and separate (welcome screen), prices are shown before anything is asked, there are no countdowns, and the monthly plan does not auto-renew. The removal confirm dialog (`confirm-1360.png`) leads with the ToS risk and "deleted doesn't mean erased," and critical-only posts are unticked with an explanation (`results-1360.png`) — good restraint.

Findings:
- **U1 (Medium). Business placeholders are visible everywhere.** Every footer and all five policy pages render yellow `[business name] [address] [email] [phone]` marks (all screenshots; `extension/src/business.js:3-8`). Looks unfinished and leaves the DSAR/refund contact non-functional. Must be filled before launch.
- **U2 (Low). Mobile nav hides "Comments and DMs."** At ≤860px the platform rail becomes a horizontal scroller (`extension/app.css` `@media (max-width:860px) .rail ul { overflow-x:auto }`). The 6th item has a two-line label and sits off-screen with no scroll affordance (`setup-400.png`, `results-400.png`) — a discoverability risk for a headline Pro feature.
- **U3 (Low). Pro dialog shows prices you can't act on.** With `BUY` empty it shows US$5/US$20 plus "Pro isn't on sale yet" and no Buy buttons (`pro-dialog-1360.png`). Intentional pre-launch, mildly confusing; fine for now.
- **U4 (Info). Contrast.** `test/accessibility.test.js` (axe) passes at both widths, but axe doesn't check text over gradients or the many `--ink-soft` on `--mist` `.fine` captions, which are borderline. Worth a manual spot-check before launch.

---

## 4. Privacy / legal loopholes

Cross-checked each policy page against actual code. Claims are largely accurate (no analytics/ads/trackers confirmed; OCR is local — `extension/src/ocr.js`; only post *words* go to the server — `extension/src/api.js:29-35`; DMs are never sent — `app.js:323` stays local; server does not persist post words — `server/server.js:50-66`). The gaps:

- **L1 (High). "Only your own account" is a promise the product doesn't keep.** Per B1, the code scans any public account. A monetized tool that lets anyone scan, transcribe, and categorize a third party's public posts for drugs/politics/sexuality/immigration is functionally **surveillance/profiling software** — a Chrome Web Store "spyware/surveillance" rejection risk, a Jamaica DPA problem (you'd be processing *other people's* sensitive data without their consent), and a reputational/stalkerware risk. Fix: enforce `signed-in == scanned` before `list`/`read` on TikTok/X (reuse `checkAccount`); for Reddit/YouTube/Instagram add a detectable ownership check or, at minimum, gate scanning behind a signed-in session on that site plus per-scan rate limits, so it can't be pointed at arbitrary strangers at scale.

- **L2 (High). Monetized `chrome.debugger` automation of third-party logged-in sessions.** The extension drives TikTok/X/IG/YouTube/Reddit via the `debugger` permission (`extension/manifest.json:8`, `extension/src/browser.js`). CWS reviewers frequently reject debugger-based automation; each platform's ToS prohibits automated access/anti-circumvention; charging money raises platform-legal and computer-misuse exposure well above a personal script. `privacy.html:37` asserts Chrome "Limited Use" compliance, but automation + DOM/network reads may not satisfy a reviewer. Fix: get a lawyer's read on platform ToS exposure in Jamaica; expect CWS friction; consider a data-download-only mode for everything (as already done for comments/DMs) to reduce the automation surface.

- **L3 (Medium). Jamaica DPA 2020 obligations not yet met.** DPO is a placeholder (`privacy.html:14` `[name, email]`); OIC registration is a to-do (README). Sensitive data (political/religious/sexual/immigration) is processed and transferred cross-border to Anthropic in the US. Consent exists (`CLAUDE` consent, `extension/src/consent.js:12`) and teens have the Claude check force-disabled (good), but you still need: registration, an appointed DPO, a documented cross-border-transfer basis, and legal sign-off on processing 13–17-year-olds' sensitive data (parental consent is unverifiable — `welcome()`).

- **L4 (Medium). Liability and lifetime-key terms are unwritten.** `terms.html:33` `[Limits on liability, for your attorney to write]` and `terms.html:31` `[What happens to lifetime keys if the service closes]`. A "works for as long as Backscroll runs" lifetime promise, combined with no wind-down clause, no liability cap, and the real possibility of account suspension or wrongly-deleted posts, is meaningful exposure. Attorney must draft liability limits, a lifetime-key/service-termination clause, and the indemnity.

- **L5 (Medium). Trader identity missing.** Same as U1 — consumer-protection law and CWS require an identifiable trader and working contact. `extension/src/business.js` must be filled; until then the DSAR route ("write to [email]", `privacy.html:45`) and refund route (`refunds.html`) don't work.

- **L6 (Medium). Irreversible auto-delete + known false positives.** The requested "delete everything after a scan / unrepost everything flagged" flow (`autoRemove`, `app.js:134-142`; setup checkbox `app.js:631`) removes content with no review, off a basic word-match that the UI itself admits has "false alarms and misses." It is disclosed (`terms.html:21`, the checkbox sub-label) and correctly **not** offered for irreversible Reddit deletes (`canRemoveEvery` is unset on Reddit), which is the right call. Residual risk is consumer-harm/chargebacks from users who "don't bother reading." Keep the pre-scan warning; consider a post-run summary with an undo window for the reversible platforms.

- **L7 (Low). Refund periods are placeholders.** `refunds.html` `[14 days]/[60 days]/[10 days]` — confirm and honour, or it's an unfair-practice risk.

- **L8 (Low). Age gate is self-declared/bypassable.** Honest and disclosed ("we can't check anyone's age"), under-13 is blocked in UI, and minors can't send anything to Claude — but COPPA/DPA exposure remains if under-13s self-select "18+."

- **L9 (Low, positive). Privacy claims match behavior.** No analytics/trackers, local OCR, words-only server payload, no DM egress, server non-persistence of post words, and the data-deletion + server-key-deletion flows all check out against the code. The unsubscribe claim (`privacy.html:38`) is accurate because no email is sent.

---

## 5. Repo hygiene

- **No committed secrets.** No `keys.json`, no API keys in tree or history (`git grep` over all refs clean). `server/data/` is gitignored and absent on disk.
- **`.gitignore` is correct** (node_modules, server/data, logs, archives).
- **No `LICENSE` file.** README says "Download this repository and unzip it," but the project itself is unlicensed → default all-rights-reserved. `licenses.html` covers third-party libraries only. Add a LICENSE if open-source is intended, or state proprietary explicitly.
- **README is accurate and admirably candid** ("Not checked live yet… tested against stand-in sites only"), and matches the code.
- **History is clean** (3 commits, nothing embarrassing).

---

## 6. Ranked priorities before charging money

1. **L1/B1** — enforce "your own account only" in code (or you're shipping a stranger-profiling tool). 
2. **L2** — legal/CWS review of monetized `debugger` automation vs platform ToS.
3. **L3/L4/L5** — DPA registration + DPO, attorney-drafted liability/lifetime/termination terms, and fill in business details.
4. **B2** — fix per-post `critical` over-broadness so the basic check doesn't hide harmful posts from auto-removal.
5. **L6** — keep auto-delete gated/warned; add an undo window for reversible platforms.
6. Add the missing tests in §2; fill the refund placeholders (L7).
