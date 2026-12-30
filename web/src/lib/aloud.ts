// A question said out loud, and an answer read out, with nothing but this device in between. Browsers can write down speech
// in two ways: by themselves, or by sending the sound to whoever makes them. Only the first one is ever started here. The same
// goes for the voice that reads: one the browser says is on the device, or none. That it is so is the browser's doing.
import { said } from './said.ts';

type Heard = { readonly length: number; readonly [i: number]: { readonly isFinal: boolean; readonly [i: number]: { readonly transcript: string } } };
type Options = { langs: string[]; processLocally: true; quality?: 'dictation' };
type Recorder = {
  lang: string; continuous: boolean; interimResults: boolean; processLocally: boolean; quality?: string;
  onstart: (() => void) | null; onresult: ((e: { results: Heard }) => void) | null; onerror: ((e: { error: string }) => void) | null; onend: (() => void) | null;
  start(): void; stop(): void; abort(): void;
};
type Ear = { new (): Recorder; prototype: object; available(o: Options): Promise<string>; install(o: Options): Promise<boolean> };

/** The part of the browser that writes speech down, when it is one that can be told to do that here. In one that has never
 * heard of `processLocally`, setting it would change nothing and the sound would leave: that one counts as none. */
export function earOf(w: unknown): Ear | null {
  const { SpeechRecognition, webkitSpeechRecognition } = w as Record<string, unknown>, E = (SpeechRecognition ?? webkitSpeechRecognition) as Ear | undefined;
  return typeof E === 'function' && typeof E.available === 'function' && typeof E.install === 'function' && 'processLocally' in E.prototype ? E : null;
}

/** The languages to look for, the reader's own first. A browser that says "en" means some English, and the lists of what can
 * be written down go by country. */
export function tongues(asked: readonly string[]): string[] {
  const out: string[] = [];
  const usual = (l: string) => { const m = new Intl.Locale(l).maximize(); return `${m.language}-${m.region}`; };
  for (const a of asked.slice(0, 4)) {
    try {
      if (a.includes('-')) out.push(a);
      out.push(usual(a.split('-')[0]!));
    } catch { /* Not the name of a language. */ }
  }
  return [...new Set([...out, 'en-US'])];
}

export type Hears = { lang: string; /** The language is on this device already, or the browser has to get it first. */ here: boolean; well: boolean };
/** What this browser can write down on the device itself, or null. Asking it sends nothing anywhere. */
export async function hears(w: unknown, asked: readonly string[]): Promise<Hears | null> {
  const E = earOf(w);
  if (!E) return null;
  for (const lang of tongues(asked)) {
    for (const well of [true, false]) {
      const is = await E.available(optionsFor({ lang, well })).catch(() => 'unavailable');
      if (is === 'available') return { lang, here: true, well };
      if (is === 'downloadable' || is === 'downloading') return { lang, here: false, well };
    }
  }
  return null;
}
const optionsFor = ({ lang, well }: Pick<Hears, 'lang' | 'well'>): Options => ({ langs: [lang], processLocally: true, ...(well && { quality: 'dictation' as const }) });
/** Has the browser get the language, once. It comes from whoever makes the browser. */
export const getLanguage = async (w: unknown, h: Hears): Promise<boolean> => (await earOf(w)?.install(optionsFor(h)).catch(() => false)) ?? false;

/** The name of a language in English, without its country. Some systems write theirs in ways of their own, "zh_CN_#Hans". */
export const nameOf = (lang: string): string => { const base = lang.split(/[-_]/)[0]!; try { return new Intl.DisplayNames(['en'], { type: 'language' }).of(base) ?? base; } catch { return base; } };

/** One thing at a time makes use of the sound on this page: a microphone that hears the answer being read would write it down. */
let hush: (() => void) | null = null;
function alone(stop: () => void): () => void {
  hush?.();
  hush = stop;
  return () => { if (hush === stop) hush = null; };
}

/** Everything heard so far, as one line. */
export function lineOf(results: Heard, lang: string): string {
  const parts = Array.from({ length: results.length }, (_, i) => results[i]![0]?.transcript.trim() ?? '');
  return parts.filter(Boolean).join(/^(?:ja|zh|th)\b/.test(lang) ? '' : ' ').replace(/\s+/g, ' ');
}

