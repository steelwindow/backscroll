# Launch checklist

| | Item | Where it's handled | Still to do |
|---|---|---|---|
| 1 | Privacy policy | `extension/privacy.html` | Fill in the marked parts, attorney review |
| 2 | Terms of service | `extension/terms.html` | Same |
| 3 | Refund policy | `extension/refunds.html`. Refunds for faults, wrong charges and legal rights only, asked for through Help | Attorney to confirm the 7-day right to cancel |
| 4 | Cookie policy | `extension/cookies.html` | |
| 5 | Cookie notice | Bar at the bottom of the app until closed. No accept or reject, because no cookies are set | A real choice, if you ever add analytics or ads |
| 6 | Form consents | Separate for age, terms, sensitive data, comments and DMs, and the AI check. None pre-ticked, each can be withdrawn | |
| 7 | Only needed data | An email and password for the account. No names or birth dates. Captions and pictures are kept for flagged posts only, in the browser | |
| 8 | Third-party code | `extension/licenses.html`. Text recognition is bundled and runs offline. No analytics, ads or trackers | Check again whenever you add a library |
| 9 | Dark patterns | No countdowns, pre-ticked boxes or guilt wording. The slider starts on free, and shows what a scan uses before it starts. The monthly price doesn't renew by itself | Keep your checkout page the same way |
| 10 | Hidden fees | Full prices in the app and terms | Your payment company must show tax before paying |
| 11 | Fake reviews | There are none, and the terms rule them out | |
| 12 | Unsupported claims | The app says what it does, and that it makes mistakes | Hold your store page and adverts to the same standard |
| 13 | Alt text | Covers are described. Decoration is hidden from screen readers | |
| 14 | Contrast | Checked against WCAG AA by `test/accessibility.test.js` | |
| 15 | Keyboard | Everything works without a mouse, with visible focus and a skip link. Same test | |
| 16 | Contact | One email address, `CONTACT` in `extension/src/business.js`, at the foot of every page | Fill it in. Before selling, fill in `SELLER` too: the law appears to require your name, address and phone |
| 17 | Children | Under 13 is refused. 13 to 17 needs a parent to agree, and nothing they've written leaves the computer | Ages can't be verified |
| 18 | Unsubscribe link | Only codes and refund replies are emailed, which don't need one. The privacy notice says so | Add one if you ever send marketing |
| 19 | Stock images | None. Icons are drawn for this app and fonts are open licensed | License any you add to a store page |
| 20 | Data deletion | "Your data" deletes everything in the browser. "Account" deletes the account on the server | |
