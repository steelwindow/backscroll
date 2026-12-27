// The help assistant. Every question and answer is written here; nobody can type
// to it, and nothing is made up. ask: the topics offered next.
import { ERASED } from './wording.js';

export const START = ['works', 'cost', 'unrepost', 'missing', 'account', 'privacy', 'refund'];

export const TOPICS = {
  works: { ask: 'How does it work?', say: ['Sign in to the social network in this browser, type your account name here, and press Scan. Backscroll opens a second tab, reads your public posts there, and lists the ones you may not want tied to your name. You choose what comes down.'], next: ['depth', 'risk', 'wrong'] },
  depth: { ask: 'What does the depth slider do?', say: ['At “Word match”, posts are compared with word lists on your computer, for free. Past that, an AI reads each post for meaning, and the deeper you go, the longer it thinks about each one.', 'Quick uses 1 check, Careful uses 2 and Deep uses 3.'], next: ['cost', 'wrong'] },
  risk: { ask: 'Could my account get banned?', say: ['It’s possible. The social networks’ terms don’t allow automated browsing, even on your own account, so they could limit or suspend it. To avoid that when taking posts down, open each one from the list and remove it yourself.'], next: ['unrepost'] },
  wrong: { ask: 'It flagged something harmless, or missed something', say: ['That happens. Word match only sees words, so “that exam killed me” can look like violence. The AI check is better at meaning, but it makes mistakes too. Press Keep on anything that’s fine.', 'You can add your own watch words under “Look for”.'], next: ['depth'] },

  cost: { ask: 'What do checks and credits cost?', say: ['One check covers one scan with the AI, up to 100 posts. It’s used even if nothing is found.', 'Pro includes 4 checks a month, or 20 in all with lifetime. After that a check costs 100 credits, and 500 credits are US$5.', 'Free accounts start with 300 free credits. They use a smaller AI than paid checks, so expect a few more mistakes.', 'Scanning with word match is always free.'], next: ['pro', 'depth', 'credits'] },
  pro: { ask: 'What’s in Pro?', say: ['AI checks, taking everything down in one go, checking your comments and DMs, and faster reading. It’s US$5 for 31 days with 4 checks, which doesn’t renew by itself, or US$20 once with 20 checks to use whenever you like.'], next: ['credits', 'refund'] },
  credits: { ask: 'My credits went down and nothing was found', say: ['A check pays for the reading, so it’s used whatever the result. If the AI couldn’t look at any of your posts, the check is given back by itself.'], next: ['broken', 'cost'] },

  unrepost: { ask: 'Something won’t come down', say: ['Make sure you’re signed in to that site in this browser, on the same account you scanned. Then press the button on that post again.', 'If it still won’t go, press “Open on” and remove it by hand. The site may have changed its buttons.', 'Instagram and YouTube posts always have to be removed by hand.'], next: ['erased', 'broken'] },
  erased: { ask: 'Is it gone for good?', say: [`${ERASED} Search engines can also show old copies for a while.`], next: ['unrepost'] },
  missing: { ask: 'The scan found nothing, or stopped', say: ['Backscroll only scans the account you’re signed in to, so check that you’re on the right one in this browser. On TikTok, your Reposts tab has to be visible.', 'Keep both tabs open while it works. If it stopped, press Continue and it picks up where it left off.'], next: ['broken'] },

  account: { ask: 'Help with my account', say: ['What do you need?'], next: ['code', 'password', 'leave'] },
  code: { ask: 'I didn’t get my code', say: ['Look in your spam folder, and check that you typed your email correctly. Codes last 15 minutes. To get a new one, go back and sign in again.'], next: ['password'] },
  password: { ask: 'I want to change my password', say: ['Sign out, press “Forgot your password?”, and choose a new one. We’ll email you a code to confirm it.'], next: ['leave'] },
  leave: { ask: 'I want to delete my account', say: ['Open Account and press “Delete my account”. It’s removed from our server straight away, along with any credits left. If you want a refund, ask for it first.'], next: ['refund', 'privacy'] },

  privacy: { ask: 'Who can see my posts?', say: ['Word match happens on your computer, and we never see any of it. If you use the AI check, the words in your posts go through our server to Anthropic to be read. We don’t store them.', 'Comments and DMs are never sent anywhere.'], next: ['leave'] },

  refund: { ask: 'I want a refund', say: ['You can cancel within 7 days of paying. After that, we refund a payment when something went wrong. Which of these fits?'], next: ['broken', 'lost', 'twice', 'mind', 'law'] },
  broken: { ask: 'It didn’t work the way you said it would', say: ['Sorry about that. If a paid feature didn’t do what we said, you can ask for your money back.'], refund: 'broken', next: ['unrepost', 'missing'] },
  lost: { ask: 'I paid but didn’t get Pro or my credits', say: ['Open Account first, since it can take a few minutes to show. If it’s still not there, ask below and we’ll add it or pay you back.'], refund: 'missing', next: [] },
  twice: { ask: 'I was charged twice, or the wrong amount', say: ['We’ll check it against the payment and return what you shouldn’t have paid.'], refund: 'twice', next: [] },
  mind: { ask: 'I changed my mind', say: ['If you paid in the last 7 days, ask below and we’ll pay you back. After that, we don’t refund a change of mind.'], refund: 'mind', next: [] },
  law: { ask: 'The law where I live gives me longer to cancel', say: ['Then you keep that right. Ask below and we’ll reply by email.'], refund: 'law', next: [] },
};
