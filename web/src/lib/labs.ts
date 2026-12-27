// The results in a lab report that are outside the range printed beside them, found on the computer of whoever has it,
// before anything is asked. It holds one number against two others, so it needs no AI and sends nothing. It judges nothing
// either: it does not know how far out matters, and a doctor does. English reports only.

import { findPrivate } from './findprivate.ts';

export type Test = { name: string; /** As the report has it: "102", "<0.1", "Positive". */ value: string; unit: string; /** As the report has it. Empty when the lab only marked the result. */ range: string; /** Where it stands against the range. Not there when it is inside. */ side?: 'above' | 'below' | 'not as expected'; /** What it measures, for the ones people get most often. */ is?: string; /** Where to draw it, with the range from 0.25 to 0.75, or to the end of the line when it has one end. */ at?: number };
export type Labs = { tests: Test[]; out: Test[] };

/** Two tests held against each other. A name with a stroke or "ratio" in it is looked for here and nowhere else. */
const RATIOS: [RegExp, string][] = [
  [/\balbumin\s*\/\s*creat/i, 'protein that leaks into the urine'],
  [/\b(?:bun|urea)\s*\/\s*creat/i, 'two kinds of kidney waste against each other'],
  [/chol\w*\s*\/\s*hdl|\bldl\s*\/\s*hdl|\bhdl\w*\s+ratio/i, 'one kind of cholesterol against another'],
  [/\ba\s*\/\s*g\b|\balbumin\s*\/\s*globulin/i, 'two kinds of blood protein against each other'],
];
/** What the usual tests measure, in the words of somebody who explains it across a desk. The first that fits is taken. */
const KNOWN: [RegExp, string][] = [
  [/\ba1c\b|\bhba1c\b|glycated|glycohemoglobin/i, 'average blood sugar over about three months'],
  [/\bmicroalbumin|\bacr\b|\buacr\b/i, 'protein that leaks into the urine'],
  [/\besr\b|\bsed(?:imentation)?\s+rate/i, 'a slower sign of inflammation'],
  [/\bmchc\b|(?:corpuscular|cell)\s+h(?:a)?emoglobin\s+conc/i, 'how tightly red blood cells are packed with hemoglobin'],
  [/\bmch\b|(?:corpuscular|cell)\s+h(?:a)?emoglobin/i, 'how much hemoglobin a red blood cell carries'],
  [/\bmcv\b|(?:corpuscular|cell)\s+volume/i, 'how large the red blood cells are'],
  [/\brdw\b|red\s+(?:blood\s+)?cell\s+distribution/i, 'how much the red blood cells differ in size'],
  [/\bmpv\b|platelet\s+volume/i, 'how large the platelets are'],
  [/\bh(?:a)?emoglobin\b|\bhgb\b|^hb\b/i, 'what carries oxygen in the blood'],
  [/\bh(?:a)?ematocrit\b|\bhct\b|\bpcv\b/i, 'how much of the blood is red cells'],
  [/^(?:rbc|red\s+(?:blood\s+)?cells?|erythrocytes?)\b/i, 'the cells that carry oxygen'],
  [/\bplatelets?\b|\bplt\b|thrombocytes?\b/i, 'the cells that stop bleeding'],
  [/\bneutrophils?\b/i, 'white blood cells that go after bacteria'],
  [/\blymphocytes?\b|\blymphs\b/i, 'white blood cells, among them the ones against viruses'],
  [/\bmonocytes?\b/i, 'white blood cells that clean up after an infection'],
  [/\beosinophils?\b|\beos\b/i, 'white blood cells that go up with allergies'],
  [/\bbasophils?\b|\bbasos\b/i, 'the rarest of the white blood cells'],
  [/^(?:wbc|white\s+(?:blood\s+)?cells?|leu[kc]ocytes?)\b(?!\s+esterase)/i, 'the cells that fight infection'],
  [/\bferritin\b/i, 'how much iron the body has in store'],
  [/\btibc\b|iron[\s-]+binding/i, 'how much iron the blood could carry'],
  [/iron\s*%?\s*sat\w*|transferrin\s+sat\w*|%\s*sat\w*|\btsat\b/i, 'how much of what carries iron is in use'],
  [/\btransferrin\b/i, 'what carries iron in the blood'],
  [/\biron\b/i, 'the iron in the blood right now'],
  [/\bb-?12\b|cobalamin/i, 'a vitamin that nerves and blood need'],
  [/\bfolate\b|\bfolic\b/i, 'a vitamin that new cells need'],
  [/\bvitamin\s+d\b|\b25-?\s?(?:oh|hydroxy)/i, 'a vitamin that bones and muscles need'],
  [/\btsh\b|thyroid[\s-]+stimulating|thyrotropin/i, 'the signal that tells the thyroid how hard to work'],
  [/\btpo\b|peroxidase|thyroglobulin\s+a(?:nti)?b/i, 'antibodies against the thyroid'],
  [/\bt-?3\s+(?:resin\s+)?uptake/i, 'how much thyroid hormone its carriers could still take'],
  [/\bf?t4\b|thyroxine/i, 'the main hormone the thyroid makes'],
  [/(?<!reverse\s)(?:\bf?t3\b|triiodothyronine)/i, 'the thyroid hormone the body uses'],
  [/\bnon[\s-]*hdl/i, 'all the cholesterol except HDL'],
  [/\bvldl\b/i, 'the cholesterol that travels with fat'],
  [/\bldl\b/i, 'the cholesterol that can build up in arteries'],
  [/\bhdl\b/i, 'the cholesterol on its way out of the arteries'],
  [/\btriglycerides?\b|\btrigs?\b/i, 'the fat in the blood'],
  [/\bapo(?:lipoprotein)?\s*b\b/i, 'the particles that carry LDL cholesterol'],
  [/lipoprotein\s*\(?\s*a\s*\)?|\blp\s*\(a\)/i, 'a cholesterol particle that mostly runs in families'],
  [/\bcholesterol\b/i, 'all the cholesterol in the blood'],
  [/\be?gfr\b|glomerular|creatinine\s+clear/i, 'how well the kidneys filter'],
  [/\bcreatine\s+kinase|\bcpk?\b|^ck\b/i, 'an enzyme that leaks out of strained muscles'],
  [/\bcreatinine\b/i, 'waste from muscles that the kidneys clear'],
  [/\bbun\b|\burea\b/i, 'waste from protein that the kidneys clear'],
  [/\buric\b|\burate\b/i, 'waste that can settle in the joints'],
  [/\bglucose\b|blood\s+sugar/i, 'the sugar in the blood'],
  [/\binsulin\b(?!-?\s?like)/i, 'the hormone that brings blood sugar down'],
  [/\bsodium\b/i, 'the salt that keeps water in balance'],
  [/\bpotassium\b/i, 'a salt that the heart and muscles run on'],
  [/\bchloride\b/i, 'a salt that goes with sodium'],
  [/carbon\s+dioxide|\bco2\b|bicarbonate/i, 'what keeps the blood from turning acid'],
  [/\bcalcium\b/i, 'a mineral of bones, nerves and muscles'],
  [/\bmagnesium\b/i, 'a mineral of muscles and nerves'],
  [/alk(?:aline)?\.?\s+phos\w*|\balp\b/i, 'an enzyme of the liver and the bones'],
  [/\bphosph(?:orus|ate)\b/i, 'a mineral of the bones'],
  [/\balt\b|\bsgpt\b|alanine/i, 'an enzyme that leaks out of strained liver cells'],
  [/\bast\b|\bsgot\b|aspartate/i, 'an enzyme of the liver and the muscles'],
  [/\bggt\b|gamma[\s-]+glut/i, 'an enzyme of the liver and the bile ducts'],
  [/\bbilirubin\b/i, 'what is left of old red blood cells'],
  [/sex\s+hormone|\bshbg\b/i, 'what carries testosterone and estrogen in the blood'],
  [/\bglobulin\b/i, 'blood proteins, antibodies among them'],
  [/\balbumin\b/i, 'the main protein in the blood'],
  [/\btotal\s+protein\b|\bprotein,?\s+total\b/i, 'all the protein in the blood'],
  [/\bcrp\b|c-?\s?reactive/i, 'a sign of inflammation somewhere'],
  [/\btestosterone\b/i, 'a hormone of muscles, mood and sex drive'],
  [/\bestradiol\b|\boestradiol\b/i, 'the main form of estrogen'],
  [/\bprogesterone\b/i, 'a hormone of the cycle and of pregnancy'],
  [/\bfsh\b|\bfollicle/i, 'the signal to the ovaries or testes'],
  [/^lh\b|\bluteinizing/i, 'the signal that sets off ovulation, or testosterone'],
  [/\bprolactin\b/i, 'the hormone behind breast milk'],
  [/\bcortisol\b/i, 'the hormone of stress and of waking up'],
  [/\bpsa\b|prostate[\s-]+specific/i, 'a protein of the prostate'],
  [/\bhcg\b/i, 'the hormone of pregnancy'],
  [/\bd-?dimer\b/i, 'what is left when a clot breaks up'],
  [/\binr\b|prothrombin/i, 'how long the blood takes to clot'],
  [/\btroponin\b/i, 'a protein that leaks out of a strained heart'],
  [/\blipase\b|\bamylase\b/i, 'an enzyme of the pancreas'],
  [/\bldh\b|lactate\s+dehydrogenase/i, 'an enzyme found in most cells'],
  [/\bhomocysteine\b/i, 'something B vitamins keep down'],
  [/specific\s+gravity/i, 'how concentrated the urine is'],
  [/^ph\b/i, 'how acid it is'],
  [/\bzinc\b/i, 'a mineral for healing and defence'],
];

