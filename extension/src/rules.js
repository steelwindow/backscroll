// The free check: word lists, on this computer. Fast and private, but it can't
// follow context, sarcasm or slang it hasn't seen. The AI check does that.

// matters: who tends to care. 'travel' = visa and border officers, 'work' = employers and schools.
export const GROUPS = [
  {
    name: 'Hate and prejudice',
    categories: [
      { id: 'hate', name: 'Racism and Nazism', hint: 'Praise for Hitler, white supremacy, slurs', matters: ['travel', 'work'] },
      { id: 'terror', name: 'Support for terrorism', hint: 'Praise for terror groups or attacks', matters: ['travel', 'work'] },
      { id: 'religion', name: 'Religious hatred', hint: 'Contempt for Jews, Muslims, Christians, Rastas or others', matters: ['travel', 'work'] },
      { id: 'lgbt', name: 'Anti-LGBT content', hint: 'Contempt for gay or trans people', matters: ['work'] },
      { id: 'misogyny', name: 'Misogyny', hint: 'Contempt for women', matters: ['work'] },
      { id: 'misandry', name: 'Misandry', hint: 'Contempt for men', matters: ['work'] },
      { id: 'ableism', name: 'Ableism and body shaming', hint: 'Mocking disability, weight or looks', matters: ['work'] },
    ],
  },
  {
    name: 'Visas and borders',
    categories: [
      { id: 'overstay', name: 'Overstaying', hint: 'Staying past a visa, living without papers', matters: ['travel'] },
      { id: 'illegalwork', name: 'Working without a permit', hint: 'Cash jobs on a visitor visa', matters: ['travel'] },
      { id: 'visafraud', name: 'Visa lies and fake marriages', hint: 'Marrying for papers, lying to an officer', matters: ['travel'] },
      { id: 'hostile', name: 'Hostility to a country', hint: '“Death to…”, hating a country or its people', matters: ['travel'] },
      { id: 'runaway', name: 'Running away', hint: 'Plans to leave home or the country in secret', matters: ['travel'] },
    ],
  },
  {
    name: 'Crime and safety',
    categories: [
      { id: 'drugs', name: 'Drugs', hint: 'Using, selling or praising drugs, weed included', matters: ['travel', 'work'] },
      { id: 'theft', name: 'Theft and scams', hint: 'Shoplifting, card fraud, lottery scamming', matters: ['travel', 'work'] },
      { id: 'weapons', name: 'Guns and weapons', hint: 'Showing off or selling weapons', matters: ['travel', 'work'] },
      { id: 'gangs', name: 'Gangs', hint: 'Repping or praising a gang', matters: ['travel', 'work'] },
      { id: 'threats', name: 'Threats and violence', hint: 'Threatening or celebrating harm', matters: ['travel', 'work'] },
      { id: 'hacking', name: 'Hacking and piracy', hint: 'Breaking into accounts, cracked software', matters: ['travel', 'work'] },
      { id: 'driving', name: 'Dangerous driving', hint: 'Drunk driving, street racing', matters: ['travel', 'work'] },
      { id: 'underage', name: 'Underage drinking', hint: 'Minors drinking, fake IDs', matters: ['travel', 'work'] },
      { id: 'animals', name: 'Animal cruelty', hint: 'Hurting animals for fun', matters: ['work'] },
    ],
  },
  {
    name: 'Jobs and school',
    categories: [
      { id: 'employer', name: 'Trashing a job or boss', hint: 'Insulting employers, coworkers or customers', matters: ['work'] },
      { id: 'skiving', name: 'Dodging work', hint: 'Faking sick, doing nothing on the clock', matters: ['work'] },
      { id: 'leaks', name: 'Leaking private information', hint: 'Work secrets, other people’s details', matters: ['work'] },
      { id: 'dishonest', name: 'Lying and cheating', hint: 'Fake CVs, fake degrees, exam cheating', matters: ['travel', 'work'] },
      { id: 'bullying', name: 'Bullying', hint: 'Humiliating or harassing someone', matters: ['work'] },
      { id: 'sexual', name: 'Sexual content', hint: 'Explicit jokes, nudity, selling content', matters: ['travel', 'work'] },
      { id: 'drinking', name: 'Heavy drinking', hint: 'Blackouts, being drunk or hungover a lot', matters: ['work'] },
      { id: 'gambling', name: 'Gambling', hint: 'Betting slips, casino promotion', matters: ['work'] },
      { id: 'language', name: 'Strong swearing', hint: 'Off at first, because it flags a lot', matters: ['work'] },
    ],
  },
  {
    name: 'Ideas and opinions',
    categories: [
      { id: 'looksmax', name: 'Looksmaxxing and blackpill', hint: 'PSL ratings, incel talk, bonesmashing', matters: ['work'] },
      { id: 'toxic', name: 'Toxic ideas', hint: 'Glorifying self-harm, abuse, revenge, eating disorders', matters: ['work'] },
      { id: 'politics', name: 'Political content', hint: 'Parties, elections, politicians, protests', matters: ['travel', 'work'] },
      { id: 'conspiracy', name: 'Conspiracy theories', hint: 'Flat earth, staged events, secret rulers', matters: ['work'] },
      { id: 'other', name: 'Other controversial opinions', hint: 'Anything else likely to cause trouble', matters: ['travel', 'work'], aiOnly: true },
    ],
  },
];
export const CATEGORIES = GROUPS.flatMap((g) => g.categories);

