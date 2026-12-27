// Who runs Backscroll. Fill these in once; every page picks them up.
// While one is empty, the pages show a yellow reminder in its place.
export const BUSINESS = {
  name: '', // your name, or the company's registered name
  address: '',
  email: '',
  phone: '',
};

export const PAGES = [
  ['privacy.html', 'Privacy'],
  ['terms.html', 'Terms'],
  ['refunds.html', 'Refunds'],
  ['cookies.html', 'Cookies'],
  ['licenses.html', 'Licenses'],
];

const LABELS = { name: 'business name', address: 'address', email: 'email', phone: 'phone' };
export function detail(id) {
  if (!BUSINESS[id]) return Object.assign(document.createElement('mark'), { textContent: `[${LABELS[id]}]` });
  if (id !== 'email') return document.createTextNode(BUSINESS[id]);
  return Object.assign(document.createElement('a'), { href: `mailto:${BUSINESS.email}`, textContent: BUSINESS.email });
}

/** Puts the links and business details at the foot of a page. */
export function fillFooter(footer) {
  const nav = document.createElement('nav');
  nav.setAttribute('aria-label', 'Policies');
  nav.append(...PAGES.map(([href, textContent]) => Object.assign(document.createElement('a'), { href, textContent, ...(document.querySelector('.rail') && { target: '_blank' }) })));
  const who = document.createElement('p');
  who.append('Run by ', detail('name'), ', ', detail('address'), '. ', detail('email'), ', ', detail('phone'));
  footer.replaceChildren(nav, who);
}