const NUM = String.raw`(?:\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:[.,]\d+)?)`;
/** "4,500" is four and a half thousand, and "4,5" is four and a half. */
const worth = (s: string): number => Number(/^\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(s) ? s.replaceAll(',', '') : s.replace(',', '.'));
const OPEN = String.raw`(?:<\s?or\s?=|>\s?or\s?=|<\s?=|>\s?=|[<>≤≥]|\b(?:up\s+to|under|below|less\s+than|at\s+least|above|over|greater\s+than|more\s+than)\b(?:\s+or\s+equal\s+to)?)`;
/** The numbers have to stand on their own, so that "19-9" of CA 19-9 and a day are none. */
const BETWEEN = new RegExp(String.raw`(?<![\w.,/<>=-])(${NUM})\s*(?:[-\u2010-\u2015]|\bto\b)\s*(${NUM})(?![\d]|[./-]\d|\s?(?:am|pm)\b)`, 'gi');
const ONE_END = new RegExp(String.raw`(${OPEN})\s*(${NUM})(?![\d]|[./-]\d)`, 'gi');
const SAID = /^(?:\(|\[)?\s*(HH?|LL?|A{1,2}|(?:critical(?:ly)?\s+)?(?:high|low)|abnormal|critical|\*{1,3}|[\u2191\u2193\u25b2\u25bc]|(?:above|below)\s+(?:the\s+)?(?:high|low|upper|lower|reference|normal)[a-z ]{0,24})(?![\w/%])\s*(?:\)|\])?/i;
const UNIT = /^\(?(%|\/\s?[a-z\u00b5\u03bc]{1,3}|(?:x\s?)?10\s?(?:\^|\*{1,2}|e|x)?\s?\(?\d{1,2}\)?\s?\/\s?[a-z\u00b5\u03bc]{1,3}|[a-z\u00b5\u03bc]{1,9}(?:\s?\/\s?(?:\d+(?:\.\d+)?\s?m?[2\u00b2]?|[a-z\u00b5\u03bc]{1,5}))+|fL|pg|g|mg|mL|mm|ratio|secs?|seconds|index|units?)(?![a-z])\)?/i;

