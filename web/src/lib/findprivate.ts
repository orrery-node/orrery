// Finds what a person would black out before handing a page to a stranger: names, addresses, numbers that lead to somebody,
// passwords. Rules and lists, run on this computer in a few milliseconds; there is no model in it and nothing is sent
// anywhere. It misses names it does not know, so the page shows what is left before anything goes.
import { besides } from './charges.ts';
import { FIRST, LAST, MAYBE, NOBODY, RARELY } from './names.ts';
import { addressed, KIN, sendersIn } from './chat.ts';
import { pieces, standIns, staying, type Found, type Hidden, type Kind } from './veil.ts';
import { called, walletKeysIn } from './walletkey.ts';

const luhn = (s: string): boolean => [...s].reverse().reduce((n, c, i) => { const d = +c * (i % 2 ? 2 : 1); return n + (d > 9 ? d - 9 : d); }, 0) % 10 === 0;
/** The check an IBAN carries inside it. */
const iban = (s: string): boolean => {
  const t = s.replace(/\s/g, '');
  if (t.length < 15 || t.length > 34) return false;
  let r = 0;
  for (const c of [...t.slice(4), ...t.slice(0, 4)]) r = Number(`${r}${parseInt(c, 36)}`) % 97;
  return r === 1;
};
const digits = (s: string): string => s.replace(/\D/g, '');
const MONTH = '(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\\.?';
const DATE = `(?:\\d{1,4}[./-]\\d{1,2}[./-]\\d{1,4}|${MONTH}\\s+\\d{1,2}(?:st|nd|rd|th)?,?\\s+\\d{4}|\\d{1,2}(?:st|nd|rd|th)?\\s+${MONTH},?\\s+\\d{4})`;
const WAY = '(?:street|st|avenue|ave|road|rd|lane|ln|drive|dr|boulevard|blvd|court|ct|way|place|pl|terrace|ter|circle|cir|parkway|pkwy|highway|hwy|square|sq|close|crescent|row|walk)';

