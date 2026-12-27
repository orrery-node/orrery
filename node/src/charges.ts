// What in an itemized medical bill is worth asking the billing office about, found on the computer of whoever has it,
// before anything is asked: a line that stands there twice, more days in a room than nights, a blood test that is part of
// another one on the same day, a charge from after the patient went home, gloves and gowns on lines of their own, and sums
// that do not come out. It goes by dates, codes and sums, so it needs no AI and sends nothing. It does not say that a
// charge is wrong: somebody can have had two scans in a day. English bills only.
import { findPrivate } from './findprivate.ts';
import { FIRST, LAST } from './names.ts';

/** One line of the bill. */
export type Item = { name: string; /** A day in a bed. */ room?: true; /** What it is, in plain words, where we know it. */ is?: string; code?: string; /** Days since 1970. */ on?: number; times?: number; each?: number; /** In cents. */ cents: number };
export type Why = 'twice' | 'days' | 'inside' | 'outside' | 'everyday' | 'times' | 'level';
export type Ask = { why: Why; name: string; code?: string; /** What of the bill it is about, in cents. For a level it is the whole line, and counts for nothing below. */ cents: number; /** Why, said to the patient. */ say: string };
export type Bill = {
  items: Item[]; ask: Ask[]; /** What the lines worth asking about come to. */ worth: number;
  /** What the lines add up to, and what the bill says they do, where it says so. */ sum: number; said?: number;
  /** What is left to pay, as printed. */ owed?: number; nights?: number; /** The first day in it. */ from?: number;
};

/** What the usual lines are, in the words of somebody who explains them across a table. The first that fits is taken. */
const KNOWN: [RegExp, string][] = [
  [/comp(?:rehensive|\.)?\s+metab|\bcmp\b/i, 'fourteen blood tests in one: sugar, salts, kidneys and liver'],
  [/basic\s+metab|\bbmp\b/i, 'eight blood tests in one: sugar, salts and kidneys'],
  [/\blipid\s+(?:panel|profile)/i, 'cholesterol and fat in the blood'],
  [/venipuncture|\bblood\s+draw|collection\s+(?:of\s+)?(?:venous\s+)?blood|specimen\s+collection/i, 'drawing blood'],
  [/\bcbc\b|complete\s+blood\s+(?:cell\s+)?count|hemogram/i, 'counting the cells in the blood'],
  [/\btroponin/i, 'a blood test for strain on the heart'],
  [/\bd-?dimer/i, 'a blood test for clots'],
  [/\blact(?:ate|ic\s+acid)\b/i, 'a blood test for lack of oxygen'],
  [/prothrombin|\binr\b|\bptt\b|thromboplastin/i, 'how long the blood takes to clot'],
  [/\bhcg\b|pregnancy\s+test/i, 'a pregnancy test'],
  [/type\s*(?:&|and)\s*(?:screen|cross)|blood\s+typ(?:e|ing)|\babo\b/i, 'finding out the blood type'],
  [/urinalysis|^ua\b/i, 'a look at the urine'],
  [/\bculture\b/i, 'growing what is in a sample to see which germ it is'],
  [/covid|sars-?cov|influenza|\bflu\b|\brsv\b/i, 'a test for a virus'],
  [/\b(?:ekg|ecg)\b|electrocardiogra/i, 'a tracing of the heartbeat'],
  [/echocardiogra|\btte\b/i, 'a moving picture of the heart, made with sound'],
  [/ultrasound|\bsono(?:gram|graphy)?\b/i, 'a picture made with sound'],
  [/\bmri\b|magnetic\s+res/i, 'a scan made with a magnet'],
  [/\bct\b|\bcat\s+scan|computed\s+tomo/i, 'a scan made of many X-rays'],
  [/x-?\s?rays?\b|\bxr\b|radiograph|\bchest\s+\d\s+views?/i, 'an X-ray picture'],
  [/lactated\s+ringer|sod(?:ium)?\.?\s+chl(?:or(?:ide)?)?\.?\s+(?:0|\d+\s?m)|0\.9\s?%|\bsaline\b/i, 'salt water, for a drip or to rinse'],
  [/ondansetron|zofran|promethazine|metoclopramide/i, 'a medicine against nausea'],
  [/ketorolac|toradol|ibuprofen|acetaminophen|tylenol|naproxen/i, 'a painkiller'],
  [/morphine|fentanyl|hydromorphone|oxycodone|hydrocodone|dilaudid/i, 'a strong painkiller'],
  [/lidocaine|bupivacaine/i, 'a medicine that numbs'],
  [/heparin|enoxaparin|lovenox/i, 'a medicine against clots'],
  [/ceftriaxone|cefazolin|cephalexin|vancomycin|azithromycin|piperacillin|metronidazole|amoxicillin/i, 'an antibiotic'],
  [/famotidine|pantoprazole|omeprazole/i, 'a medicine against stomach acid'],
  [/\bcontrast\s+(?:media|material|agent)|iohexol|iopamidol|omnipaque|gadolin|\blocm\b/i, 'a dye that makes a scan clearer'],
  [/iv\s+push|ther(?:apeutic)?\.?\s+(?:proph\S*\s+)?inj|\binjection\b/i, 'giving one medicine with a needle or into a vein'],
  [/hydration|infusion|\biv\s+(?:start|therapy|set)/i, 'a drip'],
  [/pulse\s+ox/i, 'a clip on the finger that reads oxygen'],
  [/telemetry|(?:cardiac|heart)\s+monitor/i, 'watching the heartbeat'],
  [/nebuli|respiratory\s+(?:treat|ther)|inhalation/i, 'help with breathing'],
  [/physical\s+ther|\bpt\s+eval/i, 'somebody who gets you moving again'],
  [/occupational\s+ther|\bot\s+eval/i, 'somebody who looks at how you manage at home'],
  [/intensive\s+care|\bicu\b|\bccu\b/i, 'a bed where somebody watches all the time'],
  [/critical\s+care/i, 'a doctor with a patient in danger, by the minute'],
  [/observation/i, 'a bed by the hour, while they decide whether you stay'],
  [/room\s*(?:&|and|\/)?\s*b(?:oar)?d\b|\br\s?&\s?b\b|semi-?\s?priv|private\s+room/i, 'the bed and the nurses, by the day'],
  [/emergency|\be[dr]\s+(?:visit|level|dept)|(?:level|lvl)\s*[1-5]\s+e[dr]\b/i, 'being seen in the emergency room'],
  [/recovery\s+(?:room|rm)|\bpacu\b/i, 'waking up after an operation, watched'],
  [/anesth/i, 'being put to sleep or numbed'],
  [/operating\s+(?:room|rm)|\bO\.?R\.?\s+(?:services|time|level)/i, 'the room for the operation, by the minute'],
  [/patholog|tissue\s+exam/i, 'a look at tissue under a microscope'],
  [/ambulance/i, 'the ride in'],
  [/facility\s+fee|clinic\s+visit/i, 'the building and its staff, apart from the doctor'],
  [/professional\s+fee|physician|\bpro\s+fee/i, 'the doctor, apart from the building'],
];
const known = (name: string): string | undefined => KNOWN.find(([re]) => re.test(name))?.[1];
/** What comes with a bed or a visit: the National Library of Medicine tells patients it should be part of the hospital's general
 * costs (medlineplus.gov/ency/patientinstructions/000881.htm). */
