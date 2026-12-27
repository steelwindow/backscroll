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

You can also paste links instead of using a username.

Taking things down one at a time is free. **UNREPOST ALL** is part of Pro (US$5 a month, or US$20 once). Before clicking anything on TikTok or X, Backscroll checks that the account signed in is the one you scanned.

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

34 categories in five groups: hate and prejudice, visas and borders, crime and safety, jobs and school, and ideas and opinions. Presets pick the ones that matter for travel or for jobs. They're defined in `extension/src/rules.js`, with the instructions Claude gets in `server/schema.js`.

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
| AI checks a month | None | 4 for each app | 4 for each app |
| Credits to start with | 300, once per person | The same | The same |
| UNREPOST ALL, comments and DMs, faster reading | | Yes | Yes |

A check is one scan by the AI, up to 200 posts. It's used even if nothing is found, and given back if the AI couldn't look at anything. When the plan's checks run out, one check costs 100 credits. The depth slider sets how hard the AI thinks:

| Depth | Checks | Claude effort | Posts per request |
|---|---|---|---|
| Word match | Free | Not used | |
| Quick | 1 | Low | 10 |
| Careful | 2 | Medium | 5 |
| Deep | 3 | High | 3 |

Plans, prices in credits and the 200-post limit are at the top of `server/accounts.js`.

## Server

```sh
cd server
npm install
ant auth login   # or set ANTHROPIC_API_KEY, ant CLI: https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart
npm start        # http://localhost:8787
```

When it's online, put its https:// address in `SERVER` in `extension/src/business.js`. Behind a proxy, set `TRUST_PROXY=1` so that sign-in limits count each visitor separately.

### Emailing codes

Sign-up works without this, but nobody's email is checked, so anyone can invent addresses and collect free credits, and forgotten passwords can't be reset. Brevo's free plan sends up to 300 emails a day:

1. Make an account at brevo.com, and add the address you'll send from under Senders.
2. Create an API key.
3. Start the server with `BREVO_API_KEY` and `MAIL_FROM` (the sender's address) set. Never put the key in the code.

Brevo replaces free addresses like gmail.com with one of its own, which can look odd or land in spam. An address on your own domain fixes that. This hasn't been tried with a real Brevo account yet.

### Looking after accounts

```sh
npm run account plan someone@example.com monthly     # adds 31 days. Or lifetime, or free
npm run account credits someone@example.com 500
npm run account refunds                              # who has asked, and why
npm run account refund someone@example.com refunded  # or declined
```

- Taking payments isn't built, so plans and credits are added by hand for now. Once you have checkout pages, put their addresses in `BUY` in `extension/app.js`.
- Each AI check costs you money every month, but a lifetime plan is paid for once. Measure real costs before selling it, and set a spending limit in the Claude Console.
- It uses Claude Opus 5.6, which requires 30-day data retention at Anthropic. Set `BACKSCROLL_MODEL` to use another model.
- The extension's code is public, so someone could skip the sign-in screen for word match, or unlock UNREPOST ALL. AI checks are what the server really controls.

## Before you charge anyone

- Put your name, address and phone in `SELLER` in `extension/src/business.js`. Jamaica's Electronic Transactions Act (s.27) appears to require them once you sell, and buyers can cancel for 14 days if they're missing. It also gives buyers 7 days to cancel a service (s.28). Ask the attorney which address is enough, if you don't want to show your home.
- Fill in the marked parts of `extension/terms.html` and `extension/privacy.html`, and have a Jamaican attorney review them.
- Register with Jamaica's Office of the Information Commissioner, and appoint a data protection officer. The server handles sensitive personal data.
- Put the server behind HTTPS. The extension refuses plain HTTP except on localhost.
- The social networks' terms restrict automated browsing. A paid tool is a bigger target than a personal one.

## What's been checked against the real sites

TikTok, signed out, in an ordinary Chrome window: it finds the reposts on a profile and reads captions, hashtags, slideshow pictures and speech transcripts. It also notices that nobody is signed in, and stops before clicking. The names of the Share and Repost buttons were read off the live page, but clicking them there needs a signed-in account.

Not checked live yet: reading words inside TikTok videos, taking a repost down (that needs a signed-in account), and everything on X, Instagram, YouTube and Reddit. The comment and message files haven't been tried with a real download either. Those are tested against stand-in sites only. Try each one on a few posts first.

## Tests

```sh
npm install
npm install --prefix server
npm test
```

They need Playwright with Chromium, and openssl. The tests run the real extension against stand-in sites (`test/sites.js`), so they can't tell you when a live site has changed.
