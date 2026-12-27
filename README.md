# Backscroll

Scans your reposts for harmful, illegal or embarrassing content that could cost you a job, a visa or a trip through customs, so you can take it down.

Checks your own reposts and posts for things you wouldn't want tied to your name, and helps you take them down. It's a Chrome extension with a full-page app, plus an optional server for the paid Claude check.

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

## What it looks for

34 categories in five groups: hate and prejudice, visas and borders, crime and safety, jobs and school, and ideas and opinions. Presets pick the ones that matter for travel or for jobs. They're defined in `extension/src/rules.js`, with the instructions Claude gets in `server/schema.js`.

These are things visa officers and employers are known to look at, not a list of what's illegal. Taking a post down doesn't remove the duty to list your accounts truthfully on a visa form.

## How the checking works

It borrows the layered approach of large-scale content scanning, but only on your own public posts and only with your consent:

1. **Collect** the words from every part of a post, on your computer.
2. **Match** them against word lists and your own watch words.
3. **Judge** context with Claude, if you have a key and agreed to it.
4. **You decide.** Nothing comes down without your click.

It never reads messages or email. Intercepting other people's private communications is an offence under Jamaica's Interception of Communications Act.

## When a site changes

Each site has one file in `extension/src/platforms`. If a scan suddenly finds nothing, the site has probably renamed something that file looks for.

## Server

```sh
cd server
npm install
ant auth login   # or set ANTHROPIC_API_KEY, ant CLI: https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart
npm run key plus # prints a license key; plans are "plus" and "pro"
npm start        # http://localhost:8787
```

- Every plan reads each post equally thoroughly. Bigger plans read more at once. Plans are in `server/keys.js`.
- It uses Claude Opus 5.6, which requires 30-day data retention at Anthropic. Set `BACKSCROLL_MODEL` to use another model.
- The extension's code is public, so someone could change how many posts it reads at once. The Claude check is what the server really controls.
- Taking payments isn't built. Keys are made by hand for now.

## Before you charge anyone

- Fill in the marked parts of `extension/terms.html` and `extension/privacy.html`, and have a Jamaican attorney review them.
- Register with Jamaica's Office of the Information Commissioner, and appoint a data protection officer. The server handles sensitive personal data.
- Put the server behind HTTPS. The extension refuses plain HTTP except on localhost.
- The social networks' terms restrict automated browsing. A paid tool is a bigger target than a personal one.

## What's been checked against the real sites

TikTok, signed out, in an ordinary Chrome window: it finds the reposts on a profile and reads captions, hashtags, slideshow pictures and speech transcripts.

Not checked live yet: reading words inside TikTok videos, taking a repost down (that needs a signed-in account), and everything on X, Instagram, YouTube and Reddit. Those are tested against stand-in sites only. Try each one on a few posts first.

## Tests

```sh
npm install --prefix server
npm test
```

They need Playwright with Chromium, and openssl. The tests run the real extension against stand-in sites (`test/sites.js`), so they can't tell you when a live site has changed.