const flagOf = (s: string): Test['side'] | null => {
  const m = SAID.exec(s);
  // One letter is a mark only as a capital: "a" and "l" are words and litres.
  if (!m || (/^[a-z]{1,2}$/.test(m[1]!))) return null;
  return /^h|high|above|upper|[\u2191\u25b2]/i.test(m[1]!) && !/below|low/i.test(m[1]!) ? 'above' : /^l|low|below|[\u2193\u25bc]/i.test(m[1]!) ? 'below' : 'not as expected';
};
/** Lines of a report that have numbers and a dash in them and are no result. */
const NO_TEST = /^(?:page|dob|d\.o\.b|date|age|sex(?!\s+hormone)|phone|tel|fax|collected|reported|received|printed|specimen|order|patient|account|acct|visit|time|height|weight|npi|clia|suite|po box|room|hours?|mon|tue|wed|thu|fri|sat|sun|normal|reference|standard|expected|optimal|desirable|borderline|near|very(?!\s+low\s+dens)|moderate|high(?![\s-]+(?:sens|dens))|low(?![\s-]+dens)|pre-?diabet\w*|diabet\w*|increased|decreased|deficien\w*|insufficien\w*|sufficien\w*|toxic\w*|for|if|the|in|a|an|note|adults?|children|males?|females?|men|women|pregnan\w*|non-?pregnan\w*|first|second|third|trimester|result|value|risk|goal|target)\b/i;

/** Tests that carry a number of their own. */
const NUMBERED = /\b(?:factor|type|alpha|beta|gamma|interleukin|il|igf|igg|subclass|class|fraction|number|no|hsv|hiv|hpv|omega|coenzyme|vitamin [bdk])$/i;

const entry = (name: string) => (/\bratio\b|\w\s*\/\s*\w/i.test(name) ? RATIOS : KNOWN).find(([re]) => re.test(name));
const listed = (name: string): string | undefined => entry(name)?.[1];