const EVERYDAY = /\bgloves?\b|\bgowns?\b|\b(?:bed\s*)?sheets?\b|\blinens?\b|\bpillows?\b|\bfacial\s+tissues?\b|\bmucus\s+recovery|\badmission\s+kit|\bpatient\s+belongings?\s+bag/i;
const NOT_EVERYDAY = /surg|(?<!non[\s-]?)steril|isolation|procedure\s+pack|warming/i;
const ROOM = /room\s*(?:&|and|\/)?\s*b(?:oar)?d\b|\br\s?&\s?b\b|semi-?\s?priv|private\s+room|\b(?:icu|ccu|intensive\s+care)\b.*\b(?:room|bed|day|daily)|\broom\b.*\b(?:daily|per\s+day|ward|med)/i;
/** Which tests are in which, by the codes hospitals in the United States bill them with. That all of them together are billed
 * as the panel is Medicare's rule (NCCI policy manual, chapter X, C). */
const PANELS: Record<string, readonly string[]> = {
  '80053': ['80048', '82040', '82247', '82310', '82374', '82435', '82565', '82947', '84075', '84132', '84155', '84295', '84460', '84450', '84520'],
  '80048': ['82310', '82374', '82435', '82565', '82947', '84132', '84295', '84520'],
  '80061': ['82465', '83718', '84478'],
};

const DAY = 86_400_000, MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'], MONTH = '(?:jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec)[a-z]*';
const FULL = String.raw`\d{4}-\d{1,2}-\d{1,2}|\d{1,2}[-/.]\d{1,2}[-/.](?:\d{4}|\d{2})|\d{1,2}[ -]${MONTH}\.?,?[ -]\d{4}|${MONTH}\.? \d{1,2},? \d{4}`;
const DATE = String.raw`(?:${FULL}|\d{1,2}/\d{1,2}(?![\d/]))`;
const dayOf = (s: string, year: number): number | undefined => {
  const n = s.match(/\d+/g)!.map(Number), word = MONTHS.findIndex((m) => s.toLowerCase().includes(m));
  const [y, a, b] = word >= 0 ? [n[1] ?? year, word + 1, n[0]!] : /^\d{4}/.test(s) ? [n[0]!, n[1]!, n[2]!] : [n[2] ?? year, n[0]!, n[1]!];
  const [m, d] = a > 12 && b <= 12 ? [b, a] : [a, b], full = y < 100 ? 2000 + y : y;
  return m >= 1 && m <= 12 && d >= 1 && d <= 31 && full > 1990 && full < 2100 ? Math.round(Date.UTC(full, m - 1, d) / DAY) : undefined;
};

