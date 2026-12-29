// The help assistant. Every question and answer is written here; nobody can type
// to it, and nothing is made up. ask: the topics offered next.
import { ERASED } from './wording.js';

export const START = ['works', 'ai', 'unrepost', 'missing', 'privacy', 'cost'];

export const TOPICS = {
  works: { ask: 'How does it work?', say: ['Sign in to the social network in this browser, type your account name here, and press Scan. Backscroll opens a second tab, reads your public posts there, and lists the ones you may not want tied to your name. You choose what comes down.'], next: ['depth', 'risk', 'wrong'] },
  depth: { ask: 'What does the depth slider do?', say: ['“Built in” uses word lists and a small AI that comes with Backscroll. Past that, the bigger AI in Chrome looks as well, also on your computer. Quick reads each post once. Careful reads it five times, looking for a few things each time. Deep also double-checks what it found.', 'Deeper takes longer and works your computer harder.'], next: ['ai', 'wrong'] },
  ai: { ask: 'Help with the AI', say: ['There are two, and both run on your own computer. The small one comes with Backscroll and needs nothing. The bigger one is built into Chrome. Chrome downloads it once, which can take several gigabytes. To see its size, open chrome://on-device-internals.', 'If the app says your browser can’t run Chrome’s AI, update Chrome and check that you have 22 GB free. It also needs 16 GB of memory and 4 processor cores, or a graphics card with more than 4 GB. If free space later drops below 10 GB, Chrome removes the AI. “Built in” works on any computer.'], next: ['slow', 'wrong', 'privacy'] },
  slow: { ask: 'It’s slow, or my computer gets hot', say: ['On TikTok, the first pass checks captions, transcripts and covers, thousands of posts an hour. Then Backscroll watches the videos that came up clean, second by second, which is slow. You can stop at any time and keep what it found, then carry on later.', 'It all happens on your computer. To make it lighter, move the depth slider towards “Built in”, close other programs, and keep a laptop plugged in. You can press Stop and continue later.'], next: ['depth'] },
  risk: { ask: 'Could my account get banned?', say: ['It’s possible. The social networks’ terms don’t allow automated browsing, even on your own account, so they could limit or suspend it. To avoid that when taking posts down, open each one from the list and remove it yourself.'], next: ['unrepost'] },
  wrong: { ask: 'It flagged something harmless, or missed something', say: ['That happens. Slang, jokes and hints are hard to judge, and the AIs are small enough to run on your computer, so they make mistakes. Press Keep on anything that’s fine.', 'You can add your own watch words under “Look for”.'], next: ['depth'] },

  unrepost: { ask: 'Something won’t come down', say: ['Make sure you’re signed in to that site in this browser, on the same account you scanned. Then press the button on that post again.', 'If it still won’t go, press “Open on” and remove it by hand. The site may have changed its buttons.', 'Instagram and YouTube posts always have to be removed by hand.'], next: ['erased', 'missing'] },
  erased: { ask: 'Is it gone for good?', say: [`${ERASED} Search engines can also show old copies for a while.`], next: ['unrepost'] },
  missing: { ask: 'The scan found nothing, or stopped', say: ['Backscroll only scans the account you’re signed in to, so check that you’re on the right one in this browser. On TikTok, your Reposts tab has to be visible.', 'Keep both tabs open while it works. If it stopped, press Continue and it picks up where it left off.'], next: ['works'] },

  privacy: { ask: 'Who can see my posts?', say: ['Nobody at Backscroll. There’s no server and no account. Your posts are read and checked on your computer, and the results stay in this browser until you delete them under “Your data”.'], next: ['ai'] },
  cost: { ask: 'What does it cost?', say: ['Nothing. Every part of Backscroll is free, because your own computer does the work.'], next: ['works'] },
};
