// For the policy pages: fills in the contact address and the footer.
import { contact, fillFooter } from './business.js';

for (const el of document.querySelectorAll('[data-contact]')) el.replaceWith(contact());
fillFooter(document.querySelector('footer'));
