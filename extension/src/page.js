// For the policy pages: fills in the business details and the footer.
import { detail, fillFooter } from './business.js';

for (const el of document.querySelectorAll('[data-business]')) el.replaceWith(detail(el.dataset.business));
fillFooter(document.querySelector('footer'));