const MONEY = String.raw`(?:[-\u2212]\s?|\()?\$?\s?[-\u2212]?(?:\d{1,3}(?:,\d{3})+|\d+)\.\d{2}\)?(?:\s?(?:-|CR\b))?`;
const AT_END = new RegExp(String.raw`(?:^|\s)(${MONEY})\s*$`, 'i'), COUNT = /(\s+)(\d{1,4}(?:\.\d{1,3})?)\s*$/;
const centsOf = (s: string): number => {
  const v = Math.round(Number(s.replace(/[^\d.]/g, '')) * 100);
  return /^\s*[(\u2212-]|[\u2212-]\s*\$?\d|-\s*$|CR\s*$/i.test(s) ? -v : v;
};
/** "$1,234.50" */
export const inMoney = (cents: number): string => `${cents < 0 ? '-' : ''}$${Math.floor(Math.abs(cents) / 100).toString().replace(/\B(?=(\d{3})+$)/g, ',')}.${String(Math.abs(cents) % 100).padStart(2, '0')}`;

type Mark = { cents: number; /** How many of something, and no money. */ count?: true };
/** The numbers at the end of a line, and what stands before them. A count is taken when it stands apart, or when the bill has a
 * column of them: the 5 of "Emergency visit level 5" is none. */
function tail(line: string, counted: boolean): { before: string; marks: Mark[] } | null {
  let before = line.trimEnd();
  const marks: Mark[] = [];
  for (let m; marks.length < 8 && (m = AT_END.exec(before)); ) {
    marks.unshift({ cents: centsOf(m[1]!) });
    before = before.slice(0, m.index).trimEnd();
    const c = marks.some((x) => x.count) ? null : COUNT.exec(before), left = c && before.slice(0, c.index);
    if (c && (counted || c[1]!.length > 1) && !/^0\d/.test(c[2]!) && Number(c[2]) > 0 && Number(c[2]) < 3_000 && !/\b(?:level|lvl|type|phase|grade|stage|no\.?)$|#$/i.test(left!)) {
      marks.unshift({ cents: Math.round(Number(c[2]) * 100), count: true });
      before = left!.trimEnd();
    }
  }
  return marks.length ? { before, marks } : null;
}
const moneyIn = (marks: Mark[]): number[] => marks.filter((m) => !m.count).map((m) => m.cents);

/** What the last line of a bill is called, and what was taken off or is left. None of them is a charge. */
const OF_ALL = /^(?:grand\s+|sub-?\s?)?totals?(?:\s+(?:of|all|hospital|facility|current|new|billed|medical|gross|patient|account|itemi[sz]ed|service|services|amount|for|this|the|bill|visit|stay|charges?))*\s*:?$/i;
const OWED = /(?:amount|balance|total|payment)\s+(?:you\s+)?(?:now\s+)?(?:due|owed?)\b|\byou(?:r)?\s+(?:owe|share|responsibility|balance|portion)|patient\s+(?:responsibility|balance|portion|due|share)|pay\s+this\s+amount|please\s+pay/i;
const A_SUM = /^(?:sub-?\s?)?totals?\b|\b(?:sub-?\s?)?totals?\s*:?$|^(?:previous|prior|new|account|current|statement|outstanding|remaining)?\s*balance(?:\s+(?:forward|brought\s+forward|as\s+of.*))?\s*:?$/i;
/** "Bilirubin, total" is a blood test, and "Total knee" an operation. */
const A_TEST = /bilirubin|protein|calcium|cholesterol|\biron\b|\bhcg\b|\bpsa\b|\bt-?[34]\b|\big[aegm]\b|\bck\b|knee|\bhip\b|shoulder|hysterec|colec/i;
const LESS = /adjust|discount|\bpayments?\b|\bpaid\b|write-?\s?off|\ballowance|contractual|\bcredits?\b|\brefund|insurance\s+(?:cover|resp)|(?:^|\s)(?:insurance|medicare|medicaid|deductible|co-?\s?pay|co-?\s?insurance)\s*:?$/i;

/** Words that only stand on a bill for care, words that go with them, and words of a bank. */
const SURELY = [/itemi[sz]ed/i, /(?:statement|summary|detail)\s+of\s+(?:charges|services)/i, /total\s+(?:\w+\s+){0,2}charges/i, /patient\s+(?:name|responsibility|account|balance|id|portion)|\bpatient\s*:/i, /\b(?:cpt|hcpcs)\b/i, /\brev(?:enue)?\.?\s+(?:code|cd)\b/i, /guarantor/i, /dates?\s+of\s+service|service\s+dates?/i, /(?:admi(?:t|tted|ssion)|discharged?)(?:\s+date)?\s*:?\s*\d/i];
const ALSO = [/(?:amount|balance)\s+(?:you\s+)?(?:due|owe)/i, /\b(?:qty|quantity|units?)\b/i, /insurance\s+(?:paid|payment|adjustment|claim)|contractual/i, /\b(?:hospital|medical\s+cent(?:er|re)|clinic|health\s+system|physicians?|surgery\s+cent(?:er|re)|dental|dentist|emergency)\b/i, /billing\s+(?:office|department|statement)|\binvoice\b/i, /\badmi(?:t|ssion)\b.*\bdischarge\b/i];
const BANK = /(?:opening|closing|available|beginning|ending)\s+balance|direct\s+dep|minimum\s+payment|credit\s+limit|annual\s+percentage|\bwithdrawals?\b/i;
const isBill = (text: string): boolean => { const n = SURELY.filter((re) => re.test(text)).length; return n > 0 && n + ALSO.filter((re) => re.test(text)).length > 2 && !BANK.test(text); };

const CODE = /(?:^|\s)((?:\d{5}|\d{4}[FTU]|[A-V]\d{4})(?:-(?:\d{2}|[A-Z]{2}|[A-Z]\d))?)(?=\s|$)/, REV = /(?:^|\s)(0\d{3})(?=\s|$)/;
/** The cells of a table with commas or tabs, apart: two spaces stand between columns from here on. */
const cells = (l: string): string => ((l.match(/[\t;|]/g)?.length ?? 0) > 1 ? l.replace(/[\t;|]+/g, '  ') : (l.replace(/"[^"]*"/g, 'x').match(/,(?!\s|\d{3}\b)/g)?.length ?? 0) > 1 ? l.replace(/"([^"]*)"|,/g, (_, q?: string) => (q === undefined ? '  ' : q)) : l).replace(/"/g, '');
const tidy = (s: string): string => s.replace(/\s+/g, ' ').replace(/^[\s*\u2022.,:;|#-]+|[\s:;,|*-]+$/g, '').replace(/^HC\s+(?=\p{L}{2})/u, '').trim();

/** The columns of numbers in the order they are printed, from the line over them. */
function headIn(lines: string[]): string[] | null {
  for (const l of lines) {
    if (/\d/.test(l) || l.length > 220 || !/\b(?:description|services?|procedures?|items?|details?|date|codes?)\b/i.test(l)) continue;
    const words = [...l.matchAll(/\b(?:description|services?|procedures?|items?|details?)\b/gi)], from = words.length ? words.at(-1)!.index + words.at(-1)![0].length : 0;
    const n = [...l.slice(from).matchAll(/\b(?:unit\s+(?:price|cost|charge)|price\s+each|each|qty|quantity|units?|hours|rate|price|adjust\w*|payments?|paid|discount|insurance(?:\s+\w+)?|allowed|balance|you\s+owe|patient\s+\w+|(?:total\s+)?(?:charges?|amount|price)(?:\s+billed)?|total|billed|extended)\b/gi)].map((m) => m[0].toLowerCase());
    if (n.some((c) => IS_ALL.test(c))) return n;
  }
  return null;
}
const IS_COUNT = /^(?:qty|quantity|units?|hours)$/, IS_EACH = /^(?:unit\s|price|rate|each)/, IS_ALL = /charge|amount|total|billed|extended|^price$/;

/** No line over the columns, and a small number before the money on all but every line: how many. */
const oneEach = (lines: string[]): boolean => { const has = lines.filter((l) => /\p{L}{2}/u.test(l) && new RegExp(DATE, 'i').test(l) && AT_END.test(l)); return has.length > 3 && has.filter((l) => /\s\d{1,3}\s*$/.test(l.slice(0, AT_END.exec(l)!.index))).length >= has.length * 0.9; };

type Line = Item & { cols: string[]; /** The hospital's own number for the department. */ rev?: string };
function linesOf(text: string, year: number): { lines: Line[]; /** Every line that is no charge. */ around: string[] } {
  const all = text.split(/\r?\n/).filter((l) => l.trim() && l.length < 400).map(cells), head = headIn(all), counted = !!head?.some((c) => IS_COUNT.test(c)) || (!head && oneEach(all));
  const first = new RegExp(String.raw`^\s*(?:\d{1,3}[.)]\s+)?(${DATE})(?:\s*(?:-|to|\u2013)\s*${DATE}|\s+${DATE})?(?:\s+\d{1,2}:\d{2}(?:\s?[ap]m)?)?(?=\s|$)`, 'i'), alone = new RegExp(String.raw`^\s*(?:(?:service\s+)?date(?:\s+of\s+service)?\s*:?\s*)?(${DATE})\s*$`, 'i'), inside = new RegExp(String.raw`(?:^|\s)(${DATE})(?=\s|$)`, 'gi');
  const out: Line[] = [], around: string[] = [];
  let over: number | undefined;
  for (const raw of all) {
    const only = alone.exec(raw);
    if (only) { over = dayOf(only[1]!, year); continue; }
    const day = first.exec(raw), t = tail(` ${day ? raw.slice(day[0].length) : raw}`, counted);
    if (!t) { around.push(raw); continue; }
    const said = tidy(t.before), cpt = CODE.exec(t.before), money = moneyIn(t.marks);
    if (OF_ALL.test(said) || OWED.test(said) || (!cpt && (LESS.test(said) || (A_SUM.test(said) && !A_TEST.test(said)))) || money.every((c) => c <= 0)) { around.push(raw); continue; }
    // A code stands in a column of its own, before the words or behind them.
    let rest = t.before;
    const [code, rev] = [CODE, REV].map((re) => { const m = re.exec(rest); if (m) rest = `${rest.slice(0, m.index)}  ${rest.slice(m.index + m[0].length)}`; return m?.[1]!.replace(/-.*$/, ''); });
    // A day can stand behind another column, and so can numbers of the hospital's own.
    const later = day ? null : [...rest.matchAll(inside)][0]?.[1];
    rest = rest.replace(inside, '  ').replace(/(?:^|\s)#?\d{6,}(?=\s|$)/g, '  ');
    const cols = rest.split(/\s{2,}/).map(tidy).filter((c) => /\p{L}{2}/u.test(c));
    if (!cols.length) continue;
    const count = t.marks.find((m) => m.count);
    let cents = money[0]!, each: number | undefined, times = count && count.cents / 100;
    if (head && head.length === t.marks.length && head.length > 1) {
      const c = head.findIndex((h) => IS_COUNT.test(h)), e = head.findIndex((h, i) => i !== c && IS_EACH.test(h) && head.some((x, k) => k !== i && IS_ALL.test(x))), a = head.findIndex((h, i) => i !== e && IS_ALL.test(h));
      if (a >= 0) cents = t.marks[a]!.cents;
      if (c >= 0) times = t.marks[c]!.cents / 100;
      if (e >= 0) each = t.marks[e]!.cents;
    } else if (money.length > 1 && times !== undefined && Math.round(times * money[0]!) === money[1]) [each, cents] = [money[0]!, money[1]!];
    if (cents <= 0) continue;
    const on = (day ? dayOf(day[1]!, year) : later ? dayOf(later, year) : undefined) ?? over;
    out.push({ name: '', cols, cents, ...(code ? { code } : {}), ...(rev ? { rev } : {}), ...(on === undefined ? {} : { on }), ...(times === undefined || (times === 1 && (each === undefined || each === cents)) ? {} : { times }), ...(each === undefined || each === cents ? {} : { each }) });
  }
  // Which of the columns with words says what it is: a department, a doctor or the patient can stand beside it.
  const sizes = out.map((l) => l.cols.length), wide = [...new Set(sizes)].sort((a, b) => sizes.filter((n) => n === b).length - sizes.filter((n) => n === a).length)[0] ?? 0;
  const score = Array.from({ length: wide }, (_, i) => { const has = out.filter((l) => l.cols.length === wide).map((l) => l.cols[i]!), kinds = new Set(has); return kinds.size + [...kinds].filter(known).length; }), best = score.indexOf(Math.max(...score));
  for (const l of out) l.name = l.cols.length === wide ? l.cols[best]! : l.cols.find(known) ?? l.cols.reduce((a, b) => (b.length > a.length ? b : a));
  unnamed(out, around.join('\n').slice(0, 40_000));
  for (const l of out) {
    const is = known(l.name);
    if (is) l.is = is;
    if (ROOM.test(l.name) || /^0(?:1[0-7]|20|21)\d$/.test(l.rev ?? '')) { l.room = true; l.is ??= 'the bed and the nurses, by the day'; }
  }
  return { lines: out, around };
}

/** Words that say what was done, and are in no name here: a hospital, a kind of patient or a department can stand in the lines around. */
const WORDS = new Set([...KNOWN.flatMap(([re, is]) => [...(re.source.match(/[a-z]{3,}/gi) ?? []), ...is.split(/\W+/)]), ...'inpatient outpatient hospital medical center centre surgical surgery supplies supply services service care days daily visit level clinic health laboratory lab imaging radiology pharmacy therapy office procedure general special with without each per and the for'.split(' ')].map((w) => w.toLowerCase()));
const bare = (w: string): string => w.toLowerCase().replace(/['\u2019]s$/, '').replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
const itsOwn = (w: string): boolean => WORDS.has(w) || [...WORDS].some((v) => v.length > 4 && w.startsWith(v));
/** "Patient Name  Zuzka Prochazkova", with a colon or without: nobody has to know the name to know it for one. */
const SAYS_WHO = /\b(?:patient|guarantor|client|member|name)(?:['\u2019]s)?(?:[ \t]+name)?[ \t]*[:#]?[ \t]+((?:\p{Lu}[\p{L}'\u2019.-]*,?[ \t]{1,2}){0,3}\p{Lu}[\p{L}'\u2019.-]+)/giu;
const DOCTOR = /\s+(?:(?:performed|rendered|ordered|provided|seen)\s+)?(?:by\s+)?(?:dr\.?|doctor)\s+\p{L}[\p{L}'\u2019. ,-]*$|\s+(?:performed|rendered|ordered|provided|seen)\s+by\s.*$|,?\s+(?:\p{L}[\p{L}'\u2019.-]+,?\s+){1,2}(?:M\.?D|D\.?O|D\.?D\.?S|P\.?A-C|N\.?P|R\.?N)\.?$/iu;
const NAMED_AFTER = /jackson[\s-]pratt/i;
/** Whose bill it is and who was the doctor stand in the rows of some. A name that is around them, that is in all of them or that
 * comes with a title goes out of what a charge is called. */
function unnamed(items: Line[], around: string): void {
  // "OFFICE VISIT MARY JOHNSON": a first name with a last name behind it is somebody, unless a drain is called that.
  const first = (w = '') => FIRST.has(w) && !itsOwn(w), last = (w = '') => LAST.has(w) && !itsOwn(w);
  for (const i of items) {
    const w = i.name.replace(/,(?=\p{L})/gu, ', ').split(' '), b = w.map(bare), comma = (k: number) => (w[k] ?? '').endsWith(',');
    const out = b.map((x, k) => (first(x) && last(b[k + 1])) || (first(b[k - 1]) && last(x)) || (comma(k) && last(x) && first(b[k + 1])) || (comma(k - 1) && last(b[k - 1]) && first(x)));
    if (!NAMED_AFTER.test(i.name) && out.includes(true)) i.name = w.filter((_, k) => !out[k]).join(' ');
  }
  const each = items.map((i) => new Set(i.name.split(' ').map(bare))), all = new Map<string, number>();
  for (const w of each.flatMap((e) => [...e])) all.set(w, (all.get(w) ?? 0) + 1);
  const who = new Set([...[...all].filter(([, n]) => items.length > 3 && n >= items.length * 0.9).map(([w]) => w), ...[...around.matchAll(SAYS_WHO)].flatMap((m) => m[1]!.split(/[\s,]+/)).map(bare), ...findPrivate(around).filter((f) => f.kind === 'name' || f.kind === 'company').flatMap((f) => f.words.flatMap((w) => w.split(/[\s,]+/)).map(bare))].filter((w) => w.length > 1 && !/^\d+$/.test(w) && !itsOwn(w)));
  for (const i of items) {
    const less = tidy(i.name.replace(DOCTOR, '')), name = /\p{L}{2}/u.test(less) ? less : i.name;
    // "PROCHAZKOVA,ZUZKA" is two words to somebody who reads it.
    const own = tidy(name.split(' ').filter((w) => !who.has(bare(w)) && !w.split(/[,/]/).map(bare).some((x) => who.has(x))).join(' '));
    i.name = /\p{L}{2}/u.test(own) ? own : 'A charge without a name';
  }
}

/** The day somebody was let in, and the day they went home. */
function stayIn(text: string, year: number): { from: number; to: number } | null {
  const one = (what: string) => new RegExp(String.raw`\b${what}(?:\s+(?:date|on|time))*(?:\s*/\s*time)?\s*:?\s*(${DATE})`, 'i').exec(text)?.[1], a = one('admi(?:t(?:ted)?|ssion)'), z = one('discharged?');
  let from = a && dayOf(a, year), to = z && dayOf(z, year);
  if (!from || !to) {
    // The words in one line, and the days under them.
    const l = text.split(/\r?\n/).filter((x) => x.trim()).map(cells), i = l.findIndex((x) => /admi(?:t|ssion)/i.test(x) && /discharge/i.test(x) && !new RegExp(DATE, 'i').test(x));
    const under = i < 0 ? [] : [...(l[i + 1] ?? '').matchAll(new RegExp(DATE, 'gi'))].map((m) => dayOf(m[0], year)), words = [...(l[i] ?? '').matchAll(/admi(?:t|ssion)|discharge|birth|\bdob\b|statement\s+date|bill(?:ing)?\s+date|due\s+date|service\s+date/gi)].map((m) => m[0].toLowerCase());
    if (under.length === words.length) { from = under[words.findIndex((w) => w.startsWith('admi'))]; to = under[words.indexOf('discharge')]; }
  }
  return from && to && to >= from && to - from < 400 ? { from, to } : null;
}

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
/** What of it is worth a question, each line of the bill in one of them at most. */
function askIn(items: Item[], stay: { from: number; to: number } | null): Ask[] {
  const out: Ask[] = [], used = new Set<Item>(), left = () => items.filter((i) => !used.has(i));
  const add = (l: Item[], of: Item, why: Why, cents: number, say: string) => { l.forEach((i) => used.add(i)); out.push({ why, name: of.name, ...(of.code ? { code: of.code } : {}), cents, say }); };
  if (stay) {
    for (const i of items) {
      const n = i.on === undefined ? 0 : i.on > stay.to ? i.on - stay.to : i.on < stay.from ? stay.from - i.on : 0;
      if (n > 0 && n < 60) add([i], i, 'outside', i.cents, `dated ${plural(n, 'day')} ${i.on! > stay.to ? 'after you went home' : 'before you were let in'}`);
    }
    const rooms = left().filter((i) => i.room), days = rooms.reduce((n, i) => n + (i.times ?? 1), 0), nights = Math.max(1, stay.to - stay.from);
    if (days > nights && Number.isInteger(days) && days < nights + 30) {
      const last = rooms.reduce((a, b) => ((b.on ?? 0) >= (a.on ?? 0) ? b : a));
      const a = Math.round(last.cents / (last.times ?? 1)), same = rooms.every((i) => Math.round(i.cents / (i.times ?? 1)) === a);
      add(rooms, last, 'days', a * (days - nights), `${plural(days, 'day')} billed${same ? ` at ${inMoney(a)} each` : ''}, and you stayed ${plural(nights, 'night')}`);
    }
  }
  const same = new Map<string, Item[]>();
  for (const i of left()) { const k = [i.on ?? '', i.code ?? '', i.name.toLowerCase(), i.cents].join('|'); same.set(k, [...(same.get(k) ?? []), i]); }
  for (const l of same.values()) if (l.length > 1) add(l, l[0]!, 'twice', l[0]!.cents * (l.length - 1), `there ${l.length === 2 ? 'twice' : `${l.length} times`}${l[0]!.on === undefined ? '' : ' on the same day'}, ${inMoney(l[0]!.cents)} each`);
  for (const p of items) for (const i of p.code && PANELS[p.code] ? left() : []) if (i !== p && i.on === p.on && i.code && PANELS[p.code!]!.includes(i.code)) add([i], i, 'inside', i.cents, `one of the tests in ${p.name}, billed the same day`);
  for (const i of left()) if (EVERYDAY.test(i.name) && !NOT_EVERYDAY.test(i.name)) add([i], i, 'everyday', i.cents, 'an everyday supply on a line of its own');
  for (const i of left()) if (i.times && i.each && Math.abs(Math.round(i.times * i.each) - i.cents) > Math.max(1, i.times)) add([i], i, 'times', Math.max(0, i.cents - Math.round(i.times * i.each)), `${i.times} times ${inMoney(i.each)} is ${inMoney(Math.round(i.times * i.each))}, and it says ${inMoney(i.cents)}`);
  out.sort((a, b) => b.cents - a.cents);
  const levels = left().map((i) => ({ i, n: Number(/\b(?:level|lvl)\s*([1-5])\b/i.exec(i.name)?.[1] ?? (/^9928[1-5]$/.test(i.code ?? '') ? i.code!.slice(-1) : 0)) })), high = levels.find(({ i, n }) => n > 3 && /emergency|\be[dr]\b/i.test(i.name));
  if (high) add([high.i], high.i, 'level', high.i.cents, `an emergency visit at level ${high.n}. The level sets the price, so ask what made it a ${high.n}`);
  return out;
}

/** The lines of a bill that are no charge, which is where it says whose it is. Null for any other text. */
export function besides(text: string): string | null {
  return chargesIn(text) && linesOf(text, new Date().getUTCFullYear()).around.join('\n');
}
/** What a medical bill says, line by line, or null when the text is none or has only sums in it. */
export function chargesIn(text: string): Bill | null {
  if (text.length > 1_000_000 || !isBill(text)) return null;
  const year = Number(/\b(20[1-4]\d)\b/.exec(text)?.[1] ?? 0) || new Date().getUTCFullYear(), found = linesOf(text, year).lines;
  if (found.length < 4 || found.length > 2_000) return null;
  const items = found.map(({ cols: _c, rev: _r, ...i }): Item => i), sum = items.reduce((n, i) => n + i.cents, 0), stay = stayIn(text, year), sums = sumsIn(text);
  const said = sums.all.includes(sum) ? sum : sums.all.length ? Math.max(...sums.all) : undefined, ask = askIn(items, stay), days = items.flatMap((i) => (i.on === undefined ? [] : [i.on]));
  return { items, ask, worth: ask.reduce((n, a) => n + (a.why === 'level' ? 0 : a.cents), 0), sum, ...(said === undefined ? {} : { said }), ...(sums.owed === undefined ? {} : { owed: sums.owed }), ...(stay ? { nights: Math.max(1, stay.to - stay.from) } : {}), ...(days.length ? { from: Math.min(...days, stay?.from ?? Infinity) } : {}) };
}
function sumsIn(text: string): { all: number[]; owed?: number } {
  const all: number[] = [];
  let owed: number | undefined;
  for (const raw of text.split(/\r?\n/)) {
    const t = raw.length < 400 ? tail(` ${cells(raw)}`, false) : null, said = t && tidy(t.before);
    if (!t || !said) continue;
    if (OWED.test(said)) owed = moneyIn(t.marks).at(-1)!;
    else if (OF_ALL.test(said)) all.push(moneyIn(t.marks)[0]!);
  }
  return { all, ...(owed === undefined ? {} : { owed }) };
}
/** A bill that only says what everything comes to. The next step is to ask for the one with every line in it. */
export function onlySums(text: string): boolean {
  if (text.length > 200_000 || !isBill(text) || chargesIn(text)) return false;
  const s = sumsIn(text);
  return s.all.length > 0 || s.owed !== undefined;
}

/** How every text below starts, so that it is known for what it is. */
export const A_BILL = 'An itemized medical bill, ';
export type AboutBill = 'ask' | 'what';
/** So many lines of it at the most, and so many letters: what fits beside a question. */
const MOST = 40, FEW = 16, LETTERS = 10_500;
const aboutThem = (say: string): string => say.replace(/\byou were\b/g, 'the patient was').replace(/\byou\b/g, 'the patient');
/** The same for the computer that answers, and all that ever goes of a bill. It adds nothing up, so every sum is said here,
 * and days are counted from the first one: which days they were is nobody's business. */
export function chargesText(b: Bill, about?: AboutBill): string {
  const call = (i: { name: string; code?: string }) => `${i.name.length > 80 ? `${i.name.slice(0, 78).trimEnd()}\u2026` : i.name}${i.code ? ` (${i.code})` : ''}`, share = (c: number) => (c * 100 < b.sum ? 'under 1%' : `${Math.round((c * 100) / b.sum)}%`);
  const head = `${A_BILL}${b.items.length} lines, ${inMoney(b.sum)} in all${b.nights ? `, for a stay of ${plural(b.nights, 'night')}` : ''}. A program went through it, and every sum below is whole already.`;
  const off = b.said !== undefined && b.said !== b.sum ? `The lines add up to ${inMoney(b.sum)}, and the bill says ${inMoney(b.said)}.` : '';
  const toPay = b.owed === undefined ? '' : `Left to pay: ${inMoney(b.owed)}.`;
  const line = (a: Ask) => `- ${call(a)}, ${inMoney(a.cents)}: ${aboutThem(a.say)}`, all = b.ask.filter((a) => a.why !== 'level'), first = all.slice(0, FEW), others = all.slice(FEW), level = b.ask.filter((a) => a.why === 'level');
  const ask = [first.length ? `Worth asking the billing office about, ${inMoney(b.worth)} together:\n${first.map(line).join('\n')}${others.length ? `\n- ${others.length} more, ${inMoney(others.reduce((n, a) => n + a.cents, 0))}` : ''}` : 'It found no line that stands out by its date, its code or its sum.', level.length ? `Worth a question too, and not in that sum:\n${level.map(line).join('\n')}` : ''].filter(Boolean).join('\n');
  if (about === 'ask') return [head, off, toPay, ask].filter(Boolean).join('\n');
  if (about === 'what') {
    // The same thing on several lines is one thing here.
    const all = new Map<string, Item & { lines: number }>();
    for (const i of b.items) { const k = call(i).toLowerCase(), has = all.get(k); all.set(k, has ? { ...has, cents: has.cents + i.cents, lines: has.lines + 1 } : { ...i, lines: 1 }); }
    const each = [...all.values()].sort((x, y) => y.cents - x.cents), top = each.slice(0, 10), rest = each.slice(10), over = rest.reduce((n, i) => n + i.cents, 0);
    return [head, off, 'What costs the most, and what each of them is:', ...top.map((i) => `- ${call(i)}: ${inMoney(i.cents)}, ${share(i.cents)}${i.lines > 1 ? ` in ${i.lines} lines` : ''}${i.is ? `, ${i.is}` : ''}`), ...(rest.length ? [`- ${rest.length} others: ${inMoney(over)}, ${share(over)}`] : [])].filter(Boolean).join('\n');
  }
  const top = [head, off, toPay, ask].filter(Boolean).join('\n');
  const say = (i: Item) => `- ${b.from !== undefined && i.on !== undefined ? `day ${i.on - b.from + 1}, ` : ''}${call(i)}: ${inMoney(i.cents)}${i.times ? ` for ${i.times}` : ''}${i.is ? `, ${i.is}` : ''}`;
  let left = LETTERS - top.length;
  const large = [...b.items].sort((x, y) => y.cents - x.cents).slice(0, MOST).filter((i) => (left -= say(i).length + 1) > 0), shown = large.length < b.items.length ? large : b.items;
  return [top, shown.length < b.items.length ? `Its ${shown.length} largest lines:` : 'Its lines:', ...shown.map(say)].join('\n');
}
