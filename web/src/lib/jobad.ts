// A job somebody wants, held against their résumé before anybody else does it: which of the words it asks with are in the
// résumé and which aren't, and the years it wants against the years the dates add up to. Rules, run on the computer of
// whoever has both. There is no model in it and nothing is sent. It goes by words: it finds "scheduled" for "scheduling",
// and it can't know that a "wine list" is a "beverage program".

/** Where the job starts, under the words of the résumé. */
export const JOB = '\n\n=== The job it is for ===\n';
export type Ask = { /** The word, as the job writes it. */ word: string; /** The line it is asked in. */ line: string };
export type Job = {
  /** What the job asks with and the résumé doesn't say, the ones it says most often first. */ missing: Ask[];
  /** And what both of them say. */ both: string[];
  /** The fewest years it asks for, and its words for them. */ wants?: { years: number; words: string };
};

/** A résumé and the job under it, apart again. */
export function apart(text: string): { own: string; job?: string } {
  const at = text.indexOf(JOB);
  return at < 0 ? { own: text } : { own: text.slice(0, at), job: text.slice(at + JOB.length) };
}
/** The résumé with this job under it, in the place of one that was there. */
export const withJob = (text: string, job: string): string => `${apart(text).own.trimEnd()}${JOB}${job.trim()}`;

