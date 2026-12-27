// Who to contact about Backscroll, and where the app finds its server.
// Fill in CONTACT and every page picks it up. While it's empty, the pages show
// a yellow reminder in its place.
export const CONTACT = '';
// Shown in the footer once filled in, like 'Run by Your Name, 1 Your Road, Kingston. Phone 876-000-0000.'
// Jamaican law appears to need a name, address and phone number once you sell. See README.md.
export const SELLER = '';
export const SERVER = 'http://localhost:8787'; // your https:// address, once it's online

export const PAGES = [
  ['privacy.html', 'Privacy'],
  ['terms.html', 'Terms'],
  ['refunds.html', 'Refunds'],
  ['cookies.html', 'Cookies'],
  ['licenses.html', 'Licenses'],
];

export function contact() {
  if (!CONTACT) return Object.assign(document.createElement('mark'), { textContent: '[contact email]' });
  return Object.assign(document.createElement('a'), { href: `mailto:${CONTACT}`, textContent: CONTACT });
}

/** Puts the links and the contact address at the foot of a page. */
export function fillFooter(footer) {
  const nav = document.createElement('nav');
  nav.setAttribute('aria-label', 'Policies');
  nav.append(...PAGES.map(([href, textContent]) => Object.assign(document.createElement('a'), { href, textContent, ...(document.querySelector('.rail') && { target: '_blank' }) })));
  const who = document.createElement('p');
  who.append(SELLER && `${SELLER} `, 'Contact: ', contact());
  footer.replaceChildren(nav, who);
}
