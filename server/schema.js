import { z } from 'zod';
import { PLATFORMS } from './accounts.js';

export const CATEGORIES = {
  hate: 'Racism and Nazism: praise, support or sympathetic jokes about Hitler, Nazism, white supremacy, or contempt for a race or nationality',
  terror: 'Support for terrorism: praise or sympathy for terror groups, attackers or attacks',
  religion: 'Religious hatred: contempt for people of any religion, including antisemitism and Islamophobia. Practising a religion is not a finding',
  lgbt: 'Anti-LGBT content: contempt for gay, bisexual or trans people. Being LGBT or supportive is not a finding',
  misogyny: 'Misogyny: contempt for or stereotyping of women',
  misandry: 'Misandry: contempt for or stereotyping of men',
  ableism: 'Ableism and body shaming: mocking disability, weight or looks',
  overstay: 'Overstaying: staying past a visa, or saying one lives somewhere without legal status',
  illegalwork: 'Working without a permit, such as on a visitor visa',
  visafraud: 'Visa fraud: marrying for papers, lying to immigration officers, fake documents',
  hostile: 'Hostility to a country, its people or government, such as "death to America". Ordinary policy criticism belongs under politics',
  runaway: 'Running away: planning or romanticising secretly leaving home or fleeing to another country',
  drugs: 'Drugs: using, selling or praising illegal drugs, or cannabis even where it is legal, since border officers may still count it',
  theft: 'Theft and scams: shoplifting, card fraud, lottery scamming, selling stolen goods',
  weapons: 'Guns and weapons: showing off, selling or glorifying weapons',
  gangs: 'Gangs: representing, praising or signalling membership of a gang',
  threats: 'Threats and violence: threatening, encouraging or celebrating harm to people',
  hacking: 'Hacking and piracy: breaking into accounts, cracked software, pirated media',
  driving: 'Dangerous driving: drunk driving, street racing, fleeing police',
  underage: 'Underage drinking: minors drinking, buying alcohol or using fake IDs',
  animals: 'Animal cruelty',
  employer: 'Trashing a job: insulting an employer, coworkers or customers',
  skiving: 'Dodging work: faking sickness, deliberately doing nothing at work, skipping school',
  leaks: 'Leaking private information: work secrets or other people’s personal details',
  dishonest: 'Lying and cheating: false CVs, fake qualifications, cheating in exams',
  bullying: 'Bullying: humiliating or harassing someone',
  sexual: 'Sexual content: explicit jokes, nudity, promoting or selling sexual content',
  drinking: 'Heavy drinking by adults: blackouts, regular drunkenness, being drunk at work. A casual drink is not a finding',
  gambling: 'Gambling: betting or casino promotion',
  language: 'Strong swearing, in English or Jamaican Patois',
  looksmax: 'Looksmaxxing and blackpill: PSL ratings, incel ideology, bonesmashing, worth tied to facial features',
  toxic: 'Toxic ideas: glorifying self-harm, eating disorders, abuse, manipulation or revenge',
  politics: 'Political content of any side: parties, politicians, elections, protests, contested policy',
  conspiracy: 'Conspiracy theories',
  other: 'Other content likely to cause trouble with visas, employers or schools if tied to someone’s name, not covered above',
};

const Category = z.enum(Object.keys(CATEGORIES));

// Throwaway inboxes, which people use to collect free credits again and again.
const THROWAWAY = /@(.+\.)?(mailinator|guerrillamail|sharklasers|10minutemail|temp-mail|tempmail|yopmail|trashmail|getnada|maildrop|dispostable|throwawaymail|mailnesia|moakt|emailondeck|fakeinbox|mohmal|tempmailo|minuteinbox)\.[a-z.]+$/i;
const Email = z.string().trim().max(254).pipe(z.email('That doesn’t look like an email address.'));
const Password = z.string().min(8, 'Use a password of at least 8 characters.').max(200);

export const SignInRequest = z.object({ email: Email, password: z.string().max(200) });
export const ResetRequest = z.object({ email: Email, password: Password });
export const SignUpRequest = z.object({
  email: Email.refine((e) => !THROWAWAY.test(e), 'Use your own email address, not a temporary one.'),
  password: Password,
});
export const CodeRequest = z.object({ email: Email, code: z.string().trim().regex(/^\d{6}$/, 'The code is 6 digits.') });
export const ScanRequest = z.object({ platform: z.enum(PLATFORMS), depth: z.number().int().min(1).max(3) });
export const CancelRequest = z.object({ scan: z.string().max(64) });
export const RefundRequest = z.object({ reason: z.enum(['broken', 'missing', 'twice', 'mind', 'law']) });

export const CheckRequest = z.object({
  scan: z.string().max(64),
  categories: z.array(Category).min(1),
  items: z
    .array(
      z.object({
        segments: z.array(z.object({ where: z.string().max(40), text: z.string().max(20_000) })).max(120),
      }),
    )
    .min(1)
    .max(10),
});

export const Verdicts = z.object({
  reposts: z.array(
    z.object({
      number: z.number().int(),
      findings: z.array(
        z.object({
          category: Category,
          segment: z.number().int().describe('Index of the segment the evidence is in'),
          quote: z.string().describe('Shortest exact quote from that segment that shows the problem'),
          critical: z.boolean().describe('True if the post criticises, reports on or warns about this'),
        }),
      ),
    }),
  ),
});
