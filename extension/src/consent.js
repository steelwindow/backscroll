// What the user agreed to, when, and the exact words they saw.
// Raise VERSION whenever the wording, terms or privacy notice changes: everyone
// is then asked again.
export const VERSION = '2026-12-27';

export const REQUIRED = {
  age: 'I’m 18 or older, or my parent or guardian has read this and agrees.',
  terms: 'I agree to the terms of use, and I’ll only check accounts that are mine.',
  sensitive: 'I agree to Backscroll checking my public posts for sensitive things, including political, religious and similar beliefs, sexual content, immigration matters and signs of illegal activity.',
};
export const CLAUDE = 'I agree to the words found in my posts, which may show sensitive things such as my political or religious beliefs, being sent to the Backscroll server and to Anthropic to be checked.';

export const record = (text) => ({ text, version: VERSION, at: new Date().toISOString() });
export const isCurrent = (r) => r?.version === VERSION;
export const hasRequired = (consent) => Object.keys(REQUIRED).every((k) => isCurrent(consent[k]));
