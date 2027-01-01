// Names and numbers that stay with whoever asks. Before a file is sealed, each one that was found in it (findprivate.ts)
// is swapped for a stand-in, here on this computer: "Jordan Marlow" goes as "Person A". The computer that answers reads the
// stand-ins, and where its answer says "Person A" the page puts the name back. The list that ties the two together is
// never sent anywhere.

export type Kind = 'name' | 'company' | 'email' | 'phone' | 'card' | 'number' | 'address' | 'date' | 'wallet' | 'key' | 'ip' | 'word';
export type Hidden = {
  kind: Kind;
  /** What goes in its place. */
  as: string;
  /** What the page shows where an answer says that. */
  show: string;
  /** Every way it is written in the text, the longest first. */
  words: string[];
  /** Whoever asks chose to send this one as it is. */
  go?: true;
  /** It opens a wallet (walletkey.ts), and nobody can choose that. */
  never?: true;
};
/** Something found, before it has a stand-in. */
export type Found = Pick<Hidden, 'kind' | 'show' | 'words' | 'never'>;

const LETTERED: Partial<Record<Kind, string>> = { name: 'Person', company: 'Company' };
const letter = (n: number): string => (n < 26 ? '' : String.fromCharCode(64 + Math.floor(n / 26))) + String.fromCharCode(65 + (n % 26));
const upper = (s: string): string => s.toLocaleUpperCase('en-US');

/** Gives each thing found a stand-in that the text does not use for something of its own. `have` keeps theirs. */
export function standIns(found: Found[], text: string, have: Hidden[] = []): Hidden[] {
  const out = [...have], used = new Set([...have.map((h) => h.as), ...(text.match(/\b(?:Person|Company) [A-Z]{1,2}\b|\[[a-z]+ \d+\]/g) ?? [])]), next: Partial<Record<Kind, number>> = {};
  for (const f of found) {
    let as: string;
    do {
      const n = next[f.kind] ?? 0, word = LETTERED[f.kind];
      next[f.kind] = n + 1;
      as = word ? `${word} ${letter(n)}` : `[${f.kind} ${n + 1}]`;
    } while (used.has(as));
    used.add(as);
    out.push({ ...f, as });
  }
  return out;
}

/** What of the list stays here. */
export const staying = (hidden: Hidden[] | undefined): Hidden[] => (hidden ?? []).filter((h) => !h.go || h.never);

/** What a terminal tells the model once something was swapped, with one that is really there. */
export const standing = (as: string): string => `(Names and numbers were taken out of this before it reached you, and stand-ins such as ${as} put in their place. Write the stand-ins exactly as they are.)`;

/** The one it names: somebody, where anybody was found. */
export const standsFor = (here: readonly Hidden[]): string => (here.find((h) => h.kind === 'name') ?? here[0]).as;

const norm = (s: string): string => s.toLowerCase().replace(/\u2019/g, "'").replace(/\s+/g, ' ');
const WORD = /[\p{L}\p{N}][\p{L}\p{N}\p{M}]*/gu;
const UNSPACED = '\\p{Script=Han}\\p{Script=Hiragana}\\p{Script=Katakana}', JOINED = new RegExp(`^[${UNSPACED}\\p{Script=Hangul}]{2,}$`, 'u');
/** The words of a text. Korean writes its particles onto a name, and Chinese and Japanese put no spaces around one, so
 * there a name that is hidden is a word wherever it stands. */
function wordsFor(hidden: Hidden[]): RegExp {
  const set = [...new Set(hidden.flatMap((h) => h.words))].filter((w) => JOINED.test(w)).sort((a, b) => b.length - a.length);
  if (!set.length) return WORD;
  const inside = set.filter((w) => !/\p{Script=Hangul}/u.test(w));
  return new RegExp(`${set.join('|')}|[\\p{L}\\p{N}](?:${inside.length ? `(?!${inside.join('|')})` : ''}[\\p{L}\\p{N}\\p{M}])*`, 'gu');
}

/** The text cut where something in it is hidden. Where two could start at the same word the longer one is taken, so a full
 * name is not taken apart. It goes through the text once and looks each place up, so a list of five thousand people takes
 * no longer than a letter does. */
