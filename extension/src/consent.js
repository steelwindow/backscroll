// What the user agreed to, when, and the exact words they saw.
// Raise VERSION whenever the wording, terms or privacy notice changes: everyone
// is then asked again.
export const VERSION = '2026-12-27.5';

export const AGES = { adult: 'I’m 18 or older.', teen: 'I’m 13 to 17.', child: 'I’m under 13.' };
export const PARENT = 'I’m their parent or guardian. I’ve read the terms and the privacy notice, and I agree to them using Backscroll.';
export const REQUIRED = {
  terms: 'I agree to the terms of use, and I’ll only check accounts that are mine.',
  sensitive: 'I agree to Backscroll checking my public posts for sensitive things, including political, religious and similar beliefs, sexual content, immigration matters and signs of illegal activity.',
};
export const CLAUDE = 'I agree to the words found in my posts, which may show sensitive things such as my political or religious beliefs, being sent to the Backscroll server and to Anthropic in the United States to be checked.';
export const SENT = 'I agree to Backscroll checking the comments and private messages I wrote, from a copy of my own data that I choose. Only my side of a chat is checked, on this computer, and none of it is sent anywhere.';

export const record = (text) => ({ text, version: VERSION, at: new Date().toISOString() });
export const isCurrent = (r) => r?.version === VERSION;
export const isAdult = (consent) => isCurrent(consent.age) && consent.age.text === AGES.adult;
export const hasRequired = (consent) =>
  Object.keys(REQUIRED).every((k) => isCurrent(consent[k])) &&
  (isAdult(consent) || (isCurrent(consent.age) && consent.age.text === AGES.teen && isCurrent(consent.parent)));