export type Ended = 'done' | 'quiet' | 'nothing' | 'refused' | 'no-mic' | 'failed';
/** Somebody who has said something and then nothing for this long is through. */
export const QUIET_MS = 8_000;
const WHY: Record<string, Ended> = { 'no-speech': 'nothing', 'not-allowed': 'refused', 'audio-capture': 'no-mic' };

/** What a browser that was told to stop gets to hand over the last words it has. */
const LAST_MS = 2_000;

export type Listening = { /** Somebody is through: the last words still come. */ stop(): void; /** Nobody is speaking to this page any more: off, now. */ drop(): void };
/** Starts to write down. */
export function listen(w: unknown, { lang, well }: Hears, on: { open?(): void; words(line: string): void; end(why: Ended): void }): Listening {
  const r = new (earOf(w)!)();
  let why: Ended = 'done', last = '', closing = false, over = false, wait: ReturnType<typeof setTimeout> | undefined;
  const drop = () => { if (!over) { end(); r.abort(); } };
  const free = alone(drop);
  const end = () => {
    if (over) return;
    over = true;
    clearTimeout(wait);
    free();
    r.onstart = r.onresult = r.onerror = r.onend = null;
    on.end(last ? (why === 'nothing' ? 'quiet' : why) : why === 'done' || why === 'quiet' ? 'nothing' : why);
  };
  const stop = (as: Ended = 'done') => { if (over || closing) return; closing = true; why = as; clearTimeout(wait); wait = setTimeout(drop, LAST_MS); r.stop(); };
  const quiet = () => { clearTimeout(wait); wait = setTimeout(() => stop('quiet'), QUIET_MS); };
  r.processLocally = true;
  r.lang = lang;
  if (well && 'quality' in r) r.quality = 'dictation';
  r.continuous = r.interimResults = true;
  // Not before: until somebody has said yes to the microphone, nobody is silent.
  r.onstart = () => { on.open?.(); quiet(); };
  r.onresult = (e) => {
    const line = lineOf(e.results, lang);
    // A cough or a door is a result too, and no word.
    if (!line || line === last) return;
    last = line;
    on.words(line);
    if (!closing) quiet();
  };
  r.onerror = (e) => { if (e.error !== 'aborted') why = WHY[e.error] ?? 'failed'; };
  r.onend = end;
  // It says so itself whether it does as it was told. One that doesn't is never started.
  if (r.processLocally !== true) { why = 'failed'; end(); } else try { r.start(); } catch { why = 'failed'; end(); }
  return { stop: () => stop(), drop };
}

// ---- And the other way: an answer read out ----