/** How a letter in German, French, Spanish, Italian, Portuguese or Dutch says that a number leads to somebody. */
const THEIR_NUMBER = /(?<!\p{L})(?:(?:kunden|vertrags|versicherungs|versicherten|versichertens|mitglieds|konto|rechnungs|steuer|steuer-?identifikations|personal|patienten|vorgangs|referenz|mandats|buchungs|z\u00e4hler|auftrags|bestell|ausweis|sozialversicherungs|klant|polis|contract|factuur|lid)[- ]?(?:nummer|nr|id|zeichen)|aktenzeichen|gesch\u00e4ftszeichen|(?:n[\u00b0\u00ba]|n[ro]?\.\s?[\u00b0\u00ba]?|num[e\u00e9]ro|n\u00famero)\s*(?:(?:de\s+(?:la\s+)?|di\s+|del\s+|do\s+|da\s+)|d['\u2019])?(?:client[e]?|contrat[o]?|contratto|compte|cuenta|conta|conto|dossier|expediente|pratica|facture|factura|fattura|p[\u00f3o]liza|polizza|police|adh\u00e9rent|socio|s\u00e9curit\u00e9 sociale|seguridad social|commande|pedido|ordine|r\u00e9f\u00e9rence|referencia|riferimento)|codice (?:fiscale|cliente)|(?:contrat|contrato|contratto|expediente|dossier|p[\u00f3o]liza)\s+n(?:[\u00b0\u00ba]|\.\s?[\u00b0\u00ba]?))\.?\s*[:#]?\s*([A-Z]{0,6}[ /-]?\d[\dA-Z]{0,30}(?:[ ./-]\d[\dA-Z]{0,30}){0,7}(?:-[A-Z]{1,2}(?!\p{L}))?)(?![\p{L}\p{N}]|[.,]\d)/giu;
/** The number a state gives somebody. "nie" is also German for never, so that one only counts in capitals. */
const STATE_NUMBER = /(?<!\p{L})(?:N\.?I\.?[EF]|D\.?N\.?I|CPF|BSN|nif|dni|cpf|bsn)\.?\s*[:#]?\s*([A-Za-z]?[ -]?\d[\dA-Za-z]{0,30}(?:[ ./-]\d[\dA-Za-z]{0,30}){0,4}(?:-[A-Za-z])?)(?![\p{L}\p{N}]|[.,]\d)/gu;
/** A postcode and a town under a street, as most of Europe writes them. */
const TOWN = String.raw`(?:,?[^\S\n]*\n?[^\S\n]*(?:[A-Z]{1,2}-)?\d{4,5}(?: [A-Z]{2})? \p{Lu}[\p{L}'\u2019-]{1,30}(?: (?:am|an der|aan|sur|sous|de|del|di|la|le) \p{Lu}[\p{L}'\u2019-]{1,30}| \p{Lu}[\p{L}'\u2019-]{1,30})?)?`;
/** "Ahornweg 7", with the number behind. "Spring 2027" ends like a street in German and is none. */
const STREET = new RegExp(String.raw`(?<![\p{L}\p{N}])(?:\p{Lu}[\p{L}-]{0,40}(?:stra(?:\u00df|ss)e|str\.|weg|platz|allee|gasse|damm|ufer|chaussee|straat|laan|gracht|gatan|v\u00e4gen|vej)|\p{Lu}[\p{L}.-]{1,30}(?: \p{Lu}[\p{L}.-]{1,30})? (?:Stra(?:\u00df|ss)e|Str\.|Weg|Platz|Allee|Gasse|Damm|Ufer)) \d{1,4}(?: ?[a-z](?!\p{L}))?(?:[-/]\d{1,4})?(?![\d.,]\d|\p{L})${TOWN}`, 'gu');
/** "12 rue des Tilleuls", with the number in front. */
const RUE = new RegExp(String.raw`(?<![\p{L}\p{N}.,])\d{1,4}(?: ?(?:bis|ter)| ?[A-Za-z](?= |,))?,? (?:rue|avenue|av\.|boulevard|bd|place|impasse|chemin|all\u00e9e|quai|route|cours|passage)(?: (?:de la|de|du|des))?(?: de)?(?: l['\u2019]| d['\u2019]| )\p{Lu}[\p{L}'\u2019-]{1,30}(?: (?:de|du|des|la|le|et) \p{Lu}[\p{L}'\u2019-]{1,30}| \p{Lu}[\p{L}'\u2019-]{1,30}){0,3}${TOWN}`, 'gu');
/** "Calle Mayor 21": the kind of street first, and the number at the end of the line or before a comma. */
const CALLE = new RegExp(String.raw`(?<![\p{L}\p{N}])((?:Calle|C/|Avenida|Avda\.|Plaza|Paseo|Carrer|Via|Viale|Piazza|Corso|Vicolo|Rua|Pra\u00e7a|Travessa) ?(?:(?:de|del|della|dei|delle|do|da|dos|das|la|las|los|el) ){0,2}\p{Lu}[\p{L}'\u2019.-]{1,30}(?: (?:(?:de|del|della|do|da|e|y) )?\p{Lu}[\p{L}'\u2019.-]{1,30}){0,3},? (?:n\.?[\u00ba\u00b0o]\.? ?)?\d{1,4}(?:[/-]?[A-Za-z](?!\p{L}))?(?=[^\S\n]*(?:\n|$|,))${TOWN})`, 'gu');

type Rule = { kind: Kind; re: RegExp; /** Which bracket of the expression is the thing itself; all of it when left out. */ at?: number; is?: (s: string) => boolean };
/** In the order they are looked for: what one of them takes, the ones after it do not see. */
const RULES: Rule[] = [
  { kind: 'key', re: /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g },
  { kind: 'key', re: /\b(?:(?:sk|pk|rk)[-_](?:live|test|proj|ant|or)?[-_]?[A-Za-z0-9_-]{16,}|AKIA[0-9A-Z]{16}|gh[pousr]_[A-Za-z0-9]{30,}|github_pat_\w{20,}|xox[baprs]-[A-Za-z0-9-]{10,}|eyJ[\w-]{10,}\.[\w-]{10,}\.[\w-]{10,})/g },
  { kind: 'key', re: /\b(?:password|passwd|passcode|pwd|pin(?: code)?|secret|api[_ -]?key|access[_ -]?token|auth[_ -]?token)["']?\s*(?:is\s*:?|[:=])\s*["']?([^\s"',;<>\u2018\u2019\u201c\u201d`{}]{4,})/gi, at: 1, is: (s) => /[\d\W_]/.test(s) },
  { kind: 'email', re: /(?<![\p{L}\p{N}._%+-])[\p{L}\p{N}._%+-]{1,64}@[\p{L}\p{N}-]{1,63}(?:\.[\p{L}\p{N}-]{1,63}){0,6}\.\p{L}{2,24}/gu },
  { kind: 'wallet', re: /\b0x[a-fA-F0-9]{40}\b/g },
  { kind: 'wallet', re: /\b[1-9A-HJ-NP-Za-km-z]{32,44}\b/g, is: (s) => /\d/.test(s) && /[A-Z]/.test(s) && /[a-z]/.test(s) },
  { kind: 'number', re: /\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){2,7}(?: ?[A-Z0-9]{1,4})?\b/g, is: iban },
  { kind: 'card', re: /(?<![\d.,-])\d(?:[ -]?\d){12,18}(?![\d-]|[.,]\d)/g, is: (s) => luhn(digits(s)) },
  { kind: 'number', re: /(?<![\d-])\d{3}-\d{2}-\d{4}(?![\d-])/g },
  { kind: 'date', re: new RegExp(`\\b(?:date of birth|birth ?date|d\\.?o\\.?b\\.?|born(?: on)?)\\s*:?\\s*(${DATE})`, 'gi'), at: 1 },
  { kind: 'date', re: new RegExp(`(?<!\\p{L})(?:geboren(?: am| op)?|geb\\.(?: am)?|geburtsdatum|n\u00e9(?:e|\\(e\\))? le|date de naissance|nacid[oa] el|fecha de nacimiento|nat[oa] il|data di nascita|nascid[oa] em|data de nascimento|geboortedatum)\\s*:?\\s*(${DATE}|\\d{1,2}(?:\\.|er)?\\s+(?:de\\s+)?\\p{L}{3,10}\\.?\\s+(?:de\\s+)?\\d{4})`, 'giu'), at: 1 },
  { kind: 'number', re: THEIR_NUMBER, at: 1, is: (s) => digits(s).length > 3 },
  { kind: 'number', re: STATE_NUMBER, at: 1, is: (s) => digits(s).length > 6 },
  { kind: 'number', re: /\b(?:account|acct|routing|sort code|policy|member(?:ship)?|patient|medical record|mrn|case|claim|passport|licen[cs]e|employee|customer|client|reference|ref|invoice|loan|tax|ssn|ein|nino|vin|iban|booking|confirmation|order|tracking|card)(?:\s*(?:number|no|num|id|code))?\.?\s*(?:is\s*)?[:#]?\s*#?\s*([A-Z]{0,4}[ -]?\d[A-Z0-9]*(?:[ -]\d[A-Z0-9]*){0,5})(?![\p{L}\p{N}]|[.,]\d)/giu, at: 1, is: (s) => digits(s).length >= 5 },
  // 415-555-0134 is one whatever stands behind it, an amount too.
  { kind: 'phone', re: /(?<![\p{L}\p{N}.$\u20ac\u00a3#/-])(?:\+?1[ .-])?(?:\(\d{3}\)[ .-]?|\d{3}[.-])\d{3}[.-]\d{4}(?![\d-]|[.,]\d)/gu },
  { kind: 'phone', re: /(?<![\p{L}\p{N}.$€£#/-])(?<!\d,)(?:\+\d{1,3}[ .-]?)?(?:\(\d{2,4}\)[ .-]?)?\d{2,6}(?:[ .-]\d{2,6}){1,4}(?![\p{L}\p{N}/%-]|[.,]\d)/gu, is: (s) => { const n = digits(s).length; return /^[+(]/.test(s) ? n >= 8 && n <= 15 : /^(?:1[ .-])?\d{3}([ .-])\d{3}\1\d{4}$/.test(s) || (/^0[1-9]/.test(s) && n > 8 && n < 12 && !/^\d\d[.-]\d\d[.-]\d{4}/.test(s)); } },
  { kind: 'phone', re: /(?<!\d)\+\d{8,15}(?!\d)/g },
  { kind: 'phone', re: /\b(?:tel|fon|telefon|telefax|fax|mobil|handy|t[\u00e9e]l[\u00e9e]phone|tel[\u00e9e]fono|telefoon|mobiel|m[\u00f3o]vil)\b\.?(?: ?(?:nr|n[\u00b0\u00ba])\.?)?\s*:?\s*(\(?\d{2,5}\)?\s?[/ .-]\s?\d[\d .-]{3,12}\d)(?!\d)/gi, at: 1 },
  { kind: 'phone', re: /\b(?:phone|tel|telephone|call|cell|mobile|fax|text)(?: me)?(?: at| on)?\.?\s*:?\s*(\d{3}[ .-]?\d{4,8})(?!\d)/gi, at: 1 },
  { kind: 'ip', re: /(?<![\d.])(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)(?!\d|\.\d)/g, is: (s) => !/^(?:127\.|0\.|255\.|10\.0\.0\.0)/.test(s) },
  { kind: 'address', re: STREET },
  { kind: 'address', re: RUE },
  { kind: 'address', re: CALLE, at: 1 },
  { kind: 'address', re: new RegExp(`(?<![\\p{N}$€£.,])\\d{1,5}[A-Za-z]? (?:[NSEW]\\.? )?(?:\\p{Lu}[\\p{L}'’.-]{0,30} |\\d{1,3}(?:st|nd|rd|th) ){1,4}(?:${WAY.slice(3, -1).split('|').flatMap((w) => [w[0].toUpperCase() + w.slice(1), w.toUpperCase()]).join('|')})\\b\\.?(?:,?\\s*(?:Apartment|Apt|Unit|Suite|Ste|Floor|Fl|#)\\.?\\s*#?[\\w-]{1,6})?`, 'gu') },
  { kind: 'address', re: /\b\p{Lu}[\p{L}'’.-]{1,30}(?: \p{Lu}[\p{L}'’.-]{1,30}){0,2},? [A-Z]{2} \d{5}(?:-\d{4})?\b/gu },
  { kind: 'address', re: /\b[A-Z]{1,2}\d[A-Z\d]? \d[A-Z]{2}\b/g },
];

const FIRM = list('inc llc ltd limited gmbh corp corporation co company plc llp lp ag sa bv oy ab clinic hospital bank university college school properties realty partners group holdings associates insurance labs studios mbh kg ug sarl sas srl nv oyj kft');
const TITLE = list('mr mrs ms miss mx dr prof professor judge herr herrn frau mme monsieur madame mademoiselle mlle se\u00f1or se\u00f1ora srta sra senhor senhora signor signora dhr mevr mevrouw meneer');
/** Those of them that are written small in the middle of a sentence. */
const POLITE = list('monsieur madame mademoiselle se\u00f1or se\u00f1ora senhor senhora signor signora mevrouw meneer');
/** Family names that come first where they come from. */
const EAST = list('nguyen tran pham kim choi jung kang chung wang zhang liu chen huang zhao zhou zhu');
const MONTHS = list('jan feb mar apr april may jun june jul july aug august sep sept oct nov dec');
const HELLO = list('dear hi hello hey thanks cheers'), BYE = list('regards sincerely yours truly best love');
/** How a letter begins in other languages, with a capital. "Liebe Kollegen" is nobody by name. */
const HALLO = list('liebe lieber hallo cher ch\u00e8re bonjour querido querida estimado estimada hola caro cara ciao beste geachte k\u00e6re k\u00e4ra hej ol\u00e1'), ALL_OF_US = list('kollegen kolleginnen kollege kollegin kunden kundin kunde kundinnen eltern freunde freunde mieter mieterin mieterinnen mitglieder mitglied nachbarn familie g\u00e4ste leser leserinnen damen herren patientin patient patienten versicherte versicherter cliente clienta clientes client cliente familia se\u00f1ores amigos amigo equipo vecinos vecino colleghi collega colegas tutti todos alle');
/** The line above the name at the end of one. */
const GREETING = /(?<!\p{L})(?:gr(?:\u00fc|ue)(?:\u00df|ss)en?|hochachtungsvoll|cordialement|salutations(?: distingu\u00e9es| les meilleures| cordiales)?|atentamente|saludos?(?: cordiales)?|saluti|groet(?:en)?|atenciosamente|cumprimentos|h\u00e4lsning(?:ar)?|hilsen|powa\u017caniem|pozdravem)[^\S\n]*[,.!]?$/iu;
/** Whether the line above this place says goodbye. Somebody may sign for somebody else, "i. A." in German. */
function signedAt(text: string, at: number): boolean {
  const above = text.slice(Math.max(0, at - 90), at).replace(/(?:i\. ?[AV]\.|gez\.|p\. ?[ao]\.)[^\S\n]*$/, ''), line = above.trimEnd();
  return above.slice(line.length).includes('\n') && GREETING.test(line.slice(line.lastIndexOf('\n') + 1));
}
/** What a form in one of them calls the person on that line. */
const THEIR_LABEL = /(?:^|\n|[;|])[^\S\n]*(?:(?:name|vorname|nachname|(?:ver)?mieter(?:in)?|versicherter?|patient(?:in)?|kontoinhaber(?:in)?|kunde|kundin|empf\u00e4nger(?:in)?|absender(?:in)?|ansprechpartner(?:in)?|arbeitnehmer(?:in)?|sachbearbeiter(?:in)?|nom|pr\u00e9nom|locataire|bailleur|titulaire|destinataire|salari\u00e9e?|nombre|apellidos?|titular|inquilin[oa]|arrendatari[oa]|arrendadora?|destinatari[oa]|trabajador|trabajadora|cognome|nome|intestatari[oa]|conduttore|locatore|naam|(?:ver)?huurder|namn|navn)(?: (?:und|et|y|e|en) \p{L}+)?)[^\S\n]*:[^\S\n]*$/iu;
const JOIN = list('de del della da dos di du van von der den la le bin ibn al el ter ten st mc mac');
/** Words that stand in no firm's name: "INCLUDING BUT NOT LIMITED TO". */
const PLAIN = list('a an any as at but by for from if in including is it its no not on or that the this to with without');
const SAINT = list('san santa st saint los las new north south east west fort port mount lake');
const THE = list('the a an any each every all such this that these those no our your their its his her my'), MONTHLY = list('april may june august summer autumn major king justice claude');
/** "Name: ..." and whatever a form calls the person on that line. */
const LABEL = /(?:^|[\n(;•|])[^\S\n]*(?:[\w ]{0,20}\b)?(?:name|patient|tenant|landlord|lessee|lessor|employee|employer|client|customer|borrower|lender|guarantor|buyer|seller|applicant|insured|policy ?holder|account ?holder|card ?holder|beneficiary|contact|attn|attention|from|to|cc|signed|signature|by|author|manager|doctor|physician|supervisor|spouse|father|mother|witness|member|payee|passenger|recipient|subscriber|resident|occupant|student)\s*:\s*$/i;

/** Before the name of somebody money was sent to, as a bank writes it: "ZELLE PAYMENT TO", "VENMO *". */
const PAID_TO = /\b(?:(?:zelle|venmo|cash ?app|popmoney|wire|standing order|faster payments?|e-?transfer)\b[^\n",;|]{0,30}?\b(?:to|from)\s+|(?:venmo|cash ?app)\s?\*\s?)$/i;

/** Before the full name of somebody in a sentence, where no colon stands: "Membership of", "issued to", "on behalf of". */
const NAMED = /\b(?:(?:membership|signature|estate|employment|guardian|daughter|son|wife|husband) of|(?:issued|addressed|payable|registered|granted|billed|made out|lent|rented|leased) to|(?:signed|witnessed|represented) by|prepared for|on behalf of)[ \n]$/i;

/** What a contract calls somebody right after the name, as in: Zuzana Prochazkova ("Tenant"). Of two people, "and" stands between. */
const PARTY = new RegExp(String.raw`^(?:,? (?:and|&) \p{Lu}[\p{L}'\u2019.-]+(?: \p{Lu}[\p{L}'\u2019.-]*){1,3}){0,2},?\s{0,2}\((?:(?:hereinafter|hereafter|collectively|together|jointly|each),? )?(?:the |a |an )?["\u201c'\u2018](?:[Tt]he )?(?:${'tenant lessee renter resident occupant landlord lessor employee worker contractor consultant freelancer client customer buyer purchaser seller borrower lender guarantor licensee licensor owner member artist author performer patient insured'.split(' ').map((w) => `[${w[0]!.toUpperCase()}${w[0]}]${w.slice(1)}`).join('|')})s?["\u201d'\u2019]`, 'u');

function list(s: string): Set<string> { return new Set(s.split(' ')); }
type Word = { s: string; low: string; at: number; end: number; cap: boolean; all: boolean; initial: boolean };
const wordsOf = (text: string): Word[] => [...text.matchAll(/\p{L}[\p{L}\p{M}'’-]*\.?/gu)].map((m) => {
  const dot = m[0].endsWith('.'), bare = dot ? m[0].slice(0, -1) : m[0], possessive = /['’]s$/i.exec(bare), s = (possessive ? bare.slice(0, -2) : bare).replace(/['’-]+$/, '');
  const initial = /^\p{Lu}$/u.test(s);
  return { s, low: s.toLowerCase().replace(/’/g, "'"), at: m.index, end: m.index + (initial && dot ? s.length + 1 : s.length), cap: /^\p{Lu}/u.test(s) && s.length > 1, all: s.length > 1 && s === s.toLocaleUpperCase('en-US') && /\p{Lu}/u.test(s), initial };
});
const parts = (low: string): string[] => low.split('-');
const isFirst = (w: Word) => FIRST.has(w.low) || parts(w.low).some((p) => FIRST.has(p) && p.length > 2);
const isLast = (w: Word) => LAST.has(w.low) || parts(w.low).some((p) => LAST.has(p) && p.length > 2);

/** The names of people and firms in a text that has no blanks where numbers were taken out of it. `speaks` is where a chat
 * says who is speaking, and where that ends. */
function named(text: string, speaks: Map<number, number>): { kind: 'name' | 'company'; at: number; end: number; ws: Word[] }[] {
  const ws = wordsOf(text), out: ReturnType<typeof named> = [], gap = (a: Word, b: Word | undefined) => (b ? text.slice(a.end, b.at) : 'no');
  const nobody = (w: Word) => NOBODY.has(w.low);
  /** The words from i that go on being one name. */
  const run = (i: number, most: number): number => {
    let last = i, n = 1;
    for (let k = i + 1; k < ws.length && n < most; k++) {
      const w = ws[k], between = gap(ws[k - 1], w);
      if (!/^\s$/.test(between) || (between === '\n' && !isLast(w))) break;
      if (JOIN.has(w.low) && ws[k + 1]?.cap && /^ $/.test(gap(w, ws[k + 1])) && (!nobody(ws[k + 1]) || EAST.has(ws[i].low))) {
        last = EAST.has(ws[i].low) ? k + 1 : last;
        continue;
      }
      if (w.initial) { if (ws[k + 1]?.cap && /^ $/.test(gap(w, ws[k + 1]))) continue; break; }
      if (!w.cap || nobody(w) || FIRM.has(w.low) || (w.all !== ws[i].all && w.s.length > 2)) break;
      last = k;
      n++;
    }
    return last;
  };
  const put = (kind: 'name' | 'company', i: number, j: number) => { out.push({ kind, at: ws[i].at, end: ws[j].end, ws: ws.slice(i, j + 1) }); return j; };
  for (let i = 0; i < ws.length; i++) {
    const w = ws[i], prev = ws[i - 1], next = ws[i + 1];
    if (TITLE.has(w.low) && (w.cap || POLITE.has(w.low))) {
      // "Frau von der Heide" and "Mr. Van Buren".
      let k = i + 1;
      while (ws[k] && JOIN.has(ws[k].low) && /^\.? $/.test(gap(ws[k - 1], ws[k]))) k++;
      if (k > i + 1 && ws[k]?.cap && !nobody(ws[k]) && gap(ws[k - 1], ws[k]) === ' ') { i = put('name', i + 1, run(k, 2)); continue; }
    }
    if (!w.cap && !(w.initial && next)) continue;
    // A firm: capitals up to one of the words firms end in. "This Company" and "The Bank" are nobody in particular.
    if (w.cap && !nobody(w)) {
      let j = i;
      for (let k = i + 1; k < Math.min(ws.length, i + 6); k++) {
        if (PLAIN.has(ws[k].low) || !(FIRM.has(ws[k].low) ? /^(?: |, | & )$/ : /^(?: | & )$/).test(gap(ws[k - 1], ws[k])) || !(ws[k].cap || ws[k].low === 'and' || ws[k].low === 'of')) break;
        if (FIRM.has(ws[k].low)) j = k;
      }
      if (j > i) {
        i = put('company', i, j);
        // The dot of "Inc." goes with it.
        if (/^(?:inc|ltd|co|corp)$/.test(ws[j].low) && text[ws[j].end] === '.') out.at(-1)!.end++;
        continue;
      }
    }
    if (w.initial) {
      // "J. Marlow", when the family name is one we know.
      if (next.cap && isLast(next) && / $/.test(gap(w, next)) && !(prev && /^ $/.test(gap(prev, w)) && prev.cap)) i = put('name', i, i + 1);
      continue;
    }
    const till = speaks.get(w.at);
    if (till && KIN.has(w.low)) {
      // "Mum" is left as she is, and of "Uncle Zsolt" the second word is the name.
      if (next && next.end <= till && gap(w, next) === ' ') speaks.set(next.at, till);
      continue;
    }
    if (till && (!nobody(w) || MAYBE.has(w.low) || RARELY.has(w.low))) {
      let j = i;
      while (ws[j + 1]?.end <= till && /^\.? $/.test(gap(ws[j], ws[j + 1]))) j++;
      i = put('name', i, j);
      continue;
    }
    if ((nobody(w) && !MAYBE.has(w.low)) || TITLE.has(w.low)) continue;
    // "3 Jan 2026" and "Jun 14" are days, and Jan and Jun are nobody there.
    if (MONTHS.has(w.low) && (/(?<!\d)\d{1,2}(?:st|nd|rd|th)?[ -]$/.test(text.slice(Math.max(0, w.at - 6), w.at)) || /^\.?[ -]\d{1,2}(?!\d)/.test(text.slice(w.end, w.end + 5)))) continue;
    const before = prev ? gap(prev, w) : '', line = text.slice(Math.max(0, w.at - 60), w.at);
    if (prev && SAINT.has(prev.low) && prev.cap && /^\.? $/.test(before)) continue;
    const titled = prev && TITLE.has(prev.low) && (prev.cap || POLITE.has(prev.low)) && (/^\.? $/.test(before) || (before === '\n' && /(?:^|\n)[^\S\n]*$/.test(text.slice(Math.max(0, prev.at - 8), prev.at)))), greeted = prev && ((HELLO.has(prev.low) && /^,?\s{1,3}$/.test(before)) || (BYE.has(prev.low) && /^,\s{1,3}$/.test(before)) || (HALLO.has(prev.low) && prev.cap && before === ' ' && !ALL_OF_US.has(w.low) && !TITLE.has(w.low))) && !nobody(w);
    // One word under a greeting is as often what the office is called.
    if (next && !nobody(w) && next.cap && /^ $/.test(gap(w, next)) && (before.includes('\n') || prev?.initial) && signedAt(text, w.at)) { i = put('name', i, run(i, 4)); continue; }
    if (titled || greeted || ((LABEL.test(line) || THEIR_LABEL.test(line) || PAID_TO.test(line)) && !nobody(w))) { i = put('name', i, run(i, titled || greeted ? 3 : 4)); continue; }
    if (next?.cap && !nobody(w)) {
      const j = run(i, 4);
      if (j > i && PARTY.test(text.slice(ws[j].end, ws[j].end + 200))) { i = put('name', i, j); continue; }
    }
    if (next?.cap && !nobody(w) && !nobody(next) && NAMED.test(line)) {
      const j = run(i, 4);
      if (j > i && !FIRM.has(ws[j + 1]?.low ?? '')) { i = put('name', i, j); continue; }
    }
    // "Raman, Priya" and the two columns of a list.
    if (next?.cap && !nobody(next)) {
      const comma = gap(w, next), turned = isLast(w) && !isFirst(w) && isFirst(next);
      if ((/^, ?$/.test(comma) && turned) || (comma === ',' && isFirst(w) && isLast(next))) {
        put('name', i, i + 1);
        if (turned) out.at(-1)!.ws.reverse();
        i++;
        continue;
      }
    }
    const j = run(i, 3), more = j > i, family = more && (isLast(ws[j]) || EAST.has(w.low));
    // "Notice goes to Grace Holloway" is somebody, and "the Grace Period" is nobody.
    const said = more && !MONTHLY.has(w.low) && prev && !prev.cap && !THE.has(prev.low) && before === ' ';
    if (RARELY.has(w.low) || nobody(w) ? family || (said && !nobody(w)) : MAYBE.has(w.low) ? more : isFirst(w)) { i = put('name', i, j); continue; }
    // A first name we do not know before a family name that we do, or the family name first, as in Kim Min-jun.
    if (more && !nobody(w) && (family || (isLast(w) && j === i + 1 && w.s.length < 7 && /-/.test(ws[j].s)))) i = put('name', i, j);
  }
  return out;
}

/** Everything found, in the order it first stands in the text. */
export function findPrivate(text: string): Found[] {
  let rest = text;
  const got = new Map<string, { at: number; found: Found }>();
  const add = (kind: Kind, at: number, s: string): Found => {
    const key = `${kind} ${s.toLowerCase()}`, same = got.get(key);
    if (same) same.at = Math.min(same.at, at);
    else got.set(key, { at, found: { kind, show: s, words: [s] } });
    return got.get(key)!.found;
  };
  // First of all what opens a wallet: twelve plain words would otherwise be read as nothing at all.
  for (const k of walletKeysIn(text)) {
    const s = text.slice(k.at, k.end);
    got.set(`key ${s.toLowerCase()}`, { at: k.at, found: { kind: 'key', show: called(k), words: [s], never: true } });
    rest = rest.slice(0, k.at) + '\u0001'.repeat(s.length) + rest.slice(k.end);
  }
  for (const { kind, re, at, is } of RULES) {
    rest = rest.replace(re, (...a: unknown[]) => {
      const m = a[0] as string, s = (at ? (a[at] as string) : m).replace(/[\s.,;:-]+$/, ''), start = a.find((x, i) => i > 0 && typeof x === 'number') as number;
      if (!s || (is && !is(s))) return m;
      const from = at ? m.lastIndexOf(s) : 0;
      add(kind, start + from, s);
      return m.slice(0, from) + '\u0001'.repeat(s.length) + m.slice(from + s.length);
    });
  }
  const talk = [...sendersIn(text), ...addressed(text)], speaks = new Map(talk.map((s) => [s.at, s.at + s.who.length])), seen = named(rest, speaks), sure = new Set<string>();
  const people = new Map<string, { at: number; ws: Word[]; show: string; also: string[] }>();
  for (const f of seen) {
    if (speaks.has(f.at)) for (const w of f.ws) sure.add(w.low);
    const show = rest.slice(f.at, f.end).replace(/\s+/g, ' ').replace(/['’-]+$/, '');
    if (f.kind === 'company') {
      // "Kestrel Labs Inc." is Kestrel from the second time on.
      const firm = add('company', f.at, show), short = f.ws.slice(0, f.ws.findLastIndex((w) => !FIRM.has(w.low)) + 1).map((w) => w.s).join(' ');
      if (short.length > 3 && !firm.words.includes(short)) firm.words.push(short);
      continue;
    }
    const key = f.ws.map((w) => w.low).join(' '), has = people.get(key);
    // Written in capitals somewhere and plainly elsewhere: the plain one is what the page shows.
    if (!has) people.set(key, { at: f.at, ws: f.ws, show, also: [] });
    else {
      if (show.includes(',') !== has.show.includes(',')) has.also.push(show);
      if (has.ws[0].all && !f.ws[0].all) has.show = show;
    }
  }
  // The longest name of somebody first; a part of it alone is the same person, unless two people share that part.
  type Who = { at: number; show: string; words: string[] };
  const who = new Map<string, Who>(), having = new Map<string, Set<Who>>(), alone = new Set<string>();
  const partsOf = (show: string) => show.split(/,? |,/);
  for (const p of [...people.values()].sort((a, b) => b.ws.length - a.ws.length || a.at - b.at)) {
    const long = p.ws.filter((w) => !w.initial && !JOIN.has(w.low)), only = long.length === 1 && !p.ws.some((w) => w.initial) ? long[0].low : null;
    const key = p.ws.length > 1 ? `${long[0]?.low} ${long.at(-1)?.low}` : `one ${p.ws[0].low}`, holders = only ? having.get(only) : undefined;
    const same = who.get(key) ?? (holders?.size === 1 ? [...holders][0] : undefined);
    if (same) {
      if (!only && p.at < same.at && !p.ws[0].all) same.show = p.show;
      same.at = Math.min(same.at, p.at);
      for (const s of [p.show, ...p.also]) if (!same.words.includes(s)) same.words.push(s);
      continue;
    }
    const one: Who = { at: p.at, show: p.ws.every((w) => w.all || w.initial) ? p.show.replace(/(\p{L})([\p{L}\p{M}]+)/gu, (_, a: string, b: string) => a + b.toLowerCase()) : p.show, words: [...new Set([p.show, ...p.also])] };
    who.set(key, one);
    if (only) alone.add(only);
    else for (const w of long) having.set(w.low, (having.get(w.low) ?? new Set()).add(one));
  }
  const free = (low: string) => !alone.has(low) && !NOBODY.has(low);
  for (const x of who.values()) {
    for (const w of /[ ,]/.test(x.show) ? partsOf(x.show) : []) {
      const low = w.toLowerCase();
      if (w.length > 1 && /^\p{Lu}/u.test(w) && having.get(low)?.size === 1 && free(low) && (!RARELY.has(low) || sure.has(low)) && !x.words.includes(w)) x.words.push(w);
    }
    got.set(`name ${x.show.toLowerCase()}`, { at: x.at, found: { kind: 'name', show: x.show, words: x.words } });
  }
  // A part two people share, standing alone, is nobody in particular and still a name.
  let k = 0;
  for (const w of wordsOf(rest)) {
    while (k < seen.length && seen[k].end <= w.at) k++;
    if (w.cap && !(seen[k] && seen[k].at <= w.at) && (having.get(w.low)?.size ?? 0) > 1 && free(w.low) && !RARELY.has(w.low)) add('name', w.at, w.s);
  }
  // Whoever speaks in a chat under a name in other letters, or in small ones.
  const covered = new Set(seen.map((f) => f.at)), met = new Set<string>();
  for (const { who: s, at } of talk) {
    const low = s.toLowerCase();
    if (met.has(s) || covered.has(at) || rest[at] === '\u0001' || KIN.has(low.split(' ')[0]) || NOBODY.has(low) || !/\p{L}/u.test(s)) continue;
    met.add(s);
    // In Korean the family name is one syllable, and friends leave it out.
    const also = /^\p{Script=Hangul}{3}$/u.test(s) ? [s.slice(1)] : /^\p{Ll}/u.test(s) ? [s[0].toLocaleUpperCase('en-US') + s.slice(1)] : [];
    add('name', at, s).words.push(...also);
  }
  return [...got.values()].sort((a, b) => a.at - b.at).map((g) => ({ ...g.found, words: g.found.words.sort((a, b) => b.length - a.length) }));
}

/** Words with capitals in a row. Two or three of them are how somebody is written whom no list knows. */
const RUN = /\p{Lu}[\p{L}\p{M}'\u2019-]+(?: \p{Lu}[\p{L}\p{M}'\u2019-]+)+/gu;
/** So many of them are looked for in the other papers, at so many places each, read closely where the words beside it are
 * new, with so many letters around it. */
const MOST = 240, PLACES = 2_000, CLOSELY = 40, AROUND = 200;
/** Two words with capitals, one after the other, wherever they stand. */
const NEXT = /(\p{Lu}[\p{L}\p{M}'\u2019-]+)(?= (\p{Lu}[\p{L}\p{M}'\u2019-]+))/gu, OWNED = /['\u2019]s$/i;
/** Who somebody is, going by the papers of a folder. */
export type Who = (name: string) => Found | undefined;
/** Whom only another paper gives away. "Odalys Brennecke, number 3391" says nothing by itself, and the lease in the same
 * folder says "Tenant: Odalys Brennecke". A name is looked for once, in the papers that write it, however many of the
 * others mention it. */
export function whoIn(papers: readonly string[]): Who {
  let at: Map<string, number[]> | undefined;
  const lows: string[] = [], known = new Map<string, Found | undefined>(), key = (a: string, b: string) => `${a} ${b}`.toLowerCase().replace(OWNED, '');
  return (name) => {
    const low = name.toLowerCase();
    if (known.has(low)) return known.get(low);
    if (!at) {
      at = new Map();
      for (let i = 0; i < papers.length; i++) for (const [, a, b] of papers[i]!.matchAll(NEXT)) {
        const k = key(a!, b!), on = at.get(k);
        if (!on) at.set(k, [i]); else if (on.at(-1) !== i) on.push(i);
      }
    }
    const [a, b] = low.split(' ');
    const beside = new Set<string>();
    let left = PLACES, is: Found | undefined;
    for (const i of at.get(key(a!, b!)) ?? []) {
      const p = papers[i]!, plain = (lows[i] ??= p.toLowerCase());
      for (let n = plain.indexOf(low); n >= 0 && left > 0 && !is && beside.size < CLOSELY; n = plain.indexOf(low, n + low.length), left--) {
        // Five hundred invoices to one member say the same thing about her. The lease says another.
        const words = plain.slice(Math.max(0, n - 24), n + low.length + 12).replace(/\d/g, '0');
        if (beside.has(words)) continue;
        beside.add(words);
        is = findPrivate(p.slice(Math.max(0, n - AROUND), n + low.length + AROUND)).find((f) => f.kind === 'name' && f.words.some((w) => w.toLowerCase() === low));
      }
      if (is || left <= 0 || beside.size >= CLOSELY) break;
    }
    known.set(low, is);
    return is;
  };
}
/** The names in `text` that only those papers explain. */
export function knownFrom(text: string, papers: readonly string[] | Who): Found[] {
  const tried = new Set<string>(), out: Found[] = [], who = typeof papers === 'function' ? papers : whoIn(papers);
  const is = (ws: string[]): boolean => {
    const name = ws.join(' '), low = name.toLowerCase();
    if (tried.has(low) || tried.size >= MOST || ws.some((w) => NOBODY.has(w.toLowerCase()) || FIRM.has(w.toLowerCase()))) return false;
    tried.add(low);
    const found = who(name);
    if (found) out.push({ ...found, words: [...new Set([name, ...found.words])].sort((a, b) => b.length - a.length) });
    return !!found;
  };
  for (const [run] of text.matchAll(RUN)) {
    // "Odalys Brennecke\u2019s Bicycle Room" is somebody, and then a room.
    for (const part of run.split(/['\u2019]s(?: |$)/)) {
      const ws = part.split(' ');
      for (let i = 0; i + 2 <= ws.length; i++) if ((i + 3 <= ws.length && is(ws.slice(i, i + 3))) || is(ws.slice(i, i + 2))) i++;
    }
  }
  return out;
}

/** The list with whatever `text` holds that is not on it yet. `all` is everything a stand-in must not be mistaken for, and
 * `papers` the others it came with, which may know somebody it only mentions. */
export function alsoFound(text: string, all: string, have: Hidden[], papers: readonly string[] | Who = []): Hidden[] {
  const fresh = (found: Found[], on: Hidden[]): Hidden[] => {
    const known = new Set(on.flatMap((h) => h.words.map((w) => w.toLowerCase()))), more = found.filter((f) => !f.words.some((w) => known.has(w.toLowerCase())));
    return more.length ? standIns(more, all, on) : on;
  };
  const here = fresh(findPrivate(text), have);
  return typeof papers === 'function' || papers.length ? fresh(knownFrom(pieces(text, here).filter((p) => typeof p === 'string').join('\n'), papers), here) : here;
}
/** A file with what stays here marked in it. The columns of codes on a medical bill look like telephones and an "ultrasound
 * limited" like a firm, so of a bill the lines that are no charge are gone through: what a charge is called has no name in it. */
export const keepBack = <T extends { text: string; page?: true }>(file: T, /** Of an earlier version, where something in it was kept back or sent by hand. */ before: Hidden[] = [], papers: readonly string[] | Who = []): T & { hidden: Hidden[]; chat?: true } => ({ ...file, hidden: alsoFound(besides(file.text) ?? file.text, file.text, before.filter((h) => h.words.some((w) => file.text.includes(w))), papers), ...(!file.page && sendersIn(file.text).length ? { chat: true as const } : {}) });
/** The same file once a question about it names somebody it does not. */
export function alsoIn<T extends { text: string; hidden?: Hidden[] }>(question: string, file: T): T {
  const have = file.hidden ?? [], hidden = alsoFound(question, `${file.text}\n${question}`, have);
  return hidden === have ? file : { ...file, hidden };
}
/** What may have stood in for whom when each turn of a talk out of a file was asked and answered: whoever its paper and the
 * questions up to there name, and, where the talk had been closed and opened in between, whoever the answers name as well. */
export function stoodIn({ names, turns }: { names?: true; turns: readonly { q: string; a: string; file?: { text: string; hidden?: Hidden[] } | null }[] }): (turn: number) => Hidden[][] {
  const paper = turns.find((t) => t.file)?.file, had = paper?.hidden;
  if (!had && !names) return () => [];
  let asked = had ?? [], all = asked, seen = paper?.text ?? '';
  const each = turns.map((t) => {
    seen += `\n${t.q}`;
    asked = alsoFound(t.q, seen, asked);
    all = alsoFound(t.q, seen, all);
    const now = [staying(asked), staying(all)].filter((h) => h.length);
    seen += `\n${t.a}`;
    all = alsoFound(t.a, seen, all);
    return now;
  });
  return (turn) => each[turn] ?? [];
}
