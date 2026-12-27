// For you, on the server:
//   npm run account plan someone@example.com monthly    (or lifetime, or free)
//   npm run account credits someone@example.com 500     (a minus number takes them away)
//   npm run account money                               what the AI has cost you
//   npm run account refunds                             lists who has asked
//   npm run account refund someone@example.com refunded (or declined)
import { addCredits, closeRefund, openRefunds, setPlan, spending } from './accounts.js';

const [what, email = '', value] = process.argv.slice(2);
try {
  if (what === 'plan') {
    const until = setPlan(email, value);
    console.log(`${email} is on ${value}${until ? ` until ${until.slice(0, 10)}` : ''}`);
  } else if (what === 'credits') console.log(`${email} has ${addCredits(email, Number(value))} credits`);
  else if (what === 'money') console.table(spending());
  else if (what === 'refunds') console.table(openRefunds());
  else if (what === 'refund') {
    closeRefund(email, value);
    console.log('Noted. Pay it back in your payment company’s dashboard, then use “plan” or “credits” to take back what was refunded, and email them.');
  } else throw new Error('Use: plan, credits, money, refunds or refund. See the top of admin.js.');
} catch (err) {
  console.error(err.message);
  process.exit(1);
}