export function pieces(text: string, hidden: Hidden[]): (string | Hidden)[] {
  // How each thing is built (what stands before its first word, how many words, what stands after), by its first word.
  const known = new Map<string, { h: Hidden; w: string }>(), built = new Map<string, { pre: number; n: number; post: number }[]>();
  for (const h of hidden) {
    for (const w of h.words) {
      const ws = [...w.matchAll(WORD)], end = ws.at(-1);
      if (!end || known.has(norm(w))) continue;
      known.set(norm(w), { h, w });
      const b = { pre: ws[0].index, n: ws.length, post: w.length - end.index - end[0].length }, first = norm(ws[0][0]), of = built.get(first) ?? [];
      if (!of.some((x) => x.pre === b.pre && x.n === b.n && x.post === b.post)) built.set(first, [...of, b].sort((x, y) => y.n - x.n || y.pre + y.post - x.pre - x.post));
    }
  }
  if (!known.size) return [text];
  const ws = [...text.matchAll(wordsFor(hidden))], out: (string | Hidden)[] = [];
  let at = 0;
  for (let i = 0; i < ws.length; i++) {
    for (const { pre, n, post } of built.get(norm(ws[i][0])) ?? []) {
      const last = ws[i + n - 1], from = ws[i].index - pre, to = last ? last.index + last[0].length + post : 0;
      if (!last || from < at) continue;
      const s = text.slice(from, to), found = known.get(norm(s));
      // One word of a name is only taken as it is written or in capitals: "Rose" is somebody, "rose" is what the rent did.
      if (!found || (LETTERED[found.h.kind] && n === 1 && s !== found.w && s !== upper(found.w))) continue;
      if (from > at) out.push(text.slice(at, from));
      out.push(found.h);
      at = to;
      i += n - 1;
      break;
    }
  }
  if (at < text.length) out.push(text.slice(at));
  return out;
}

/** The text as it leaves this computer. */
export const veil = (text: string, hidden: Hidden[]): string => (hidden.length ? pieces(text, hidden).map((p) => (typeof p === 'string' ? p : p.as)).join('') : text);

/** A stand-in in an answer. A model shouts one in a heading, or starts it small in the middle of a sentence, and in a
 * language that writes endings onto names it writes them onto this too. */
const STAND = /(?<![\p{Script=Latin}\p{N}])(?:Person|person|PERSON|Company|company|COMPANY)\s[A-Z]{1,3}(?![\p{Script=Latin}\p{N}])\.?|\[\w+ \d+\]/gu;
const names = (hidden: Hidden[]) => new Map(hidden.map((h) => [norm(h.as), h.show]));
/** The stand-ins that words have in them, the first ones: in a talk that was passed on without the names. */
export const standsIn = (texts: readonly string[]): string[] => [...new Set(texts.flatMap((t) => t.match(STAND) ?? []).map((m) => m.replace(/\.$/, '')))].slice(0, 12);
const put = (text: string, to: Map<string, string>): string => text.replace(STAND, (m) => {
  // "Company A." at the end of a sentence is "Kestrel Labs Inc.", with one dot.
  const dot = m.endsWith('.') ? '.' : '', show = to.get(norm(dot ? m.slice(0, -1) : m));
  return show === undefined ? m : show.endsWith('.') ? show : show + dot;
});

/** An answer with the names back in it. */
export const unveil = (text: string, hidden: Hidden[]): string => (hidden.length ? put(text, names(hidden)) : text);

/** What may be the beginning of a stand-in, at the end of what has come so far. */
const BEGUN = new RegExp(`(?:${['person', 'company'].map((w) => `${[...w].reduceRight((r, c) => `${c}(?:${r})?`, '\\s[a-z]{0,3}')}`).join('|')}|\\[\\w{0,9}(?: \\d{0,5})?)$`, 'i');
/** The same for an answer that is still coming. A piece can end in the middle of a stand-in, so an end that might be the
 * beginning of one waits for the next piece. */
export function unveiling(hidden: Hidden[]): { more(d: string): string; end(): string } {
  if (!hidden.length) return { more: (d) => d, end: () => '' };
  const to = names(hidden);
  let wait = '', before = '';
  const say = (now: string): string => {
    // The letter just before belongs to the match: "Xperson A" is a word of its own.
    const said = put(before + now, to).slice(before.length);
    before = now.slice(-1) || before;
    return said;
  };
  return {
    more(d) {
      const all = wait + d, k = all.search(BEGUN);
      wait = k < 0 ? '' : all.slice(k);
      return say(k < 0 ? all : all.slice(0, k));
    },
    end() {
      const now = wait;
      wait = '';
      return say(now);
    },
  };
}

const SAID: Record<Kind, [one: string, many: string]> = {
  name: ['a name', 'names'], company: ['a company', 'companies'], email: ['an email address', 'email addresses'], phone: ['a phone number', 'phone numbers'], card: ['a card number', 'card numbers'], number: ['an account number', 'account numbers'],
  address: ['an address', 'addresses'], date: ['a birth date', 'birth dates'], wallet: ['a wallet address', 'wallet addresses'], key: ['a password or key', 'passwords or keys'], ip: ['a network address', 'network addresses'], word: ['a word you picked', 'words you picked'],
};
/** "3 names, an email address and a phone number". */
export function listOf(hidden: Hidden[]): string {
  const said = (Object.keys(SAID) as Kind[]).flatMap((k) => { const n = hidden.filter((h) => h.kind === k).length; return n ? [n === 1 ? SAID[k][0] : `${n} ${SAID[k][1]}`] : []; });
  return said.length > 1 ? `${said.slice(0, -1).join(', ')} and ${said.at(-1)}` : said[0] ?? '';
}
/** Names are looked for in Latin letters. In a text written in others they are all still there. */
export function inOtherLetters(text: string): boolean {
  const some = text.slice(0, 20_000), all = some.match(/\p{L}/gu)?.length ?? 0;
  return (some.match(/\p{Script=Latin}/gu)?.length ?? 0) < all * 0.7;
}
