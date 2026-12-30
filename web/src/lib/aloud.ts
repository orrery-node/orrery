// A question said out loud, and an answer read out, with nothing but this device in between. Browsers can write down speech
// in two ways: by themselves, or by sending the sound to whoever makes them. Only the first one is used here, and a browser
// that can't do it gets no microphone button. The same goes for the voice that reads: one that lives on the device, or none.
import { said } from './said.ts';

type Heard = { readonly length: number; readonly [i: number]: { readonly isFinal: boolean; readonly [i: number]: { readonly transcript: string } } };
type Options = { langs: string[]; processLocally: true; quality?: 'dictation' };
type Recorder = {
  lang: string; continuous: boolean; interimResults: boolean; processLocally: boolean; quality?: string;
  onresult: ((e: { results: Heard }) => void) | null; onerror: ((e: { error: string }) => void) | null; onend: (() => void) | null;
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

/** The name of a language in English, without its country. */
export const nameOf = (lang: string): string => new Intl.DisplayNames(['en'], { type: 'language' }).of(new Intl.Locale(lang).language) ?? lang;

/** Everything heard so far, as one line. */
export function lineOf(results: Heard, lang: string): string {
  const parts = Array.from({ length: results.length }, (_, i) => results[i]![0]?.transcript.trim() ?? '');
  return parts.filter(Boolean).join(/^(?:ja|zh|th)\b/.test(lang) ? '' : ' ').replace(/\s+/g, ' ');
}

export type Ended = 'done' | 'quiet' | 'nothing' | 'refused' | 'no-mic' | 'failed';
/** Somebody who has said something and then nothing for this long is through. */
export const QUIET_MS = 8_000;
const WHY: Record<string, Ended> = { 'no-speech': 'nothing', 'not-allowed': 'refused', 'audio-capture': 'no-mic' };

/** Starts to write down. What comes back stops it. */
export function listen(w: unknown, { lang, well }: Hears, on: { words(line: string): void; end(why: Ended): void }): () => void {
  const r = new (earOf(w)!)();
  let why: Ended = 'done', any = false, over = false, wait: ReturnType<typeof setTimeout> | undefined;
  const end = () => {
    if (over) return;
    over = true;
    clearTimeout(wait);
    r.onresult = r.onerror = r.onend = null;
    on.end(why === 'done' && !any ? 'nothing' : why);
  };
  const quiet = () => { clearTimeout(wait); wait = setTimeout(() => { why = any ? 'quiet' : 'nothing'; r.stop(); }, QUIET_MS); };
  r.processLocally = true;
  r.lang = lang;
  if (well && 'quality' in r) r.quality = 'dictation';
  r.continuous = r.interimResults = true;
  r.onresult = (e) => {
    const line = lineOf(e.results, lang);
    if (line) { any = true; on.words(line); }
    quiet();
  };
  r.onerror = (e) => { if (e.error !== 'aborted') why = WHY[e.error] ?? 'failed'; };
  r.onend = end;
  // It says so itself whether it does as it was told. One that doesn't is never started.
  if (r.processLocally !== true) { why = 'failed'; end(); return () => {}; }
  try { r.start(); quiet(); } catch { why = 'failed'; end(); }
  return () => { if (!over) { r.abort(); end(); } };
}

// ---- And the other way: an answer read out ----

const COMMON: Record<string, string> = {
  en: 'the and is of to that you it are for not with your', es: 'que los las una por para con del est\u00e1 su es no el', fr: 'les des est une vous pour dans qui pas votre le et',
  de: 'der die und ist das nicht ein sie mit den f\u00fcr zu', it: 'che di per una sono non il della \u00e8 con del la', pt: 'que n\u00e3o uma para voc\u00ea com os s\u00e3o do da \u00e9 em',
  nl: 'het een van niet dat en de zijn u voor met is', pl: 'nie jest si\u0119 \u017ce na do w i z to jak o', sv: 'och att det \u00e4r som en inte f\u00f6r med du av den', da: 'og at det er som en ikke for med du af den', nb: 'og at det er som en ikke for med du av den',
  fi: 'ja on ei se ett\u00e4 joka mutta tai ovat kun sen', cs: 'a je se \u017ee na v to nen\u00ed pro s jak kter\u00fd', hu: 'a az \u00e9s hogy nem egy is van meg ez ha', ro: '\u0219i de la nu este \u00een cu pentru care o s\u0103 un', tr: 'bir ve bu i\u00e7in ile de da de\u011fil olarak en', vi: 'l\u00e0 c\u1ee7a v\u00e0 kh\u00f4ng c\u00f3 cho b\u1ea1n m\u1ed9t \u0111\u01b0\u1ee3c c\u00e1c', id: 'yang dan tidak untuk ini dari anda dengan di itu',
};
const LETTERS: [string, RegExp][] = [
  ['ja', /[\u3040-\u30ff]/g], ['ko', /[\uac00-\ud7a3]/g], ['zh', /[\u4e00-\u9fff]/g], ['th', /[\u0e00-\u0e7f]/g], ['he', /[\u0590-\u05ff]/g], ['ar', /[\u0600-\u06ff]/g], ['hi', /[\u0900-\u097f]/g], ['el', /[\u0370-\u03ff]/g],
  ['uk', /[\u0456\u0457\u0454\u0491]/g], ['ru', /[\u0400-\u04ff]/g],
];
/** The language an answer is written in, by its letters and its commonest words. Null when neither says. */
export function writtenIn(text: string): string | null {
  const t = text.slice(0, 4_000).toLowerCase(), letters = (t.match(/\p{L}/gu) ?? []).length;
  if (!letters) return null;
  for (const [lang, re] of LETTERS) if ((t.match(re) ?? []).length / letters > (lang === 'uk' ? 0.02 : lang === 'ja' ? 0.1 : 0.4)) return lang;
  const words = t.match(/\p{L}+/gu)!, score = Object.entries(COMMON).map(([lang, list]) => { const s = new Set(list.split(' ')); return [lang, words.filter((x) => s.has(x)).length] as const; }).sort((a, b) => b[1] - a[1]);
  return score[0]![1] >= Math.max(2, words.length * 0.08) ? score[0]![0] : null;
}

type Voice = { name: string; lang: string; localService: boolean; default?: boolean };
/** Voices some systems have for fun, and ones that sound like a machine from long ago. */
const ODD = /^(?:albert|bad news|bahh|bells|boing|bubbles|cellos|deranged|fred|good news|hysterical|jester|junior|kathy|organ|pipe organ|princess|ralph|superstar|trinoids|whisper|wobble|zarvox)\b/i;
const OLD = /^(?:eddy|flo|grandma|grandpa|reed|rocko|sandy|shelley)\b|espeak/i;
/** The best voice this device has of its own for a language, or null. A voice that is fetched from somewhere as it speaks
 * would send the answer there, so it never counts. */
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
export function toSay(text: string): string[] {
  const plain = text.replace(/^[ \t]*(```|~~~)[^\n]*\n[^]*?(?:^[ \t]*\1[^\n]*$|$(?![^]))/gm, 'There is code here.\n')
    .replace(/https?:\/\/(?:www\.)?([^\s/)\]]+)[^\s)\]]*/g, '$1').replace(/\[([^\]\n]{1,200})\]\(([^)\s]{1,400})\)/g, '$1');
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

type Speech = Pick<SpeechSynthesis, 'speak' | 'cancel'>;
/** Reads the lines out one after the other. What comes back stops it. */
export function readOut(speech: Speech, make: (line: string) => SpeechSynthesisUtterance, lines: readonly string[], onEnd: () => void): () => void {
  let i = 0, over = false, saying: SpeechSynthesisUtterance | null = null;
  const end = () => { if (!over) { over = true; saying = null; onEnd(); } };
  const next = () => {
    if (over) return;
    if (i >= lines.length) return end();
    // Held on to until it is through: some browsers forget one nobody holds, and never say that it ended.
    saying = make(lines[i++]!);
    saying.onend = next;
    saying.onerror = end;
    speech.speak(saying);
  };
  speech.cancel();
  next();
  return () => { if (!over) { end(); speech.cancel(); } };
}