type Range = { from: number; to: number; say: string; lo?: number; hi?: number; /** The end itself is inside. */ in: boolean };
function rangesIn(line: string): Range[] {
  const two = [...line.matchAll(BETWEEN)].map((m) => ({ from: m.index, to: m.index + m[0].length, say: `${m[1]}\u2013${m[2]}`, lo: worth(m[1]!), hi: worth(m[2]!), in: true })).filter((r) => r.lo <= r.hi);
  const one = [...line.matchAll(ONE_END)].filter((m) => !two.some((r) => m.index < r.to && r.from < m.index + m[0].length)).map((m) => {
    const under = /<|\u2264|up|under|below|less/i.test(m[1]!), n = worth(m[2]!), at = /=|or|\u2264|\u2265|up|least/i.test(m[1]!);
    return { from: m.index, to: m.index + m[0].length, say: `${under ? (at ? 'up to ' : 'under ') : at ? 'at least ' : 'over '}${m[2]}`, ...(under ? { hi: n } : { lo: n }), in: at };
  });
  return [...two, ...one].sort((a, b) => a.from - b.from);
}

const VALUE = new RegExp(String.raw`(?<![\w.,/+-])([<>≤≥]=?\s?)?(${NUM})(?:\s?(HH?|LL?|\*{1,3}))?(?![\w,/-]|\.\d)`, 'g');
/** A cell of what was measured last time, with its day. */
const BEFORE = new RegExp(String.raw`(?:(?<![\w.])[<>]?\s?${NUM}\s+)?(?<![\w.,/-])(?:\d{1,2}([/.-])\d{1,2}\1\d{2,4}|\d{4}-\d{2}-\d{2})(?![\w/-]|[.,]\d)`, 'g');
/** All that may stand between a result and its range, beside a mark and a unit. */
const LINK = /^(?:[^\p{L}]|\b(?:ref(?:erence)?|normal|standard|expected|range|interval|limits?|values?|final|calc|[a-z]{1,2})\b)*$/iu;
const OUTCOME = String.raw`not\s+detected|detected|negative|positive|non[\s-]?reactive|reactive|none\s+seen|none|trace|normal|abnormal|small|moderate|large|[1-4]\+`;
const WORDS = new RegExp(String.raw`^(.{2,60}?)\s+(${OUTCOME})\s+(?:(?:A|H|Abnormal|High|\*{1,3})\s+)?((?:not\s+detected|negative|non[\s-]?reactive|none\s+seen|none|normal)(?:\s?/\s?trace)?)(?:\s+(?:A|H|Abnormal|High|\*{1,3}))?$`, 'i');

const nameOf = (s: string): string => s.replace(/[\s:;,.*\u2022|=([-]+$/, '').replace(/\s+0\d$/, '').replace(/^[\s*\u2022|)\].,;:-]+/, '').replace(/\s+/g, ' ').trim();
const isName = (s: string): boolean => /\p{L}{2}|^[A-Z]\d/u.test(s) && s.length <= 70 && s.split(' ').length <= 9 && !NO_TEST.test(s) && !/(?<!(?<!\p{L})\p{L})[.;!?]\s|\bwww\.|@/u.test(s);

/** What may stand before the name of a test on its line and belongs to it. Of anything else there, a name of somebody most
 * of the time, nothing is kept. */
