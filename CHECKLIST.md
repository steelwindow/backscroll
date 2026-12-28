# Good practice checklist

Backscroll is free and has no server, so anything about payment, refunds or customer accounts no longer applies.

| Item | Where it's handled |
|---|---|
| Privacy policy | `extension/privacy.html` |
| Terms of service | `extension/terms.html`. Not reviewed by an attorney |
| Cookies | `extension/cookies.html`, and a bar in the app until closed. No accept or reject, because no cookies are set |
| Consents | Separate for age, terms, sensitive data, and comments and DMs. None pre-ticked, each can be withdrawn |
| Only needed data | No names, emails or birth dates. Captions and pictures are kept for flagged posts only, in the browser |
| Third-party code | `extension/licenses.html`. Text recognition is bundled and runs offline. No analytics, ads or trackers |
| Dark patterns, fake reviews, unsupported claims | None. The app says what it does, and that it makes mistakes |
| Alt text, contrast, keyboard | Checked by `test/accessibility.test.js` |
| Contact | This repository's Issues page, `CONTACT` in `extension/src/business.js` |
| Children | Under 13 is refused. 13 to 17 needs a parent to agree. Ages can't be verified |
| Images and fonts | Icons are drawn for this app and fonts are open licensed |
| Data deletion | "Your data" deletes everything, and nothing is held anywhere else |
