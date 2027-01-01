# Backscroll

Scans your reposts for harmful, illegal or embarrassing content that could cost you a job, a visa or a trip through customs, so you can take it down.

Checks your own reposts and posts for things you wouldn't want tied to your name, and helps you take them down. It's a free Chrome extension with a full-page app. Everything runs on your own computer: there's no server, no account and nothing to pay.

## Install

1. Download this repository and unzip it.
2. In Chrome on a computer, open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and choose the `extension` folder inside it.
4. Sign in to the social networks as you normally would, then click the Backscroll icon.

## What each platform does

| | Finds | Reads | Takes down |
|---|---|---|---|
| TikTok | Your public Reposts tab | Caption, hashtags, transcript, words in videos and slides, and what's around the post (see “Clues”) | Yes |
| X | Reposts on your profile | Post, quoted post, words in pictures and videos | Yes |
| Instagram | Your Reposts tab | Caption, words in slides and reels (no speech) | You do it |
| YouTube | Your videos, Shorts, public playlists | Title, description, tags, transcript, words on screen | You do it |
| Reddit | Your posts and comments | Text, crossposts, words in pictures (not video) | Yes, by deleting |

It only scans the account that's signed in on that site in the same browser. Before reading anything, it looks at who's signed in and stops if it's nobody, someone else, or it can't tell. The site itself holds the login; Backscroll never sees a password.

## Comments and DMs

These come from the copy of your data each site lets you download, so nothing is automated inside your inbox. It asks for its own consent, keeps only what you wrote, and checks it on your computer with the word lists, not the AI.

| | Comments | Messages | Deleting a message for everyone |
|---|---|---|---|
| TikTok | Yes | Yes | “Delete for everyone”, reportedly only for a few minutes |
| Instagram | Yes | Yes | “Unsend” |
| X | Replies and posts | Yes | X says it only removes your own copy |
| YouTube | Yes | None on the site | |
| Reddit | In the normal scan | Not yet | |

Backscroll can't delete these for you. It shows where each one is and how to remove it for everyone, and marks a message “Others can still see it” if you could only delete your own copy. Deleted doesn't mean erased: people may have screenshots.

## What it looks for

35 categories in five groups: hate and prejudice, visas and borders, crime and safety, jobs and school, and ideas and opinions. Presets pick the ones that matter for travel or for jobs. They're defined in `extension/src/rules.js`, with the instructions the AI gets in `extension/src/ai.js`.

These are things visa officers and employers may look at, not a list of what's illegal. Taking a post down doesn't remove the duty to list your accounts truthfully on a visa form.

## How the checking works

It borrows the layered approach of large-scale content scanning, but only on your own public posts and only with your consent:

1. **Collect** the words from every part of a post, on your computer.
2. **Match** them against word lists and your own watch words.
3. **Judge** the meaning with a small AI that comes with the extension, and with the bigger one built into Chrome if you moved the depth slider past “Built in”.
4. **You decide.** Nothing comes down unless you click, or ticked “Unrepost everything flagged as soon as the scan ends” before a scan on TikTok or X. That option leaves posts that seem to criticise something, or that Backscroll isn't sure about.

It never opens your inbox or email, and skips what other people sent you. Intercepting other people's private communications is an offence under Jamaica's Interception of Communications Act.

## Policies and good practice

`CHECKLIST.md` lists each one and where it's handled. Questions go to this repository's Issues page, set in `extension/src/business.js`.

## When a site changes

Each site has one file in `extension/src/platforms`. If a scan suddenly finds nothing, the site has probably renamed something that file looks for.

## The AI, on your own computer

The depth slider picks how hard Backscroll looks:

| Depth | What happens |
|---|---|
| Built in | Word lists and Backscroll's own small AI. Works on any computer |
| Quick | Chrome's AI reads each post once as well |
| Careful | It reads each post up to five times, once for each group of categories |
| Deep | The same, then it's asked again about each thing it found |

Backscroll's own AI is a 22 MB language model taught with about 1.4 million examples, some 30,000 for each category. Most are variations: about 19,000 different lines were written for it, with typos, disguised spellings and codewords mixed in. On 795 made-up posts kept out of its training, the built-in check flagged 88% of the bad ones for the right reason, and 14% of the harmless ones by mistake. It selected 6% of the harmless ones for removal, so look through the list before you unrepost. On 132 harder posts that mostly only hint at what they're about, it got 56 of 64 bad ones right, but also flagged 27 of 68 harmless ones. Those posts were written for the test by a language model, and so were many of the training examples, so real posts may go worse. `training/README.md` has the details.