const COMMON: Record<string, string> = {
  en: 'a i the and is of to that you it are for not with your in on can do have this he she they be or if but my we was at as so will would what has by from which there should no only',
  es: 'de la en un y el los las que una por para con del est\u00e1 su es no lo se al si m\u00e1s pero usted puede tiene como', fr: 'de la un \u00e0 il elle les des est une vous pour dans qui pas votre le et du en sur que ce au je ne mais si par sont avec peut',
  de: 'der die und ist das nicht ein sie mit den f\u00fcr zu in ich es auf eine dem im von aber wenn oder auch nur noch ohne wird sind kann', it: 'di la un in che per una sono non il della \u00e8 con del le si lo gli da pi\u00f9 ma se anche pu\u00f2 come',
  pt: 'de a o e do da em um uma n\u00e3o que para com os s\u00e3o voc\u00ea no na se por mais \u00e9 mas pode tem como', nl: 'de het een van niet dat en zijn u voor met is in op te ik je ze maar als of ook kan wordt',
  pl: 'nie jest si\u0119 \u017ce na do w i z to jak o od ale czy po dla', sv: 'och att det \u00e4r som en inte f\u00f6r med du av den p\u00e5 i jag till om har men', da: 'og at det er som en ikke for med du af den p\u00e5 jeg til har hvad dig mig men efter',
  nb: 'og at det er som en ikke for med du av den p\u00e5 jeg til har hva deg meg men etter', fi: 'ja on ei se ett\u00e4 joka mutta tai ovat kun sen voi h\u00e4n jos ole',
  cs: 'a je se \u017ee na v to nen\u00ed pro s jak kter\u00fd do by ale nebo', hu: 'a az \u00e9s hogy nem egy is van meg ez ha de csak vagy', ro: '\u0219i de la nu este \u00een cu pentru care o s\u0103 un mai din pe dar', tr: 'bir ve bu i\u00e7in ile de da de\u011fil olarak en mi ne \u00e7ok ama',
  vi: 'l\u00e0 c\u1ee7a v\u00e0 kh\u00f4ng c\u00f3 cho b\u1ea1n m\u1ed9t \u0111\u01b0\u1ee3c c\u00e1c', id: 'yang dan tidak untuk ini dari anda dengan di itu ke bisa akan atau',
};
/** A word that many languages have says little about any of them. */
const WORTH: Map<string, [string, number][]> = new Map();
for (const [lang, list] of Object.entries(COMMON)) for (const w of list.split(' ')) WORTH.set(w, [...(WORTH.get(w) ?? []), [lang, 0]]);
for (const all of WORTH.values()) for (const one of all) one[1] = 1 / all.length;
/** Which letters say which language, and the share of an answer they have to be: enough that a word quoted from it doesn't count. */
const LETTERS: [string, RegExp, number][] = [
  ['ja', /[\u3040-\u30ff]/g, 0.1], ['ko', /[\uac00-\ud7a3]/g, 0.3], ['zh', /[\u4e00-\u9fff]/g, 0.4], ['th', /[\u0e00-\u0e7f]/g, 0.4], ['he', /[\u0590-\u05ff]/g, 0.4],
  ['ur', /[\u0679\u0688\u0691\u06ba\u06be\u06c1\u06d2]/g, 0.03], ['fa', /[\u067e\u0686\u0698\u06a9\u06af\u06cc]/g, 0.03], ['ar', /[\u0600-\u06ff]/g, 0.4], ['hi', /[\u0900-\u097f]/g, 0.4], ['el', /[\u0370-\u03ff]/g, 0.4],
  ['uk', /[\u0456\u0457\u0454\u0491]/g, 0.02], ['ru', /[\u0400-\u04ff]/g, 0.4],
];
/** The language a text is written in, by its letters and its commonest words. Null when they don't say. */
export function writtenIn(text: string): string | null {
  const t = text.slice(0, 4_000).toLowerCase(), letters = (t.match(/\p{L}/gu) ?? []).length;
  if (!letters) return null;
  for (const [lang, re, share] of LETTERS) if ((t.match(re) ?? []).length / letters > share) return lang;
  const score = new Map<string, { n: number; of: Set<string> }>(), words = t.match(/\p{L}+/gu)!;
  for (const w of words) for (const [lang, n] of WORTH.get(w) ?? []) { const s = score.get(lang) ?? { n: 0, of: new Set() }; s.n += n; s.of.add(w); score.set(lang, s); }
  const [first, second] = [...score].sort((a, b) => b[1].n - a[1].n);
  // One word alone says nothing: "ja" is yes in one language and and in another.
  return first && first[1].of.size > 1 && first[1].n >= Math.max(0.7, words.length * 0.04) && first[1].n >= (second?.[1].n ?? 0) * 1.25 ? first[0] : null;
}
/** The language to read an answer in. A few words may not say, and then the question does: the two are nearly always in the same. */
export function toReadIn(answer: string, question: string): string | null {
  const latin = (answer.match(/\p{Script=Latin}/gu) ?? []).length > (answer.match(/\p{L}/gu) ?? []).length / 2;
  return writtenIn(answer) ?? (latin ? (writtenIn(question.replace(/[^\p{Script=Latin}\s]/gu, ' ')) ?? 'en') : null);
}

type Voice = { name: string; lang: string; localService: boolean; default?: boolean };
/** Voices some systems have for fun, and ones that sound like a machine from long ago. */
const ODD = /^(?:albert|bad news|bahh|bells|boing|bubbles|cellos|deranged|fred|good news|hysterical|jester|junior|kathy|organ|pipe organ|princess|ralph|superstar|trinoids|whisper|wobble|zarvox)\b/i;
const OLD = /^(?:eddy|flo|grandma|grandpa|reed|rocko|sandy|shelley)\b|espeak/i;
/** Where a browser's word on its voices can be gone by. Chrome on Android calls all of them the device's own, and some of
 * them are fetched as they speak, which would send the answer there. */
