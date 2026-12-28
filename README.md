# Backscroll

Scans your reposts for harmful, illegal or embarrassing content that could cost you a job, a visa or a trip through customs, so you can take it down.

Checks your own reposts and posts for things you wouldn't want tied to your name, and helps you take them down. It's a Chrome extension with a full-page app, plus a small server for accounts and the AI check. **Nobody can sign up until that server is running**, see [Server](#server).

## Install

1. Download this repository and unzip it.
2. In Chrome on a computer, open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and choose the `extension` folder inside it.
4. Sign in to the social networks as you normally would, then click the Backscroll icon.

## What each platform does

| | Finds | Reads | Takes down |
|---|---|---|---|
| TikTok | Your public Reposts tab | Caption, hashtags, transcript, words in videos and slides | Yes |
| X | Reposts on your profile | Post, quoted post, words in pictures and videos | Yes |
| Instagram | Your Reposts tab | Caption, words in slides and reels (no speech) | You do it |
| YouTube | Your videos, Shorts, public playlists | Title, description, tags, transcript, words on screen | You do it |
| Reddit | Your posts and comments | Text, crossposts, words in pictures (not video) | Yes, by deleting |

It only scans the account that's signed in on that site in the same browser. Before reading anything, it looks at who's signed in and stops if it's nobody, someone else, or it can't tell. The site itself holds the login; Backscroll never sees a password.

Taking things down one at a time is free. **UNREPOST ALL** is part of Pro (US$5 a month, or US$20 once).

## Comments and DMs

Part of Pro. These come from the copy of your data each site lets you download, so nothing is automated inside your inbox. It asks for its own consent, keeps only what you wrote, and checks it on your computer with the word lists. It is never sent to the AI.

| | Comments | Messages | Deleting a message for everyone |
|---|---|---|---|
| TikTok | Yes | Yes | “Delete for everyone”, reportedly only for a few minutes |
| Instagram | Yes | Yes | “Unsend” |
| X | Replies and posts | Yes | X says it only removes your own copy |
| YouTube | Yes | None on the site | |
| Reddit | In the normal scan | Not yet | |

Backscroll can't delete these for you. It shows where each one is and how to remove it for everyone, and marks a message “Others can still see it” if you could only delete your own copy. Deleted doesn't mean erased: people may have screenshots.

## What it looks for

35 categories in five groups: hate and prejudice, visas and borders, crime and safety, jobs and school, and ideas and opinions. Presets pick the ones that matter for travel or for jobs. They're defined in `extension/src/rules.js`, with the instructions Claude gets in `server/schema.js`.

These are things visa officers and employers may look at, not a list of what's illegal. Taking a post down doesn't remove the duty to list your accounts truthfully on a visa form.

## How the checking works

It borrows the layered approach of large-scale content scanning, but only on your own public posts and only with your consent:

1. **Collect** the words from every part of a post, on your computer.
2. **Match** them against word lists and your own watch words.
3. **Judge** context with an AI (Claude), if you moved the depth slider past “Word match” and agreed to it.
4. **You decide.** Nothing comes down unless you click, or ticked “Unrepost everything flagged as soon as the scan ends” before a Pro scan on TikTok or X. That option leaves posts that seem to criticise something.

It never opens your inbox or email, and skips what other people sent you. Intercepting other people's private communications is an offence under Jamaica's Interception of Communications Act.

## Policies and good practice

`CHECKLIST.md` lists each one, where it's handled, and what's still yours to do. Your contact email goes in `extension/src/business.js`.

## When a site changes

Each site has one file in `extension/src/platforms`. If a scan suddenly finds nothing, the site has probably renamed something that file looks for.

## Accounts, checks and credits

| | Free | Pro, US$5 a month | Pro, US$20 once |
|---|---|---|---|
| Word match scans | Unlimited | Unlimited | Unlimited |
| AI checks | None | 4, which end with the month | 20 in all, no end date |
| Free credits | 300, once per person | The same | The same |
| More credits | US$5 for 500 | The same | The same |
| UNREPOST ALL, comments and DMs, faster reading | | Yes | Yes |

A check is one scan by the AI, up to 100 posts. It's used even if nothing is found, and given back if the AI couldn't look at anything. When the plan's checks run out, one check costs 100 credits. The depth slider sets how hard the AI thinks:

| Depth | Checks | Claude effort | Posts per request |
|---|---|---|---|
| Word match | Free | Not used | |
| Quick | 1 | Low | 10 |
| Careful | 2 | Medium | 5 |
| Deep | 3 | High | 3 |

### Why each sale makes money

Every check has a spending cap, counted from the AI's real bill. When a scan reaches it, the rest of its posts get word match. So this is the worst each sale can do, with every check used up to its cap of US$0.60:

| Sale | Left after payment fees | Most the AI can cost | Left for you |
|---|---|---|---|
| Monthly, US$5 | about US$3.55 | 4 × 0.60 = 2.40 | US$1.15 |
| Lifetime, US$20 | about US$16.62 | 20 × 0.60 = 12.00 | US$4.62 |
| 500 credits, US$5 | about US$3.55 | 5 × 0.60 = 3.00 | US$0.55 |

The fees are set higher than any found in research, not taken from a real payout. `server.test.js` fails if a price change breaks this.

What this doesn't cover:

- **Hosting**, about US$7 to 8 a month. In the worst case that takes seven monthly sales to pay for.
- **Free credits.** They earn nothing, so they use a cheaper AI (Claude Haiku 5.5) and stop for everyone once they've cost US$5 in a month. Change that with `BACKSCROLL_FREE_BUDGET`; 0 turns them off.
- **Refunds.** If someone uses their checks and then cancels, you've paid for the AI and may lose the payment fee too.
- **Tax.**

Prices, checks and caps are at the top of `server/accounts.js`. The AI's prices are at the top of `server/check.js`: update them if Anthropic changes its own.

## Server

```sh
cd server
npm install
ant auth login   # or set ANTHROPIC_API_KEY, ant CLI: https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart
npm start        # http://localhost:8787
```

### Putting it online

`render.yaml` sets it up on [Render](https://render.com), with HTTPS and a disk that keeps the accounts. Check Render's prices first: expect about US$7 a month, plus about US$0.25 for the disk. The free plan has no disk, so every account would be lost whenever it restarts.

1. In the [Claude Console](https://platform.claude.com), set a monthly spending limit and create an API key. Have the Brevo key from the next section ready too.
2. Sign up at Render with your GitHub account and let it see this repository.
3. Choose New, then Blueprint, pick this repository and the branch with the code, and paste the keys where it asks. Don't put them anywhere else.
4. Open `https://your-address/health`. `{}` means it's working.
5. Put `https://your-address` in `SERVER` in `extension/src/business.js`.

Run only one copy of the server, because the accounts are in one file. This setup hasn't been tried on Render yet, including the visitor-address header it uses (`cf-connecting-ip`). On another host, set `HOST=0.0.0.0`, point `BACKSCROLL_DATA` at a file on a disk that lasts, and set `CLIENT_IP_HEADER` to the header that host puts the visitor's address in, or everyone shares one sign-in limit.

### Emailing codes

Sign-up works without this, but nobody's email is checked, so anyone can invent addresses and collect free credits, and forgotten passwords can't be reset. Brevo's free plan sends up to 300 emails a day:

1. Make an account at brevo.com, and add the address you'll send from under Senders.
2. Create an API key.
3. Give them to the server as `BREVO_API_KEY` and `MAIL_FROM` (the sender's address). Render asks for both. Never put the key in the code.

Brevo replaces free addresses like gmail.com with one of its own, which can look odd or land in spam. An address on your own domain fixes that. This hasn't been tried with a real Brevo account yet.

### Looking after accounts

```sh
npm run account plan someone@example.com monthly     # adds 31 days and 4 checks. Or lifetime (20 checks), or free
npm run account credits someone@example.com 500
npm run account money                                # what the AI has cost you each month
npm run account refunds                              # who has asked, and why
npm run account refund someone@example.com refunded  # or declined
```

- Taking payments isn't built, so plans and credits are added by hand for now. Once you have checkout pages, put their addresses in `BUY` in `extension/app.js`.
- It uses Claude Opus 5.6, which requires 30-day data retention at Anthropic. Set `BACKSCROLL_MODEL` to use another model, or `BACKSCROLL_FREE_MODEL` for free credits.
- The extension runs on the user's computer, so someone skilled could change their copy: skip the sign-in screen or the signed-in check, or unlock UNREPOST ALL. AI checks are what the server really controls.

## Before you charge anyone

- Put your name, address and phone in `SELLER` in `extension/src/business.js`. Jamaica's Electronic Transactions Act (s.27) appears to require them once you sell, and buyers can cancel for 14 days if they're missing. It also gives buyers 7 days to cancel a service (s.28). Ask the attorney which address is enough, if you don't want to show your home.
- Fill in the marked parts of `extension/terms.html` and `extension/privacy.html`, and have a Jamaican attorney review them.
- Register with Jamaica's Office of the Information Commissioner, and appoint a data protection officer. The server handles sensitive personal data.
- Put the server behind HTTPS. The extension refuses plain HTTP except on localhost.
- The social networks' terms restrict automated browsing. A paid tool is a bigger target than a personal one.

## What's been checked against the real sites

TikTok, signed out, in an ordinary Chrome window: it finds the reposts on a profile and reads captions, hashtags, slideshow pictures and speech transcripts. It also notices that nobody is signed in, and stops before clicking. The names of the Share and Repost buttons were read off the live page, but clicking them there needs a signed-in account.

Not checked live yet: how X, Instagram, YouTube and Reddit show who's signed in. If one of them has it somewhere else, scans there stop with “Couldn’t tell which account is signed in”. Also reading words inside TikTok videos, taking a repost down (that needs a signed-in account), and everything on X, Instagram, YouTube and Reddit. The comment and message files haven't been tried with a real download either. Those are tested against stand-in sites only. Try each one on a few posts first.

## Tests

```sh
npm install
npm install --prefix server
npm test
```

They need Playwright with Chromium, and openssl. The tests run the real extension against stand-in sites (`test/sites.js`), so they can't tell you when a live site has changed.