const ITS_OWN = new Set('total free direct indirect serum plasma blood whole urine random spot fasting absolute abs relative mean average avg corpuscular cell cells red white calculated calc estimated est ionized ionised corrected adjusted bioavailable bioactive active high low very small dense large density sensitivity sensitive highly ultra hs us anti non intact unsaturated saturated latent binding capacity iron vitamin creatine protein hepatic conjugated unconjugated immature mature segmented segs band bands nucleated reticulated percent platelet platelets count cancer tumor complete metabolic comprehensive basic lipid lipids panel thyroid profile test tests studies study level levels function kidney liver renal cardiac bone specific morning evening hour hours min minutes post pre postprandial prandial challenge tolerance oxidized lipoprotein lipoproteins apolipoprotein apo acid alkaline amino transferase aminotransferase alanine aspartate gamma glutamyl glutamyltransferase carbon anion gap reverse human beta alpha chorionic gonadotropin follicle stimulating luteinizing sex hormone hormones binding dihydroxy hydroxy hydroxyvitamin methylmalonic rbc wbc cbc cmp bmp ua venous arterial capillary fraction isoenzyme isoenzymes electrolytes minerals vitamins inflammation diabetes hematology chemistry coagulation urinalysis immunology endocrinology differential diff auto automated manual the of in and with by ratio index result'.split(' '));
const itsOwn = (word: string): boolean => !!listed(word) || word.toLowerCase().split(/[^\p{L}\p{N}]+/u).every((w) => w.length < 2 || /\d/.test(w) || ITS_OWN.has(w));
/** "Imogen Ashdown Total cholesterol" is "Total cholesterol". `cut`: what was left out, and how often. */
function without(name: string, cut: Map<string, number>): string {
  const at = entry(name)?.[0].exec(name)?.index, lead = at ? [...name.slice(0, at).matchAll(/[\p{L}\p{N}'\u2019.]+/gu)] : [], k = lead.findLastIndex((w) => !itsOwn(w[0]));
  if (k < 0) return name;
  for (const w of lead.slice(0, k + 1)) if (!itsOwn(w[0])) cut.set(bare(w[0]), (cut.get(bare(w[0])) ?? 0) + 1);
  return nameOf(name.slice(lead[k]!.index + lead[k]![0].length).replace(/^['\u2019\s,.-]+/, ''));
}
const bare = (w: string): string => w.toLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');

/** The columns before the number, the units taken out. */
const A_UNIT = (s: string): boolean => (/[/%(]/.test(s) || /^(?:mg|g|fL|pg|mm|mL|sec)$/i.test(s)) && UNIT.exec(s)?.[0] === s;
const columns = (s: string): string[] => s.split(/\s{2,}|\t/).map(nameOf).filter((c) => /\p{L}/u.test(c) && !A_UNIT(c));
const A_NUMBER = new RegExp(String.raw`^[<>≤≥]?=?\s?${NUM}(?:\s?(?:HH?|LL?|\*{1,3}))?$`);
type Table = { wide: number; at: number };
/** In a table, which column has the names of the tests: a file can have the patient, the day and the kind of tube beside them. */
function tableIn(lines: string[]): Table | null {
  const rows = lines.slice(0, 600).flatMap((l) => {
    const all = tidy(l).split(/\s{2,}|\t/), from = all.findIndex((c) => /\p{L}/u.test(c)), to = all.findIndex((c, i) => i > from && c.length < 40 && (A_NUMBER.test(c.trim()) || ONLY_RANGE.test(c.trim())));
    return from < 0 || to < 0 ? [] : [columns(all.slice(from, to).join('  '))];
  }), wide = Math.max(0, ...rows.map((c) => c.length).filter((n, _, a) => a.filter((m) => m === n).length >= Math.max(3, a.length * 0.6)));
  if (wide < 2) return null;
  const hits = Array.from({ length: wide }, (_, c) => rows.filter((row) => row.length === wide && listed(row[c]!)).length), most = Math.max(...hits);
  return most > 1 ? { wide, at: hits.lastIndexOf(most) } : null;
}
/** The name of the test out of all that stands before its number. */
function nameIn(before: string, table: Table | null, cut: Map<string, number>): string {
  const whole = nameOf(before.replace(/\s*\)\s*$/, ')'));
  if (before.length > 160) return whole;
  const all = columns(before);
  if (table && all.length === table.wide) return without(all[table.at]!, cut);
  const is = listed(whole);
  if (all.length < 2) return without(whole, cut);
  // The fewest columns that are still the same test: "Iron" and "Saturation" can stand apart, and somebody's name beside them.
  if (is) for (let n = 1; n <= all.length; n++) for (let i = all.length - n; i >= 0; i--) if (listed(all.slice(i, i + n).join(' ')) === is) return without(all.slice(i, i + n).join(' '), cut);
  return all.findLast((c) => !itsOwn(c)) ?? whole;
}

const tidy = (raw: string): string => raw.replace(BEFORE, ' ').replace(/\{?(1\.73)[_ ]?(m)\s?\*?\^?([2\u00b2])\}?/g, '$1$2$3').replace(/\((?:calc(?:ulated)?|estimated)\)/gi, ' ').replace(/\s+$/, '');

/** One line of the report as a result, or null when it is none. */
function testIn(raw: string, table: Table | null, cut: Map<string, number>): Test | null {
  const line = tidy(raw);
  if (!/\d|negative|positive|detected|reactive/i.test(line)) return null;
  const ranges = rangesIn(line);
  VALUE.lastIndex = 0;
  // In a dozen numbers the result is met, or the line has none.
  for (let m, tried = 0; tried < 12 && (m = VALUE.exec(line)); tried++) {
    const at = m.index, end = at + m[0].length, before = line.slice(0, Math.min(at, ...ranges.filter((r) => r.to <= at).map((r) => r.from))), called = nameIn(before, table, cut);
    // "Glucose (mg/dL) 92" has its unit beside the name.
    const beside = /^(.+?)\s*[([]([^()[\]]{1,16})\)?$/.exec(called), in_ = beside && UNIT.exec(beside[2]!)?.[0] === beside[2] ? beside : null, name = in_ ? in_[1]! : called;
    // The range is the first one after the result, or stands before it. "<0.1" is itself no range of 0.1.
    const range = ranges.find((r) => r.from >= end) ?? ranges.find((r) => r.to <= at);
    if (ranges.some((r) => r !== range && r.from < end && at < r.to && !(m![1] && r.from >= at)) || (range && range.from < end && at < range.to)) continue;
    if (!name || !isName(name)) continue;
    let rest = line.slice(end).trimStart(), side = m[3] ? flagOf(m[3]) : flagOf(rest);
    if (!m[3] && side) rest = rest.replace(SAID, '').trimStart();
    const unit = UNIT.exec(rest)?.[1] ?? (range ? UNIT.exec(line.slice(range.to).replace(/^[\s)\]]+/, '').replace(SAID, '').trimStart())?.[1] : undefined) ?? in_?.[2] ?? before.split(/\s{2,}|\t/).map(nameOf).findLast((c) => A_UNIT(c))?.replace(/^\(|\)$/g, '') ?? '';
    // What follows has to be a mark, a unit, a range or another number: the 25 of "Vitamin D 25 Hydroxy" is no result.
    if (rest && !side && !/^[\d<>≤≥([\u2191\u2193|]/.test(rest) && !UNIT.test(rest) && !new RegExp(`^${OPEN}`, 'i').test(rest)) continue;
    // "01" beside a name is the footnote that says which laboratory did it.
    if (/^0\d$/.test(m[2]!) && /^[<>]?\d/.test(rest)) continue;
    // The 1 of "Growth factor 1 187" belongs to the name.
    if (/^\d{1,2}$/.test(m[2]!) && /^[<>]?\s?\d/.test(rest) && NUMBERED.test(name)) continue;
    if (!side) for (const r of [range ? line.slice(range.to).replace(/^[\s)\]]+/, '') : rest]) side = flagOf(r) ?? flagOf(r.replace(UNIT, '').trimStart());
    if (!range && !side) continue;
    // One range for men and one for women, or two of any kind: which one is meant is not for this program to pick.
    if (range && ranges.some((r) => r !== range && r.from >= end && r.say !== range.say)) return null;
    const is = listed(name);
    // A name, an age and a number of a patient can stand on one line too. What nobody here knows for a test has to have a unit or a mark.
    if (!is && !unit && !side) continue;
    // Between "Lab 12" and "Suite 4-12" stands an address.
    if (range && !LINK.test((range.from >= end ? line.slice(end, range.from) : line.slice(range.to, at)).trim().replace(SAID, '').trim().replace(UNIT, '').trim().replace(SAID, ''))) continue;
    // "CRP <5.0 <0.3": nobody measures less finely than the range asks, so the larger one is the range.
    if (range && m[1]?.trim() === '<' && range.hi !== undefined && range.lo === undefined && worth(m[2]!) > range.hi && range.from >= end) return testIn(`${name} ${line.slice(range.from, range.to)} ${unit} ${m[0]}`, null, cut);
    const v = worth(m[2]!), sign = m[1]?.trim().replace('=', '') ?? '', held = range && against(v, sign, range);
    // Where the numbers are inside and the laboratory marked it all the same, its mark is what counts, and not a side made up here.
    const known = /\burin|\bua\b/i.test(name) && !/creatinine|gravity/i.test(name) ? undefined : is, out = held ?? (side && (range ? 'not as expected' : side));
    return { name, value: `${sign}${m[2]}`, unit: unit.replace(/\s+/g, ''), range: range?.say ?? '', ...(out ? { side: out } : {}), ...(known ? { is: known } : {}), ...(range ? { at: placeOf(v, range) } : {}) };
  }
  const w = WORDS.exec(line.trim());
  if (!w) return null;
  const name = nameIn(w[1]!, table, cut), got = w[2]!.toLowerCase().replace(/[\s-]+/g, ' '), due = w[3]!.toLowerCase().replace(/[\s-]+/g, ' ');
  return isName(name) ? { name, value: w[2]!, unit: '', range: w[3]!, ...(due.split(/\s?\/\s?/).includes(got) || (due === 'none seen' && got === 'none') ? {} : { side: 'not as expected' as const }) } : null;
}
function against(v: number, sign: string, r: Range): 'above' | 'below' | undefined {
  // "<5" is anything under five: only when all of that is outside does it say so.
  const over = r.hi !== undefined && (sign.match(/[<≤]/) ? false : r.in ? v > r.hi || (!!sign && v === r.hi) : v >= r.hi);
  const under = r.lo !== undefined && (sign.match(/[>≥]/) ? false : r.in ? v < r.lo || (!!sign && v === r.lo) : v <= r.lo);
  return over ? 'above' : under ? 'below' : undefined;
}
/** On a line from 0 to 1 the range runs from a quarter to three quarters. What is far out stays on the line. */
function placeOf(v: number, r: Range): number {
  const p = r.lo !== undefined && r.hi !== undefined ? 0.25 + (r.hi > r.lo ? ((v - r.lo) / (r.hi - r.lo)) * 0.5 : v < r.lo ? -1 : v > r.hi ? 1 : 0.25)
    : r.hi !== undefined ? (r.hi > 0 ? (v / r.hi) * 0.75 : 0.9) : r.lo! > 0 ? (v / r.lo!) * 0.25 : 0.5;
  return Math.round(Math.max(0.02, Math.min(0.98, p)) * 100) / 100;
}

/** The cells of a line that came out of a table, apart. A table saved with commas has no space after them, and in it a comma
 * is the edge of a cell wherever it is not in quotes. */
const cells = (l: string): string => ((l.match(/[\t;|]/g)?.length ?? 0) > 1 ? l.replace(/[\t;|]+/g, '  ') : (l.replace(/"[^"]*"/g, 'x').match(/,(?!\s|\d{3}\b)/g)?.length ?? 0) > 1 ? l.replace(/"([^"]*)"|,/g, (_, q?: string) => (q === undefined ? '  ' : q)) : l).replace(/"/g, '');
const ONLY_RANGE = new RegExp(String.raw`^(?:(?:normal|reference|standard|expected|ref\.?)\s*(?:range|interval|value|limits)?s?)?\s*:?\s*[([]?\s*(?:${NUM}\s*(?:[-\u2010-\u2015]|to)\s*${NUM}|${OPEN}\s*${NUM})\s*[)\]]?\s*(?:[a-z%\u00b5\u03bc*^/.\d\u00b2 ]{0,24})$`, 'i');
const ONLY_VALUE = new RegExp(String.raw`^(?:(?:your\s+)?(?:value|result)s?\s*:?\s*)?[<>≤≥]?\s?${NUM}\s*(?:[a-z%\u00b5\u03bc*^/.\d\u00b2 ]{0,24})$`, 'i');
const ONLY_SAID = /^(?:HH?|LL?|A|high|low|abnormal|(?:above|below)\s[a-z ]{4,30}|normal|value|your value|results?|flag|units?)\s*:?$/i;

/** Apps of clinics put the name, the number and the range under each other. Those lines are put side by side. */
function sideBySide(lines: string[]): string[] {
  const out: string[] = [], range = (k: number) => ONLY_RANGE.test(lines[k] ?? ''), said = (k: number) => ONLY_SAID.test(lines[k] ?? ''), value = (k: number) => ONLY_VALUE.test(lines[k] ?? ''), word = (k: number) => /\p{L}{2}|[A-Z]\d/u.test(lines[k] ?? '') && !said(k) && !value(k) && !range(k);
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i]!;
    out.push(l);
    if (!range(i)) continue;
    // The number stands above its range, or, when the name does, under it.
    let v = value(i - 1) ? i - 1 : said(i - 1) && value(i - 2) ? i - 2 : -1, n = v - 1;
    if (v < 0 && word(i - 1) && !/^\W*[<>≤≥]/.test(l)) { n = i - 1; v = [i + 1, i + 2].find((k) => value(k)) ?? -1; if (v === i + 2 && !said(i + 1)) v = -1; }
    if (v < 0) continue;
    while (n >= 0 && n > i - 5 && !word(n)) n--;
    if (!word(n)) continue;
    const mark = (v < i ? [v + 1, i + 1] : [v + 1]).filter((k) => k !== i && said(k)).map((k) => flagOf(lines[k]!)).find(Boolean);
    out.push(`${lines[n]!}  ${lines[v]!.replace(/^(?:your\s+)?(?:value|result)s?\s*:?\s*/i, '')}  ${mark ? `${mark === 'above' ? 'High' : mark === 'below' ? 'Low' : 'Abnormal'}  ` : ''}${l.replace(/^(?:normal|reference|standard|expected|ref\.?)?\s*(?:range|interval|value|limits)?s?\s*:?\s*/i, '')}`);
  }
  return out;
}

const MOST = 200, LONGEST = 300;
/** The results in a text, or null when it is no lab report. */
export function labsIn(text: string): Labs | null {
  // Most texts say it at once: none of the usual tests is named in them.
  if (KNOWN.filter(([re]) => re.test(text)).length < 2) return null;
  const lines = text.split('\n').map((l) => l.trim()).filter((l) => l && l.length <= LONGEST).map(cells), tests: Test[] = [], met = new Set<string>();
  const rows = sideBySide(lines), table = tableIn(rows), cut = new Map<string, number>(), around: string[] = [];
  for (const l of rows) {
    const t = testIn(l, table, cut), key = t && `${t.name.toLowerCase()} ${t.value}`;
    if (!t) around.push(l);
    if (!t || met.has(key!)) continue;
    met.add(key!);
    tests.push(t);
    if (tests.length >= MOST) break;
  }
  const ranged = tests.filter((t) => t.range && /\d/.test(t.range));
  // Three results with a range, two of them tests we know, and most of them with a unit or a name we know: no price list is that.
  if (ranged.length < 3 || ranged.filter((t) => t.is).length < 2 || ranged.filter((t) => t.is || t.unit).length < ranged.length * 0.6) return null;
  return unnamed(tests, around.join('\n').slice(0, 40_000), cut);
}
/** "Patient Name  Zuzka Prochazkova", with a colon or without: nobody has to know the name to know it for one. */
const SAYS_WHO = /\b(?:patient|client|member|name)(?:['\u2019]s)?(?:[ \t]+name)?[ \t]*[:#]?[ \t]+((?:\p{Lu}[\p{L}'\u2019.-]*,?[ \t]{1,2}){0,3}\p{Lu}[\p{L}'\u2019.-]+)/giu;
/** Whoever is named in the lines around the results is named in no test: a name that stands in the rows as well goes out of them. */
function unnamed(tests: Test[], around: string, cut: Map<string, number>): Labs {
  const who = new Set([...[...cut].filter(([, n]) => n > 1).map(([w]) => w), ...[...around.matchAll(SAYS_WHO)].flatMap((m) => m[1]!.split(/[\s,]+/)).map(bare), ...findPrivate(around).filter((f) => f.kind === 'name' || f.kind === 'company').flatMap((f) => f.words.flatMap((w) => w.split(/[\s,]+/)).map(bare))].filter((w) => w.length > 1 && !itsOwn(w)));
  const own = tests.map((t) => ({ ...t, name: who.size && t.name.split(' ').some((w) => who.has(bare(w))) ? nameOf(t.name.split(' ').filter((w) => !who.has(bare(w))).join(' ')) : t.name })).filter((t) => /\p{L}/u.test(t.name));
  return { tests: own, out: own.filter((t) => t.side) };
}

/** "9 ng/mL, below 15–150", in one line. */
export const inOneLine = (t: Test): string => `${t.value}${t.unit ? `${t.unit === '%' ? '' : ' '}${t.unit}` : ''}${!t.side ? '' : t.side === 'not as expected' ? (/\d/.test(t.range) || !t.range ? `, marked by the laboratory${t.range && `, which has ${t.range}`}` : `, where the report expects ${t.range}`) : t.range ? `, ${t.side} ${t.range.replace(/^\D+/, '')}` : `, marked ${t.side === 'above' ? 'high' : 'low'} by the laboratory`}`;

export const LABS = 'Results from a lab report';
/** So many letters of it at the most, which is some 150 tests. What is outside the range goes first. */
const ROOM = 11_000;
/** All that ever leaves of a report: tests, numbers and ranges. Not whose they are, where they were taken nor when. */
export function labsText(l: Labs): string {
  let room = ROOM;
  const fitting = (lines: string[]): string => {
    let n = 0;
    while (n < lines.length && (room -= lines[n]!.length + 1) > 0) n++;
    return [...lines.slice(0, n), ...(n < lines.length ? [`- and ${lines.length - n} more`] : [])].join('\n');
  };
  const out = fitting(l.out.map((t) => `- ${t.name}: ${inOneLine(t)}`)), inside = fitting(l.tests.filter((t) => !t.side).map((t) => `- ${t.name}: ${inOneLine(t)}${t.range ? ` (${t.range})` : ''}`));
  return [
    `${LABS}, ${l.tests.length} in all, each held against the range printed beside it by a program. Nothing else of the report is here: no age, no sex, no medicines and no history, so say when one of them would change the answer. Nobody here has seen this person: say what is common and what to ask a doctor, and name no illness as if it were certain.`,
    out ? `Outside the range:\n${out}` : 'None is outside its range.',
    inside && `Inside the range:\n${inside}`,
  ].filter(Boolean).join('\n\n');
}