export const tellsVoices = (agent: string): boolean => !/android/i.test(agent);
/** The best voice for a language among those the browser says are on this device, or null. */
export function voiceFor<V extends Voice>(voices: readonly V[], lang: string, asked: readonly string[] = []): V | null {
  const base = (l: string) => l.toLowerCase().split(/[-_]/)[0]!, alike = (l: string) => (l === 'nb' || l === 'nn' ? 'no' : l === 'iw' ? 'he' : l === 'in' ? 'id' : l), same = (l: string) => l.replace('_', '-').toLowerCase();
  const own = asked.find((a) => base(a) === lang) ?? '';
  const worth = (v: V) => (ODD.test(v.name) ? -20 : 0) + (OLD.test(v.name) ? -4 : 0) + (v.default ? 3 : 0) + (/premium|enhanced|natural|neural/i.test(v.name) ? 2 : 0) + (own && same(v.lang) === same(own) ? 2 : 0) + (/(?:en-us|es-es|pt-br|fr-fr|zh-cn)$/.test(same(v.lang)) ? 1 : 0);
  return voices.filter((v) => v.localService === true && alike(base(v.lang)) === alike(lang)).sort((a, b) => worth(b) - worth(a))[0] ?? null;
}

/** Some browsers fall silent in the middle of something long, so it is read a few sentences at a time. */
const BREATH = 220;
const sentences = (l: string): string[] => (typeof Intl.Segmenter === 'function' ? [...new Intl.Segmenter(undefined, { granularity: 'sentence' }).segment(l)].map((x) => x.segment) : [l]);
/** An answer as somebody would read it out: no marks, no bars of a table, the name of a website in place of its address. */
export function toSay(text: string, /** What is said where a piece of code stands. */ code = ''): string[] {
  const plain = text.replace(/^[ \t]*(```|~~~)[^\n`]*\n[^]*?(?:^[ \t]*\1[^\n]*$|$(?![^]))/gm, `${code}\n`)
    .replace(/https?:\/\/(?:www\.)?([\w.-]+)[\w\-.~:/?#@!$&'+,;=%]*/g, (all, host: string) => host.replace(/[.-]+$/, '') + (/[.,;:!?]+$/.exec(all)?.[0] ?? ''))
    .replace(/<([\w.-]{1,200})>/g, '$1').replace(/\[([^\]\n]{1,200})\]\(([^)\s]{1,400})\)/g, '$1');
  const lines = said(plain).map((r) => r.text).join('').split('\n').map((l) => {
    const cells = /^\s*\|(.*)\|\s*$/.exec(l)?.[1];
    if (cells !== undefined) return /^[\s|:-]+$/.test(cells) ? '' : cells.split('|').map((c) => c.trim()).filter(Boolean).join(', ');
    return l.replace(/^\s*\u2022\s+/, '').trim();
  }).filter((l) => /[\p{L}\p{N}]/u.test(l));
  const out: string[] = [];
  for (const l of lines) {
    let now = '';
    const push = () => { if (now.trim()) out.push(now.trim()); now = ''; };
    for (const s of sentences(l)) {
      if (now && now.length + s.length > BREATH) push();
      // One sentence that is too long by itself is cut between words.
      let rest = s;
      while (rest.length > BREATH * 1.5) {
        const at = rest.lastIndexOf(' ', BREATH), cut = at > 40 ? at : BREATH;
        push();
        out.push(rest.slice(0, cut).trim());
        rest = rest.slice(cut);
      }
      now += rest;
    }
    push();
  }
  return out;
}

type Speech = Pick<SpeechSynthesis, 'speak' | 'cancel' | 'speaking' | 'pending'>;
/** Reads the lines out one after the other. What comes back stops it. */
export function readOut(speech: Speech, make: (line: string) => SpeechSynthesisUtterance, lines: readonly string[], onEnd: () => void): () => void {
  let i = 0, over = false, saying: SpeechSynthesisUtterance | null = null;
  const stop = () => { if (!over) { end(); speech.cancel(); } };
  const free = alone(stop);
  const end = () => { if (!over) { over = true; saying = null; free(); onEnd(); } };
  const next = () => {
    if (over) return;
    if (i >= lines.length) return end();
    // Held on to until it is through: some browsers forget one nobody holds, and never say that it ended.
    saying = make(lines[i++]!);
    saying.onend = next;
    saying.onerror = end;
    speech.speak(saying);
  };
  // Another tab or an answer before this one may still be speaking. Some browsers lose what is said right after a cancel.
  if (speech.speaking || speech.pending) { speech.cancel(); setTimeout(next, 80); } else next();
  return stop;
}
