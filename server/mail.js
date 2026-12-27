// Emails sign-in codes through Brevo, which has a free plan (300 a day).
// Set BREVO_API_KEY and MAIL_FROM to turn it on. Without them, sign-up works
// but nobody's email address is checked.
const { BREVO_API_KEY, MAIL_FROM } = process.env;

async function send({ to, code }) {
  const res = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': BREVO_API_KEY, 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({
      sender: { name: 'Backscroll', email: MAIL_FROM },
      to: [{ email: to }],
      subject: `${code} is your Backscroll code`,
      textContent: `Your Backscroll code is ${code}. It works for 15 minutes.\n\nIf you didn’t ask for it, ignore this email. Nobody can use your account without the code.`,
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`Brevo answered ${res.status}`);
}

export const mail = BREVO_API_KEY && MAIL_FROM ? send : null;
