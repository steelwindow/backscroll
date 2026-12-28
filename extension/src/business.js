// Where to ask about Backscroll, shown at the foot of every page.
export const CONTACT = 'https://github.com/steelwindow/backscroll/issues';

export const PAGES = [
  ['privacy.html', 'Privacy'],
  ['terms.html', 'Terms'],
  ['cookies.html', 'Cookies'],
  ['licenses.html', 'Licenses'],
];

export const contact = () => Object.assign(document.createElement('a'), { href: CONTACT, target: '_blank', textContent: 'Backscroll’s GitHub page' });

/** Puts the links and the contact address at the foot of a page. */
export function fillFooter(footer) {
  const nav = document.createElement('nav');
  nav.setAttribute('aria-label', 'Policies');
  nav.append(...PAGES.map(([href, textContent]) => Object.assign(document.createElement('a'), { href, textContent, ...(document.querySelector('.rail') && { target: '_blank' }) })));
  const who = document.createElement('p');
  who.append('Free to use. Questions: ', contact());
  footer.replaceChildren(nav, who);
}