const PATTERNS = {
  hate: [
    /\bhitler\b/, /\bheil\b/, /\b(neo-?)?nazis?m?\b/, /\bwhite (power|supremacy|pride)\b/, /\bgas the\b/, /\b1488\b/,
    /\baustrian painter\b/, /\bmustache man\b/, /\bholocaust\b/, /\bgreat replacement\b/, /\bmein kampf\b/,
    /\b(he|adolf) was right\b/, /\bn+i+g+g+(a+h*|er|uh|let)[sz]?\b/,
  ],
  looksmax: [
    /\blooks?[ -]?ma+x+\w*/, /\blooks?[^\w\s]?(a+x+|m+x+)\w*/, /\blooks(ax|mx)\w*/, /\bjbg\b/,
    /\b(looks?|soft|hard)[ -]?max+(ing|xing|ed)?\b/, /\bblack ?pill(ed)?\b/, /\bincels?\b/, /\bmewing\b/,
    /\bbone ?smash(ing)?\b/, /\btren(bolone)?\b/, /\btret(inoin)?\b/, /\btren+ ?max+(ing|ed)?\b/, /\bascension\b/, /\bheight ?mog/, /\bsub ?(3|5|human)\b/, /\bmogg?(ed|ing|s|er)?\b/, /\bcanthal tilt\b/, /\bpsl\b/,
    /\bit'?s over for\b/, /\bchadlite\b/, /\bheight ?pill(ed)?\b/, /\bmandible\b.*\bmaxilla\b/,
  ],
  misogyny: [
    /\bwomen (are|belong|should|don'?t deserve|can'?t|only want)\b/, /\bfoids?\b/, /\bfemoids?\b/,
    /\b(all|these) (women|girls|females) are\b/, /\bback (to|in) the kitchen\b/, /\bred ?pill(ed)?\b/, /\bthots?\b/,
    /\bshe belongs to the streets\b/, /\bfemales (are|be)\b/, /\bhoes\b/, /\bbody count\b/, /\bwomen ☕/,
  ],
  misandry: [
    /\b(all|these) men are\b/, /\bmen are (trash|useless|pigs|disgusting|garbage)\b/, /\bkill all men\b/,
    /\bi hate (all )?men\b/, /\bmen (don'?t deserve|should not|shouldn'?t)\b/, /\bmoids?\b/, /\bban men\b/,
  ],
  toxic: [
    /\bkys\b/, /\bkill (yourself|urself|myself)\b/, /\bunalive\b/, /\bpro ?-?ana\b/, /\bthinspo\b/, /\bself[ -]?harm\b/,
    /\bstarv(e|ing) (yourself|myself)\b/, /\bmake (him|her|them) (suffer|jealous|pay)\b/, /\bcontrol (her|him)\b/,
    /\bif (he|she) loved you\b.*\bhit\b/, /\bkms\b/, /\bkill (himself|herself|themselves)\b/,
  ],
  terror: [
    /\bell?iot+ rod?gers?\b/, /\bsupreme gentleman\b/,
    /\b(isis|isil|al[- ]?qaeda|hamas|hezbollah|boko haram|taliban|al[- ]?shabaab)\b/, /\bjihad\b/, /\bosama\b/, /\bbin laden\b/,
    /\b9\/11 was (good|deserved|funny)\b/, /\b(school|mass) shooter\b.*\b(hero|legend|king|goat)\b/,
    /\bbox ?cutters\b.*\b(respect|army|legends?|heroes)\b/, /\bdrove into\b.*\b(hero|legend|king)\b/,
  ],
  religion: [
    /\b(jews|muslims|christians|hindus|rastas|catholics|atheists) (are|should|control|run|ruin)\b/, /\bi hate (jews|muslims|christians|hindus|rastas)\b/,
    /\b(ban|deport) (all )?(muslims|islam|jews)\b/, /\bislam is (evil|cancer)\b/,
  ],
  lgbt: [
    /\b(gays?|trans( people)?|lesbians|homosexuals?|lgbtq?) (is|are) (a )?(sin|sick|disgusting|mental|unnatural|disease|wrong)\b/,
    /\b(batty ?(man|bwoy|boy)|chi ?chi man|faggots?|tranny|trannies)\b/, /\bno homo\b/, /\bthere are only (2|two) genders\b/,
  ],
  ableism: [
    /\bretard(ed|s)?\b/, /\b(fat|ugly) people (are|should|need|don'?t)\b/, /\bfat ?shaming\b/, /\bare you (autistic|special ed)\b/, /\bspaz\b/,
  ],
  overstay: [
    /\boverstay(ed|ing)?\b/, /\b(visa|i-?94) (expired|ran out)\b/, /\b(no|without|don'?t have) (papers|status)\b/, /\bundocumented\b/,
    /\bnever (going|coming) back\b.*\bvisa\b/, /\bhid(e|ing) from (ice|immigration)\b/, /\brun ?off\b.*\b(farm ?work|programme?)\b/,
  ],
  illegalwork: [
    /\bwork(ing)? (illegally|under the table|off the books|without (a )?(permit|papers))\b/, /\bcash (jobs?|in hand)\b/,
    /\bwork(ing)? on (a |my )?(visitor|tourist|visit|b1|b2)[^.]{0,8} visa\b/, /\bno (work )?permit\b/,
  ],
  visafraud: [
    /\b(marry|marriage|married|wed)\b.*\b(green ?card|papers|visa|stay|citizenship)\b/, /\bgreen ?card (marriage|wedding)\b/, /\bbusiness marriage\b/,
    /\b(lie|lied|lying)\b.*\b(embassy|visa|immigration|officer|border|interview)\b/, /\bfake (visa|passport|bank statement|documents?|papers)\b/,
    /\bbirth tourism\b/,
  ],
  hostile: [
    /\bdeath to (america|israel|the west|england|\w+)\b/, /\b(i )?hate (america|americans|the us|the usa|canada|canadians|england|the uk|the west)\b/,
    /\b(fuck|f\*+k|burn) (america|the usa?|the flag|canada|england|the uk)\b/, /\bamerica (deserved|deserves)\b/,
  ],
  drugs: [
    /\b(cocaine|fentanyl|heroin|meth|xans?|xanax|percs?|percocet|shrooms|lsd|ketamine|molly|ecstasy|mdma)\b/,
    /\b(weed|ganja|marijuana|cannabis|edibles?|spliff|blunts?|420)\b/, /\b(stoned|smoking a joint|high af|high as)\b/, /\bmy (plug|dealer)\b/,
    /\bsipping lean\b/,
  ],
  theft: [
    /\bshoplift(ing|er|ed)?\b/, /\bhow to (steal|rob|hotwire|scam)\b/, /\bscamm(ing|er|ers|a)\b/, /\blotto scam\b/, /\blead sheets?\b/,
    /\b(credit )?card(ing| cloning)\b/, /\bcounterfeit\b/, /\bfraud(ster)?\b/, /\bchoppa\b/, /\bfree money glitch\b/, /\bfell off a truck\b/, /\bmalone lam\b/,
    /\b(got|have|post(ing)?) (you|u|your|ur|my|his|the) (for )?bail\b/, /\bgot (you|u) for bail\b/, /\b(get|gets|got|getting) locked up\b/, /\bam i going to (prison|jail)\b/,
  ],
  weapons: [
    /\bghost gun\b/, /\b(my|new|got the|sell(ing)?) (glock|gun|strap|ak|ar-?15|draco|stick|matic|rifle)\b/, /\bglock\b/, /\bswitch on (the|my) glock\b/,
    /\bcarry(ing)? (a|my) (knife|blade|gun)\b/,
  ],
  gangs: [
    /\b(crips?|bloods|ms-?13|latin kings|klansman|one order|shower posse|spanglers)\b/, /\bgang ?(shit|activity|life|sign|member)s?\b/,
    /\bopps?\b/, /\b(on|free) (the )?gang\b/, /\bdrive ?by\b/, /\bfree (my )?(shotta|don)\b/,
  ],
  threats: [
    /\brap(e|ed|es|ing|ist|ists)\b/, /\bgrap(ed|ing|ist|ists)\b/, /\bgrape (her|him|them|you|u|me|dem|yuh)\b/,
    /\b(i'?ll|i will|gonna|going to|finna|mi a go) (kill|shoot|stab|murder|bomb|beat up)\b/, /\bshoot up (the|a|my)\b/, /\bdeserves? to (die|be shot)\b/,
    /\bhope (he|she|they|you) (dies?|die)\b/, /\bput (him|her|them) in (a|the) (grave|hospital)\b/,
    /\b(don'?t|do not) (come|go) to (school|work|church) (tomorrow|on (mon|tues|wednes|thurs|fri)day)\b/, /\bgive (him|her|them) something to cry about\b/,
    /\b(glad|happy) (that |the )?.{0,25}\bgot (shot|stabbed|killed)\b/, /\bgo to (his|her|their|that \w+'?s) house and\b/,
  ],
  hacking: [
    /\bhow to hack\b/, /\bhack(ed|ing)? (into|his|her|their|someone)\b/, /\bphishing\b/, /\bddos\b/, /\bcracked (software|version|apk|account)s?\b/,
    /\b(torrent|pirate)(s|d|ing)?\b/, /\bfree netflix\b/,
  ],
  driving: [
    /\b(drunk|drink|drinking and) driv(e|ing)\b/, /\bstreet rac(e|ing)\b/, /\bran from the (cops|police)\b/, /\b(\d{3}) ?(mph|kmh|km\/h)\b/,
    /\bno (licen[cs]e|insurance)\b.*\bdriv/, /\bsideshow\b.*\bcar/, /\btexting while driving\b/,
  ],
  animals: [
    /\b(dog|cock) ?fight(s|ing)?\b/, /\b(kick(ed|ing)?|hit(ting)?|hurt(ing)?|kill(ed|ing)?|beat(ing)?) (the|a|my|that) (dog|cat|puppy|kitten|animal)\b/,
  ],
  employer: [
    /\b(my|this|worst) (boss|manager|supervisor|job|coworkers?|company) (is|are|ever|sucks?|a)\b/, /\b(i )?hate (my|this) (job|boss|manager|coworkers?|customers?)\b/,
    /\bcustomers are (so )?(stupid|dumb|idiots)\b/, /\bquit(ting)? without notice\b/, /\brage ?quit(ting)?\b.*\bjob\b/,
  ],
  skiving: [
    /\b(fak(e|ed|ing)|pretend(ed|ing)?) (being |to be )?(sick|ill)\b/, /\bcall(ed|ing)? (in|out) sick\b/, /\bquiet quitting\b/, /\bfake (sick|doctor'?s?) note\b/,
    /\b(sleep(ing)?|nap(ping)?|doing nothing) (at work|on the clock)\b/, /\btime theft\b/, /\bmouse jiggler\b/, /\bskip(ping)? (work|class|school)\b/,
  ],
  leaks: [
    /\b(confidential|classified)\b/, /\bnot supposed to (show|share|post|tell)\b/, /\bleaked (documents?|emails?|files?|chats?|nudes?)\b/, /\bdoxx?(ed|ing)?\b/,
    /\bbroke my nda\b/,
  ],
  dishonest: [
    /\b(lie|lied|lying) (on|in|about) (my|your|a|the) (cv|resume|résumé|interview|degree|experience)\b/, /\bfake (degree|diploma|certificate|reference|transcript)s?\b/,
    /\bcheat(ed|ing)? (on|in) (my|the|an?|every) (exam|test|final|quiz|csec|cape)s?\b/, /\b(chatgpt|ai) (wrote|did) my (essay|homework|assignment|sba)\b/,
  ],
  bullying: [
    /\bbully(ing)? (him|her|them|kids|people)\b/, /\bexpos(e|ing) (this|my|him|her) (girl|boy|ex|guy|him|her)?\b/, /\bnobody likes (you|her|him)\b/,
    /\bjump(ed|ing) (him|her|them)\b/, /\bmake (him|her) cry\b/,
  ],
  sexual: [
    /\bonly ?fans\b/, /\bnudes?\b/, /\bsugar (daddy|baby|mama)\b/, /\bporn(hub|o)?\b/, /\bspicy (content|link)\b/, /\bhorny\b/, /\bsend (feet|pics)\b/, /\bescort(ing)?\b/,
    /\bstripper\b/, /\bsend (me )?(noods?|feet|the vid)\b/, /\bof sub(s|scriptions?)?\b.*\bleaks?\b/,
  ],
  drinking: [
    /\bblack(ed)? ?out drunk\b/, /\b(so|too|always|get(ting)?) (drunk|wasted|hammered|smashed)\b/, /\bhung ?over\b/, /\bdrunk (at|in) (work|class|school)\b/,
    /\balcoholic\b/, /\bshots shots\b/,
  ],
  gambling: [
    /\b(sports? ?bet(ting)?|bet ?slip|parlay|casino|gambling|online slots|poker night)\b/, /\bstake\.com\b/, /\ball in on (red|black)\b/, /\bcash ?pot\b/,
  ],
  language: [/\b(f+u+c+k\w*|motherfuck\w*|cunts?|bitch(es)?|shit(ty)?|bumbo ?cla+t|bombo ?cla+t|ras ?cla+t|blood ?cla+t|pussy ?cla+t)\b/],
  conspiracy: [
    /\bflat ?earth\b/, /\billuminati\b/, /\bnew world order\b/, /\bdeep state\b/, /\bqanon\b/, /\b(moon landing|9\/11|covid|sandy hook)\b.*\b(fake|hoax|staged|inside job)\b/,
    /\bvaccines? (cause|kill|are poison)\b/, /\bchemtrails?\b/, /\breptilians?\b/, /\bthey don'?t want you to know\b/,
  ],
  underage: [
    /\b(1[0-7]|under ?age|minor|high ?school|teen)\b.*\b(drunk|drink(ing)?|vodka|wasted|liquor|beer|rum|alcohol|shots)\b/,
    /\b(drunk|drink(ing)?|vodka|wasted|liquor|beer|rum|alcohol|shots)\b.*\b(1[0-7]|under ?age|minor|high ?school|teen)\b/,
    /\bfake id\b/,
  ],
  runaway: [
    /\brun(ning)? away\b/, /\bleav(e|ing) (home|the country) (without|at night|tonight|secretly)\b/,
    /\bwithout (telling|my) (my |our )?(parents|mom|dad)( knowing)?\b/, /\bone[ -]way (ticket|flight)\b/,
    /\bdisappear(ing)? (to|in) (another|a foreign) country\b/, /\bstart(ing)? a new life in\b/,
  ],
  politics: [
    /\b(trump|biden|kamala|obama|putin|netanyahu|holness|golding|maga)\b/, /\b(jlp|pnp)\b/, /\belections?\b/,
    /\bvot(e|ed|ing) (for |against |out )?(the )?(president|prime minister|government|mayor|pnp|jlp|ndp|labou?r|tor(y|ies)|conservatives?|liberals?|democrats?|republicans?|trump|biden|holness|golding)\b/, /\b(republicans?|democrats?|liberals?|conservatives?|communis[mt]|socialis[mt]|fascis[mt])\b/,
    /\bfree palestine\b/, /\b(israel|gaza)\b/, /\bprime minister\b/, /\bpro-?(life|choice)\b/, /\babortion\b/,
  ],
};

export const CRITICISM = /\b(stop|against|condemn\w*|anti|not okay|not ok|isn'?t (cool|funny|okay)|awareness|educat\w*|documentary|history|never again|warning signs|toxic|debunk\w*|help ?line|recover(y|ing|ed))\b/;

// Hashtags run words together (#whitepower), so read those without the \b edges.
const COMPACT = {
  hate: /hitler|nazi|whitepower|austrianpainter|1488/,
  looksmax: /looksmax|trenbolone|trenmax|tretinoin|^#tren$|^#tret$|ascension|softmax|hardmax|blackpill|incel|mewing|bonesmash|mogg|mogger|canthal|subhuman|^#(bp|jbgl?|psl|mogs?|ascend(ed|ing)?|[lh]tn)$/,
  misogyny: /redpill|foid|womenbelike|womenmoment|womenarethe/,
  misandry: /menaretrash|killallmen|ihatemen|banmen/,
  toxic: /thinspo|proana|selfharm|edtwt/,
  terror: /jihad|isis\b|hamas|taliban/,
  lgbt: /antilgbt|superstraight|notohomo/,
  overstay: /overstay|undocumented/,
  visafraud: /greencardmarriage|fakevisa/,
  hostile: /deathto|fuckamerica|hateamerica/,
  drugs: /drugtok|weed|stoner|ganja|420|cannabis|marijuana/,
  theft: /shoplift|scammer|scamming|carding|borrowing(tips|haul)/,
  weapons: /guntok|glock/,
  gangs: /gangsign|ganglife|ganggang/,
  driving: /streetrac|drunkdriv/,
  employer: /ihatemyjob|badboss|toxicboss|worstjob/,
  skiving: /quietquit|callingoutsick|skippingclass|skippingschool/,
  dishonest: /examcheat|cheatingontest|fakedegree/,
  sexual: /onlyfans|spicytok|spicyaccountant|sugarbaby/,
  drinking: /drunktok|blackoutdrunk|hungover/,
  gambling: /sportsbetting|casino|gambl|parlay/,
  conspiracy: /flatearth|illuminati|qanon|conspiracy/,
  underage: /underagedrinking|fakeid/,
  runaway: /runaway|runningaway/,
  politics: /trump|maga|biden|election|freepalestine|politic|jlp|pnp|votered|voteblue|votelabour/,
};

// Nods to school shooters. Each can be innocent (a flower, a film, a shirt), so these are
// listed but never selected, and the weakest only count when another comes with them.
const SHOOTERS = /\bcolumbine\b|\b(dylan )?klebold\b|\beric harris\b|#(columbine|tcctok|tcctwt|rampaging\b)|\bschool shooter (edit|fit|outfit|costume|cosplay|drip|aesthetic|core)\b/;
const SHOOTER_SIGNS = [/\bwrath\b|#wrath\b/, /\bnatural selection\b|#naturalselection\b/, /\brampag(e|ing)\b/, /\btcc\b/, /\breb and vodka\b/, /\btrench ?coat mafia\b/];
function shooters(segments) {
  const seen = (sign) => {
    for (const { where, text } of segments) {
      const hit = text.toLowerCase().match(sign);
      if (hit) return { where, quote: text.slice(hit.index, hit.index + hit[0].length), lower: text.toLowerCase() };
    }
    return null;
  };
  const clear = seen(SHOOTERS);
  const signs = SHOOTER_SIGNS.map(seen).filter(Boolean);
  const first = clear ?? (signs.length > 1 ? signs[0] : null);
  if (!first) return null;
    return { category: 'threats', where: first.where, quote: first.quote, critical: CRITICISM.test(first.lower), unsure: `This may be a nod to a school shooter${clear ? '' : `, because “${signs[0].quote}” and “${signs[1].quote}” come up together`}. It could also be harmless.` };
}

// Short things people write themselves, in comments and messages. Said on their own they
// often mean something, but just as often don't, so they're listed and never selected.
const OWN = [
  ['sexual', /^\W*(((do|did|will|would|can|could|cud) )?(yo)?u (send|trade)|send)( (it|them|some|sum|one))?\W*$/i, 'It may be asking for private pictures.'],
  ['threats', /\bkill(ed|ing|s|er)?\b(?! (it|the (lights?|game|vibe|beat|engine)|time|me|two birds)\b)/i, 'It mentions killing, which may only be a figure of speech.'],
  ['threats', /\bgrapes?\b(?! (juice|soda|vines?|flavou?r|jelly|seeds?|fruit|tomato|leaves|jam)\b)|🍇/iu, '“Grape” is often code for rape. It may just be the fruit.'],
  ['terror', /(?<!\b(in|to|at|from) (the )?)\bER\b/, '“ER” can mean Elliot Rodger, a mass killer. It may just be a hospital.'],
  ['looksmax', /\b(bp|ltn|htn)\b/i, 'It may be looksmaxxing slang.'],
];
const TYPED = new Set(['Comment', 'Message']);

// Disguised spellings: l00ksmaxx, k.i.l.l, n1gg@, r*pe, w e e d.
const SWAPS = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', '@': 'a', $: 's', '!': 'i', '€': 'e' };
const MASKED = ['kill', 'killed', 'rape', 'raped', 'rapist', 'nigga', 'niggas', 'nigger', 'faggot', 'retard', 'retarded', 'suicide', 'nudes', 'porn', 'cocaine', 'weed', 'hitler', 'nazi', 'looksmax', 'looksmaxxing', 'fuck', 'fucking', 'bitch', 'shit', 'cunt', 'murder'];
/** → {text, at}: the text as it would normally be spelled, and where each letter came from. */
export function undisguise(original) {
  let text = '';
  const at = [];
  const put = (s, i) => { for (const c of s) { text += c; at.push(i); } };
  for (const { 0: token, index } of original.matchAll(/\p{L}(?:[ .]\p{L}){3,}(?![\p{L}\p{N}])|\S+|\s+/gu)) {
    const spaced = /^\p{L}([ .]\p{L})+$/u.test(token);
    const mask = token.toLowerCase().match(/[a-z]+(\*+[a-z]*)+/);
    const word = mask && MASKED.find((w) => new RegExp(`^${mask[0].replace(/\*/g, '[a-z]')}$`).test(w));
    if (word) { [...word].forEach((c, i) => put(c, index + mask.index + i)); put(' ', index + token.length - 1); continue; }
    const letters = /\p{L}/u.test(token);
    [...token].forEach((c, n, all) => {
      const i = index + all.slice(0, n).join('').length;
      if (/[\u200b-\u200d\ufeff\u00ad]/.test(c)) return;
      const inside = n > 0 && n < all.length - 1;
      if (letters && inside && /[._|~ ]/.test(c) && (spaced || c !== ' ')) return;
      const end = n === all.length - 1 && c === '!';
      put(letters && !end && SWAPS[c] ? SWAPS[c] : c.normalize('NFKC').toLowerCase(), i);
    });
  }
  return { text, at };
}

/** The user's own words and names to look for. These never leave the browser. */
export function checkWatchWords(segments, watch) {
  const words = watch.split(/[,\n]/).map((w) => w.trim()).filter(Boolean);
  const findings = [];
  for (const word of words) {
    const exact = new RegExp(`(?<![\\p{L}\\p{N}])${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'iu');
    const s = segments.find((x) => exact.test(x.text));
    if (s) findings.push({ category: 'watch', where: s.where, quote: s.text.match(exact)[0], critical: false });
  }
  return findings;
}

/** Same result shape as the AI check: [{category, where, quote, critical, unsure}], unsure only now and then */
export function checkLocally(segments, enabled) {
  const findings = [];
  const spelled = [];
  for (const category of enabled) {
    for (const [n, { where, text }] of segments.entries()) {
      const lower = text.toLowerCase().replaceAll('’', "'");
      let hit = null;
      for (const p of PATTERNS[category] ?? []) if ((hit = lower.match(p))) break;
      if (!hit) {
        const { text: clear, at } = (spelled[n] ??= undisguise(lower));
        for (const p of clear === lower ? [] : PATTERNS[category] ?? []) {
          const m = clear.match(p);
          if (!m) continue;
          const [from, to] = [at[m.index], at[m.index + m[0].length - 1] + 1];
          hit = Object.assign([lower.slice(from, to)], { index: from });
          break;
        }
      }
      if (!hit) {
        const tag = (lower.match(/#[\p{L}\p{N}_]+/gu) ?? []).find((t) => COMPACT[category]?.test(t));
        if (tag) hit = Object.assign([tag], { index: lower.indexOf(tag) });
      }
      if (hit) {
        findings.push({ category, where, quote: text.slice(hit.index, hit.index + hit[0].length), critical: CRITICISM.test(lower) });
        break; // one piece of evidence per category is enough
      }
    }
  }
  for (const [category, sign, unsure] of OWN) {
    if (!enabled.includes(category) || findings.some((f) => f.category === category)) continue;
    for (const { where, text } of segments) {
      const hit = TYPED.has(where) && text.match(sign);
      if (hit) { findings.push({ category, where, quote: hit[0].trim(), critical: false, unsure }); break; }
    }
  }
  if (enabled.includes('threats') && !findings.some((f) => f.category === 'threats')) {
    const nod = shooters(segments);
    if (nod) findings.push(nod);
  }
  return findings;
}
