// `orrery ask --keep-names`: the names and numbers in a question, in the file that came with it and in what was said
// before stay on this computer. The node reads stand-ins, and the terminal shows the answer with the real ones back.
import { alsoFound, whoIn, type Who } from './findprivate.ts';
import { listOf, pieces, staying, unveil, unveiling, veil, type Hidden } from './veil.ts';

/** Told to the model once something was swapped, with one that is really there. */
export const standing = (as: string): string => `(Names and numbers were taken out of this before it reached you, and stand-ins such as ${as} put in their place. Write the stand-ins exactly as they are.)`;

/** The one it names: somebody, where anybody was found. */
export const standsFor = (here: readonly Hidden[]): string => (here.find((h) => h.kind === 'name') ?? here[0]).as;

/** One conversation. What stands for whom is the same in every question of it, and is in this program's memory only. */
export function keeper(/** What stayed here the last time, when a talk goes on, and what was sent by hand. */ before: readonly Hidden[] = []) {
  let hidden: Hidden[] = [...before], seen = '', who: Who | undefined;
  return {
    /** The papers of the folder that is asked about. One of them may say who somebody is whom another only mentions. */
    among(all: readonly string[] | Who): void { who = typeof all === 'function' ? all : whoIn(all); },
    /** The words as they leave this computer. Whatever is new in them is found first. */
    out(text: string): string {
      seen += `\n${text}`;
      hidden = alsoFound(text, seen, hidden, who);
      return veil(text, staying(hidden));
    },
    /** Something that has been through `out`, or an answer with the names already back in it, on its way out again. */
    again: (text: string): string => veil(text, staying(hidden)),
    note: (): string | undefined => { const here = staying(hidden); return here.length ? standing(standsFor(here)) : undefined; },
    /** An answer as it comes, with the names put back. */
    back: () => unveiling(staying(hidden)),
    whole: (text: string): string => unveil(text, staying(hidden)),
    /** "2 names and an email address", and nothing when there were none. */
    said: (): string => listOf(staying(hidden)),
    list: (): readonly Hidden[] => staying(hidden),
    /** All of it, for the file a talk is kept in. */
    all: (): Hidden[] => hidden,
  };
}
export type Keeper = ReturnType<typeof keeper>;

type Page = { name: string; text: string; was?: string };
const alone = (name: string) => new RegExp(`(?<![\\p{L}\\p{N}])${name.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'gu');

/** Names of files in a sentence as something else, the longest name first: one may be the end of another. */
export function unnamed(called: readonly (readonly [string, string])[]): (text: string) => string {
  const all = [...called].sort(([a], [b]) => b.length - a.length);
  return (text) => all.reduce((s, [name, as]) => (s.includes(name) ? s.replace(alone(name), () => as) : s), text);
}

/** `orrery mcp --keep-names`: the same between an agent and the model it asks. The node reads stand-ins, and so does the
 * agent wherever the answer speaks of somebody only a file names. What the agent wrote itself comes back to it as it
 * wrote it, and no longer: "Daniel" stays "Daniel" when the file says who he is in full. `whole` is where the rest
 * return, in a file on this computer. */
export function agentKeeper() {
  const k = keeper(), told = new Map<string, string>();
  /** The agent's own words on their way out, after what goes with them. */
  const words = (plain: string[]): string[] => {
    const said = plain.map((w) => k.out(w));
    for (const w of plain) {
      for (const h of pieces(w, [...k.list()])) {
        if (typeof h === 'string') continue;
        const wrote = h.words.find((x) => w.toLowerCase().includes(x.toLowerCase()));
        if (wrote && wrote.length > (told.get(h.as)?.length ?? 0)) told.set(h.as, wrote);
      }
    }
    return said.map(k.again);
  };
  /** What a model wrote, as the agent may have it. */
  const back = (text: string): string => unveil(text, k.list().flatMap((h) => (told.has(h.as) ? [{ ...h, show: told.get(h.as)! }] : [])));
  return {
    /** One question: the agent's own words, and the files it named. */
    ask(own: string[], pages: Page[] | null) {
      const files = (pages ?? []).map((p, i) => {
        const [, file, part = ''] = /^(.*?)(, lines \d+ to \d+ of \d+)?$/s.exec(p.name)!;
        return { file, part, as: `file ${i + 1}${/\.\w{1,5}$/.exec(file)?.[0] ?? ''}`, text: k.out(p.text) };
      });
      // The file a contract was held against has a name too.
      const called = [...files.map((f) => [f.file, f.as]), ...(pages ?? []).flatMap((p) => (p.was ? [[p.was, 'the version before']] : []))].flatMap(([n, as]): [string, string][] => [[n, as], [n.split('/').at(-1)!, as]]);
      return {
        words: words(own.map(unnamed(called))),
        pages: pages && files.map((f) => ({ name: `${f.as}${f.part}`, text: k.again(f.text) })),
        note: k.note(),
        /** The answer as the agent may have it. */
        back: (text: string): string => files.reduce((s, f) => s.replace(alone(f.as), () => f.file), back(text)),
      };
    },
    /** One question about a whole folder: the agent's own words, with no name of a file left in them, and the parts that go
     * along under their numbers. */
    about(own: string[], parts: string, papers: readonly string[]) {
      k.among(papers);
      const text = k.out(parts);
      return { words: words(own), text: k.again(text), again: k.again, note: k.note(), back };
    },
    /** What the agent wrote, with everybody's name in it. For a file, never for the agent. */
    whole: k.whole,
    /** How many of the stand-ins are in a text. */
    standing: (text: string): number => k.list().filter((h) => k.whole(h.as) !== h.as && alone(h.as).test(text)).length,
    /** The line under an answer that says what stayed here. */
    line(saves: boolean): string {
      const all = k.said(), one = k.list().find((h) => h.kind === 'name' && !told.has(h.as)) ?? k.list().find((h) => !told.has(h.as));
      if (!all) return '\n\u2014 no names or numbers were found to keep on this computer: the model read the words as they are';
      return `\n\u2014 kept on this computer: ${all}. The model read stand-ins${one ? `, and you see them too: ${one.as} is one. Leave them as they are${saves ? ', and save writes your text to a file with the real ones in it' : ''}` : ''}`;
    },
  };
}
export type AgentKeeper = ReturnType<typeof agentKeeper>;