/** Parts of a job that ask for something, and parts that don't: what they pay, who they are, what the law makes them say. */
const ASKS = /^(?:(?:(?:key|main|core|your|the|minimum|basic|preferred|required|desired|essential|job|technical)\s+)*(?:requirements?|qualifications?|responsibilities|duties|skills?|experience|competenc(?:y|ies)|must[- ]haves?|nice[- ]to[- ]haves?|role|day to day)(?:\s*(?:&|and|\/|,)\s*[a-z]+(?: [a-z]+)?|\s+(?:required|needed|preferred|desired|include|overview|summary|for this (?:role|position|job)))*|(?:what you(?:\u2019|')?(?:ll)?(?: will)? (?:be )?(?:do|doing|need|bring|have)|what we(?:\u2019|')?(?:re)?(?: are)? looking for|who you are|about (?:you|the (?:role|job|position)))\b[^.!?,]{0,25}|you(?: will|(?:\u2019|')ll)? (?:have|bring|are|need))$/i;
const NOT = /^(?:our\s+|the\s+|company\s+)*(?:benefits?|perks?|compensation|pay|salary|what we offer|we offer|why (?:work|join)|about (?:us|the (?:company|team))|who we are|equal (?:employment )?opportunity|eeo|how to apply|to apply|location|schedule|hours|job type|additional information|physical demands)\b[^.!?]{0,40}$/i;
const LEGAL = /\bequal opportunity|\bwithout regard to|\breasonable accommodation|\bbackground check|\be-?verify\b|\bprotected (?:veteran|status|class)/i;

// Words every job is written with. What is left over is what this one asks for.
const PLAIN = new Set(`a an the and or of to in on at by for with from as is are was were be been being am it its this that these those there here their them they he she his her him you your yours we our ours us i me my who whom which what when where why how all any both each few more most other some such no nor not only own same so than too very can could will would shall should may might must do does did doing done have has had having if then else but while until about above across after again against along among around before behind below between beyond during except inside into near off onto out outside over past per since through throughout toward towards under up upon via within without also just even well etc e.g i.e eg ie
ability able accomplish according accountable achieve act active actively add additional advance advantage align appropriate apply applicant applicants application approach area areas assigned assist assure attention attitude available base based basis become believe benefit best better bonus bring build building business busy candidate candidates capable care career caring clear clearly closely collaborate collaborative combination come comfortable commit commitment committed common communicate communication company complete complex comply consistent consistently contribute contribution core create creating current daily date day days deadline deadlines dedicated deliver delivering demonstrate demonstrated dependable description desire desired detail detailed details determine develop developing different direct directly diverse drive driven duties duty dynamic eager early easily effective effectively efficient efficiently effort employee employees employer employment energetic energy engage engaged engaging enjoy ensure ensuring enthusiasm enthusiastic environment equal equivalent equally essential established every everyone exceed excellence excellent exceptional excited execute exercise exhibit existing expect expectation expectations expected experience experienced expertise fast field fill find first fit flexibility flexible focus focused follow following friendly full fully function functions general get give given go goal goals good great group grow growing growth hand handle hands hard help helping high highly hire hiring hold honest hour hours ideal ideally identify immediate immediately impact important improve improvement include included includes including independent independently individual individuals initiative input integrity interact interest interested internal interpersonal involve involved issue issues job jobs join keep key know knowledge lead leadership leading learn learning least level levels lift like living local long look looking love maintain maintaining major make making manage management manager managing many meet meeting member members mindset minimum month months motivated move multiple multitask multi-task need needed needs new nice necessary objectives offer office one ongoing open operate operation operational operations opportunities opportunity order organization organizational organized oriented outgoing overall overseeing oversee oversight owner ownership pace paced part participate passion passionate people perform performance performing person personal physical place plan plus point policies policy position positions positive possess possible practices preferred prepare present previous prior pride priorities prioritize proactive problem problem-solving problems procedures process processes professional professionalism professionally proficiency proficient program project projects promote proper properly proven provide provided providing quality qualification qualifications qualified quick quickly range ready real regular regularly related relationship relationships relevant reliable report reporting reports request require required requirement requirements requires resolve resource resources respect respond responsibilities responsibility responsible result results review right role roles run running seek seeking self self-motivated self-starter sense serve service set setting shift shifts show similar skill skilled skills small solid solution solutions solve solving someone specific staff stand standard standards start starting state stay strategic strategies strategy strong strongly succeed success successful successfully superior support supporting sure take talent task tasks team teams teamwork think thinking thrive time timely times today together tool tools top total track training tasks two type types understand understanding unique update use used user using value values variety various verbal view vision want way ways week weekend weekends weekly weeks welcome welcoming willing willingness win word work worked working workplace world write written year years yes send submit resume resumes résumé cover letter email deep end background lbs lb pounds pound contact certification certifications certified certificate director directors bachelor's master's preferably bring ideally plus proven ours hands-on
three four five six seven eight nine ten bachelor bachelors degree diploma school college university high-school ged`.split(/\s+/));
/** Two words that only say something next to each other. */
const PAIRS = ['food cost', 'labor cost', 'labour cost', 'wine list', 'customer service', 'guest service', 'project management', 'machine learning', 'computer science', 'data analysis', 'supply chain', 'social media', 'real estate', 'public speaking', 'health insurance', 'quality control', 'quality assurance', 'cash handling', 'food safety', 'profit and loss', 'accounts payable', 'accounts receivable', 'patient care', 'lesson plans', 'version control', 'user research', 'unit tests', 'code review', 'financial reporting', 'financial statements', 'forklift certified', 'driver\u2019s license', 'driver\'s license', 'point of sale'];
/** What is written in more than one way. */
const SAME: Record<string, string> = { 'p&l': 'profit and loss', pnl: 'profit and loss', pos: 'point of sale', labour: 'labor', 'labour cost': 'labor cost', js: 'javascript', ts: 'typescript', k8s: 'kubernetes', postgres: 'postgresql', 'driver\u2019s license': 'driver\'s license' };

/** A word without its ending, so that "scheduled", "schedules" and "scheduling" are one. */
export function stem(w: string): string {
  const s = SAME[w] ?? w;
  if (/[^a-z]/.test(s) || s.length < 5) return s.length > 3 && /[^s]s$|[a-z]e$/.test(s) ? s.slice(0, -1) : s;
  let t = s.replace(/(?:ies|ied|y)$/, 'i').replace(/(?:ational|ations?|ating|ated|ates?|ators?)$/, 'at');
  for (let n; (n = t.replace(/(?:ings?|ed|ers?|es|s|e)$/, '')) !== t && n.length >= (t === s ? 3 : 4); ) t = n;
  return t.replace(/([bdfgklmnprt])\1$/, '$1');
}
const WORD = /[A-Za-z][A-Za-z\d+#'\u2019]*(?:[&/.-][A-Za-z][A-Za-z\d+#]*)*/g;
type Said = { key: string; word: string };
/** What a line says, its pairs first and each of their words used up by them. */
function said(line: string): Said[] {
  let rest = ` ${line.replace(/\S+@\S+|\bhttps?:\S+|\bwww\.\S+|\b[\w-]+\.(?:com|org|net|io|co)\b\S*/g, ' ')} `;
  const out: Said[] = [];
  for (const p of PAIRS) {
    const m = new RegExp(`(?<![A-Za-z])${p.replace(/ /g, '[\\s-]+')}s?(?![A-Za-z])`, 'i').exec(rest);
    if (m) { out.push({ key: SAME[p] ?? p, word: m[0] }); rest = rest.replace(m[0], ' \u00b7 '); }
  }
  for (const m of rest.matchAll(WORD)) {
    if (/['\u2019](?:re|ll|ve|d|m)$|n['\u2019]t$/i.test(m[0])) continue;
    const whole = m[0].replace(/['\u2019]s$/, '').replace(/[.'\u2019-]+$/, '');
    // "and/or", "front-of-house": one that isn't known as a whole is as good as its parts.
    for (const w of SAME[whole.toLowerCase()] || !/[/-]/.test(whole) ? [whole] : whole.split(/[/-]/)) {
      const low = w.toLowerCase();
      if (low.length < 2 || PLAIN.has(low) || PLAIN.has(low.replace(/s$/, '')) || (low.length === 2 && w !== w.toUpperCase())) continue;
      out.push({ key: stem(low), word: w });
    }
  }
  return out;
}

const COUNT = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen'];
const YEARS = new RegExp(`\\b(?:(\\d{1,2})|(${COUNT.join('|')}))(?:\\s*\\(\\d+\\))?(?:\\s*\\+|\\s+or more)?(?:\\s*(?:-|\u2013|to)\\s*\\d{1,2}\\+?)?\\s*\\+?\\s*(?:years?|yrs?)\\b(?!\\s+(?:old|ago|of age))`, 'i');

/** The lines of a job that ask for something: what stands under its own headings for that, or all of it when it has none. */
export function linesOf(job: string): string[] {
  const lines = job.split(/\r?\n/).map((l) => l.replace(/^[\s\u2022\u00b7\u25aa\u25cf\u25e6*\u2013\u2014-]+/, '').replace(/\s+/g, ' ').trim()), out: string[] = [], bared = (l: string) => l.replace(/[:\s]+$/, ''), asks = (l: string) => bared(l).length <= 70 && ASKS.test(bared(l));
  let on = !lines.some(asks);
  for (const l of lines) {
    const bare = bared(l);
    if (bare.length <= 70 && NOT.test(bare)) { on = false; continue; }
    if (asks(l)) { on = true; continue; }
    if (on && l.length > 2 && !LEGAL.test(l)) out.push(...(l.length > 220 ? l.split(/(?<=[.;!?])\s+/) : [l]));
  }
  return out;
}

/** What a posting says and a letter doesn't. Two of them are enough. */
const SIGNS = [/\bexperience\b/i, /\brequire(?:d|ments?)\b/i, /\bresponsib/i, /\bqualif/i, /\bhiring\b/i, /\b(?:salary|per hour|hourly|compensation|benefits)\b/i, /\b(?:apply|applicants?|candidates?)\b/i, /\b(?:full|part)[- ]time\b/i, /\b(?:position|role|job)\b/i, /\bskills?\b/i, /\byears?\b/i, /\byou(?:\u2019|')?(?:ll| will) /i, /\blooking for\b/i];

/** What this job asks for, held against the words of a résumé. `names` are who it is with: no résumé has to say those. Null where it isn't one. */
export function jobIn(job: string, own: string, names: readonly string[] = []): Job | null {
  if (SIGNS.filter((x) => x.test(job)).length < 2) return null;
  const lines = linesOf(job), has = new Set(own.split(/\r?\n/).flatMap((l) => said(l).flatMap((s) => [s.key, ...s.key.split(' ').map(stem)]))), firm = new Set(names.flatMap((n) => said(n).map((s) => s.key)));
  const seen = new Map<string, Ask & { times: number; big: boolean; at: number }>();
  for (const line of lines) for (const s of said(line)) {
    if (firm.has(s.key)) continue;
    const big = /[A-Z&+#]/.test(s.word.slice(1)) || (/^[A-Z]/.test(s.word) && !line.startsWith(s.word)), one = seen.get(s.key);
    if (one) { one.times += 1; one.big ||= big; } else seen.set(s.key, { word: s.word, line, times: 1, big, at: seen.size });
  }
  if (seen.size < 5) return null;
  const all = [...seen.entries()], missing = all.filter(([k]) => !has.has(k) && !(k.includes(' ') && k.split(' ').every((w) => has.has(stem(w))))).sort(([, a], [, b]) => b.times + (b.big ? 2 : 0) - a.times - (a.big ? 2 : 0) || a.at - b.at), gone = new Set(missing.map(([k]) => k));
  const y = job.split(/\r?\n|(?<=[.;!?])\s+/).flatMap((l) => { const m = YEARS.exec(l); return m && /experience|background|\b(?:in|as) an?\b|manag|work/i.test(l) && !/\b(?:our|family|founded|since|been)\b/i.test(l.slice(0, m.index)) ? [{ years: m[1] ? Number(m[1]) : COUNT.indexOf(m[2]!.toLowerCase()) + 1, words: m[0].trim() }] : []; }).sort((a, b) => b.years - a.years)[0];
  return { missing: missing.map(([, { word, line }]) => ({ word, line })), both: all.filter(([k]) => !gone.has(k)).map(([, a]) => a.word), ...(y && y.years > 0 ? { wants: y } : {}) };
}

/** What is missing, under the line of the job that asks for it. */
export function byLine(j: Job): { line: string; words: string[] }[] {
  const out = new Map<string, string[]>();
  for (const m of j.missing) out.set(m.line, [...(out.get(m.line) ?? []), m.word]);
  return [...out].map(([line, words]) => ({ line, words }));
}
/** Who the job is with, by the ways a posting says it. Somebody looking for work may not want that known either. */
export function firmOf(job: string): string[] {
  const NAME = "([\\p{Lu}][\\p{L}\\d&'\u2019.]*(?:(?: (?:and|of|the|&))? [\\p{Lu}\\d][\\p{L}\\d&'\u2019.]*){0,4})", out = new Set<string>();
  const ways = [`^About (?!Us\\b|You\\b|The\\b|This\\b|Our\\b)${NAME}:?$`, `^${NAME}, [\\p{Lu}][\\p{L}. ]+, [A-Z]{2}(?: \\d{5})?$`, `(?:^|[.!?] )(?:At|Join) (?!Our\\b|Us\\b|The\\b)${NAME}[,.! ]`, `(?:^|[.!?] )(?!We\\b|This\\b|It\\b|Our\\b|The\\b|There\\b|Here\\b|Who\\b|What\\b)${NAME} is (?:an? |the |hiring|looking|seeking|proud|committed|one of)`, `^(?:Company|Employer): ?${NAME}$`];
  for (const line of job.split(/\r?\n/)) for (const w of ways) { const m = new RegExp(w, 'u').exec(line.trim()); if (m && m[1]!.length > 2 && m[1]!.split(' ').some((x) => !PLAIN.has(x.toLowerCase()))) out.add(m[1]!.replace(/[.'\u2019]+$/, '')); }
  return [...out];
}

/** The same in the words that go to the computer that answers, which is told what was counted and what wasn't. */
export function jobText(j: Job, worked: string): string {
  const out: string[] = [];
  if (j.wants) out.push(`- The job asks for \u201c${j.wants.words}\u201d. The jobs in the r\u00e9sum\u00e9 add up to ${worked}.`);
  if (j.missing.length) out.push(`- Words the job asks with that the r\u00e9sum\u00e9 doesn\u2019t have: ${j.missing.slice(0, 12).map((m) => m.word).join(', ')}.`);
  if (j.both.length) out.push(`- Words in both: ${j.both.slice(0, 12).join(', ')}.`);
  return out.join('\n');
}