The word lists also see through disguised spellings such as `l00ksmaxx` or `r*pe`. Words that are often innocent, such as “send” or “ER”, are only looked for in your own comments and messages, and are listed without being selected.

The other depths use [Chrome's built-in AI](https://github.com/webmachinelearning/prompt-api), which also runs on your processor and memory. [Google's requirements](https://developer.chrome.com/docs/ai/prompt-api) are an up-to-date Chrome on Windows 10 or 11, macOS 13 or later, Linux or a Chromebook Plus, 22 GB of free space, and either 16 GB of memory with 4 processor cores or a graphics card with more than 4 GB. Chrome downloads the model once, when you press “Download Chrome’s AI”, over a connection without a data limit. Google says no data is sent when the model is used.

It's a small model, so expect it to miss more than a big one would. Chrome lists English, Spanish, Japanese, German and French as supported, so Patois is a gamble. If the built-in check notices something Chrome's AI didn't, the post is still listed, but not selected.

## Clues

Some posts only give themselves away through hints, so after the word lists and the AI, `extension/src/clues.js` looks for:

- **Codewords.** `extension/src/codes.js` holds about 3,000 codewords, hashtags, emoji codes and nicknames, with what each one means. Most are ordinary words too, so those count as half a clue. A language model wrote the list from memory, so expect a few wrong or missing ones.
- **Odd capitals**, such as “jokER” for Elliot Rodger.
- **On TikTok, what's around the post:** the sound, the account's name, the searches TikTok suggests next, and what up to 40 public comments point to.

- **What's in the picture.** `extension/src/look.js` checks covers, slides and up to 10 frames of each video for nine subjects: high places, guns, alcohol, drugs or tobacco, gambling, underwear or swimwear, bodybuilders, cash and protests. It uses a 43 MB open model, TinyCLIP. A gun or drugs are enough to list a post. The rest only count along with other hints, such as “just do it” over a view from a bridge.

It can't follow what happens in a video or get a joke, and it doesn't look for blood or self-harm.

One weak hint does nothing. Enough of them together list the post, with the reasons, but never select it. Rude, flirty or political comments turn up under anything, so for those subjects there has to be a hint in the post too. Suicide and self-harm are the exception: three or more comments about it, and at least 15% of those read, are enough to list the post. Suggested searches and comments are only there once a video is opened, so they belong to the second pass. Comments are thrown away once they've been counted.

Reading comments has only been tested on the stand-in site: the live comment panel didn't load in the signed-out test browser. Codes used to sexualise children aren't on the list.

## Two passes

On TikTok with depth set to “Built in”, a scan has two passes:

1. **Checking.** The repost list already carries each post's caption, hashtags, transcript address, cover and slides, about 30 posts at a time. Backscroll reads those as the page loads them, so nothing has to be opened. A list of 400 went at about 23,000 an hour on a computer with 4 processor cores. That was on the stand-in site, so the real one may load its list more slowly.
2. **Watching.** Videos that came up clean are then opened one by one, and Backscroll reads the words on screen once a second. That takes several seconds or more for each. You can stop at any point, keep the results and carry on later.

The other sites, and the depths that use Chrome's AI, open every post. Backscroll opens one to three tabs at once for that, depending on the computer. `node test/speed.js 1000 cover.jpg` measures the first pass.

## What's been checked against the real sites

TikTok, signed out, in an ordinary Chrome window: it finds the reposts on a profile and reads captions, hashtags, slideshow pictures, speech transcripts and the words on screen in one video. It also notices that nobody is signed in, and stops before clicking. The names of the Share and Repost buttons were read off the live page, but clicking them there needs a signed-in account.

The Chrome AI check hasn't been tried with Chrome's real model yet, only with a stand-in, so its speed and how good its answers are aren't known.

Not checked live yet: how X, Instagram, YouTube and Reddit show who's signed in. If one of them has it somewhere else, scans there stop with “Couldn’t tell which account is signed in”. Also taking a repost down (that needs a signed-in account), and everything on X, Instagram, YouTube and Reddit. The comment and message files haven't been tried with a real download either. Those are tested against stand-in sites only. Try each one on a few posts first.

## Tests

```sh
npm install
npm test
```

They need Playwright with Chromium, and openssl. The tests run the real extension against stand-in sites (`test/sites.js`), so they can't tell you when a live site has changed.
