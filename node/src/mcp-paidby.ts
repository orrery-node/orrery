// `orrery mcp --paid-by <site>`: a private model for an agent, with no wallet, no key and no router to start. The agent
// (Claude, Cursor, any MCP client) asks through its `ask` tool. The question is sealed on this computer to the node that
// answers, the site carries it there and pays, and what comes back to the agent is the answer.
import { lookedLine, lookUp } from './amounts.ts';
import { datedLine, lookUpDays } from './days.ts';
import { lookUpQuotes, quotedLine } from './quotes.ts';
import { pictureIn, ratioOf } from './drawing.ts';
import type { AgentKeeper } from './kept.ts';
import { aboutFolder, asksFolder, DATES_TOOL, datesIn } from './mcp-folder.ts';
import { NOTES_INPUT, NOTES_LINE, ownLines } from './mcp-notes.ts';
import type { Note } from './notes.ts';
import { asksPage, PAGE_INPUT, PAGE_LINE, unaddressed, webFor, type Web } from './mcp-web.ts';
import { SITE_PARTS } from './folders.ts';
import { asLinked, LINK_INPUT, linkLine, noLinkFor } from './sending.ts';
import { NotRead, pagesSize, pagesWithin, shelfText, withPages, type Page, type Shelf } from './shelf.ts';
import { walletSaid } from './walletkey.ts';

type Json = Record<string, unknown>;
type Answer = { ok: boolean; status: number; headers: { get(name: string): string | null }; json(): Promise<unknown> };
type Fetch = (url: string, init?: { method?: string; headers?: Record<string, string>; body?: string }) => Promise<Answer>;
type Said = { content: ({ type: 'text'; text: string } | { type: 'image'; data: string; mimeType: string })[]; isError?: boolean };
const say = (text: string, isError = false): Said => ({ content: [{ type: 'text', text }], ...(isError ? { isError } : {}) });

/** The two inputs `ask` has when this server was given a folder, in front of a site or of a router alike. */
export const FILE_INPUTS = {
  files: { type: 'array', items: { type: 'string' }, description: 'optional: files to put into the question, by the names the files tool lists. This server reads them and you do not see what is in them: you get the answer' },
  lines: { type: 'string', description: 'optional, with one file: only these lines of it, e.g. 1-80' },
  was: { type: 'string', description: 'optional, with one file that is a contract somebody sent back: the name of the version before it. This computer finds the words that were changed, taken out and added, and the model that answers reads them on top of the newer version' },
  folder: { type: 'string', description: 'optional, in place of files: "." for everything this server was given, or a folder in it. This computer reads and searches every paper in there and puts only the parts closest to the prompt into the question. The answer says which file each thing is from' },
};

/** What `ask` says about them to the agent that reads its description. */
export const FILE_LINE = ' Files named in "files" are read on this computer and go into the question: you get the answer and never see the file. Use that for a file the user wants kept from you. For a contract that came back changed, name the version before it in "was". When the question is about many files, or you do not know which one says it, put "." in "folder": this computer searches them all and sends the parts that are close to the question.';

export const FILES_TOOL = {
  name: 'files',
  description: 'The files this server may put into a question: names and sizes, never what is in them. Name them in the "files" of ask, and the model that answers reads them while you see only its answer.',
  inputSchema: { type: 'object', properties: {} },
};

/** What `ask` says to the agent when this server was started with --keep-names. */
export const KEEP_LINE = ' Names, companies, emails, phone numbers, addresses and account numbers, in the files and in your own words, stay on this computer: the model reads stand-ins such as Person A, and where its answer speaks of somebody you did not name yourself, you read the stand-in too. Leave stand-ins as they are.';

export const SAVE_TOOL = {
  name: 'save',
  description: 'Writes a new file for the user into the folder this server was given, with the real names and numbers put back where your text has stand-ins such as Person A. You do not see the result. It never writes over a file.',
  inputSchema: {
    type: 'object',
    properties: { name: { type: 'string', description: 'a plain name that ends in .md, .txt or .csv, e.g. reply.md' }, text: { type: 'string', description: 'the whole text, with the stand-ins written exactly as you were given them' } },
    required: ['name', 'text'],
  },
};

/** One call of `save`. */
export function saveCall(a: Json, shelf: Shelf, kept: AgentKeeper): Said {
  if (typeof a.text !== 'string') return say('save needs a name and a text', true);
  const n = kept.standing(a.text), as = shelf.save(a.name, kept.whole(a.text));
  return say(`saved as ${as}${n ? `, with ${n === 1 ? 'one stand-in' : `${n} stand-ins`} turned back into what ${n === 1 ? 'it stands' : 'they stand'} for` : '. No stand-in was in it'}. The user can open it in the folder; tell them its name`);
}

export function paidByTools(host: string, shelf?: Shelf, keeps = false, web = false, notes = false) {
  return [
    {
      name: 'ask',
      description: `Ask a private model. The question is sealed on this computer to the key of the computer that answers. ${host} carries it there and pays for the answer, and cannot read it; the computer that answers reads the question and is not told who asked. No account and no API key. Use it for what the user wants answered without sending it to a hosted AI service.${shelf ? FILE_LINE : ''}${web ? PAGE_LINE : ''}${notes ? NOTES_LINE : ''}${keeps ? KEEP_LINE : ''}`,
      inputSchema: {
        type: 'object',
        properties: {
          prompt: { type: 'string', description: 'what to ask. Each call stands alone, so put in everything the answer needs' },
          system: { type: 'string', description: 'optional system prompt' },
          model: { type: 'string', description: `optional: a model ${host} pays for, as the models tool lists them. It picks one when none is named` },
          max_tokens: { type: 'number', description: `optional: cap on the answer's length. ${host} has a cap of its own` },
          ...LINK_INPUT,
          ...(shelf ? FILE_INPUTS : {}),
          ...(web ? PAGE_INPUT : {}),
          ...(notes ? NOTES_INPUT : {}),
        },
        required: ['prompt'],
      },
    },
    { name: 'models', description: `The models ${host} pays for answers from right now.`, inputSchema: { type: 'object', properties: {} } },
    {
      name: 'draw',
      description: `Have a picture drawn from words. They are sealed on this computer to the one that draws, ${host} carries them there and pays, and the picture comes back sealed. A site pays for a few a day, so write the whole description before you ask.${shelf ? ' With save_as it is kept in the folder this server was given.' : ''}`,
      inputSchema: {
        type: 'object',
        properties: {
          prompt: { type: 'string', description: 'what it should show: the subject, the place, the light, the style' },
          shape: { type: 'string', description: 'optional: wide, square or tall, or a ratio such as 3:2. Wide when not given' },
          ...(shelf ? { save_as: { type: 'string', description: 'optional: a plain name for the file, e.g. hero.jpg. Nothing is written over' } } : {}),
        },
        required: ['prompt'],
      },
    },
    ...(shelf ? [FILES_TOOL, DATES_TOOL] : []),
    ...(shelf && keeps ? [SAVE_TOOL] : []),
  ];
}

/** What the largest sealed box has room for beside a question. */
export const LARGEST = 60_000;

const nodeName = (r: Answer) => {
  const raw = r.headers.get('x-orrery-provider-name'), who = r.headers.get('x-orrery-provider');
  let name = raw ?? '';
  try { name = decodeURIComponent(name); } catch { /* as it came */ }
  return name && who ? `${name} (${who.slice(0, 6)}…)` : name || (who ? `${who.slice(0, 6)}…` : 'a node');
};

/** The lines under an answer a site carried: who answered, who paid, and who could read what. */
export function carriedLines(r: Answer, model: string | undefined, host: string): string {
  const cost = r.headers.get('x-orrery-cost'), tx = r.headers.get('x-orrery-charged');
  const paid = tx ? `$${cost ?? '?'} paid from your wallet to ${host} (${tx})` : `${cost ? `$${cost} ` : ''}paid by ${host}`;
  return `— answered by ${nodeName(r)}${model ? ` with ${model}` : ''}, ${paid}\n— sealed on this computer to the key of the node that answered: ${host} carried a box it cannot open, and the node was not told who asked`;
}

/** One call of `draw`. */
async function drawCall(a: Json, router: string, fetchFn: Fetch, host: string, shelf?: Shelf, kept?: AgentKeeper): Promise<Said> {
  if (typeof a.prompt !== 'string' || !a.prompt.trim()) return say('draw needs a prompt: what the picture should show', true);
  const shape = typeof a.shape === 'string' && a.shape.trim() ? a.shape.trim() : undefined;
  let ratio: string;
  try { ratio = ratioOf(shape); } catch (e) { return say((e as Error).message, true); }
  const words = kept ? kept.ask([a.prompt], null, '').words[0] : a.prompt;
  const r = await fetchFn(`${router}/v1/images/generations`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model: 'auto', prompt: words, aspect_ratio: ratio }) });
  const j = (await r.json()) as { model?: string; error?: { message?: string } }, got = r.ok ? pictureIn(j) : null;
  if (!got) return say(`no picture: ${j.error?.message ?? r.status}`, true);
  let where = '';
  if (shelf && a.save_as !== undefined && a.save_as !== null && a.save_as !== '') {
    // It is drawn and paid for by now, so a name that can't be used is said beside it.
    try { where = `saved as ${shelf.keep(a.save_as, got.bytes, got.ext)} in the folder this server was given\n\n`; } catch (e) { where = `not saved: ${(e as Error).message}\n\n`; }
  }
  return { content: [{ type: 'image', data: got.bytes.toString('base64'), mimeType: got.type }, { type: 'text', text: `${where}${carriedLines(r, j.model, host).replace('answered by', 'drawn by').replace('the node that answered', 'the node that drew it')}` }] };
}

/** One call of a tool, when a site pays. `router` is the address on this computer that seals (`paidRouter`). */
export async function paidByCall(name: string, a: Json, router: string, fetchFn: Fetch, host: string, shelf?: Shelf, kept?: AgentKeeper, web?: Web, notes?: () => Note[]): Promise<Said> {
  if (name === 'files' && shelf) return say(shelfText(shelf.list()));
  if (name === 'dates' && shelf) return say(await datesIn(a, shelf));
  if (name === 'save' && shelf && kept) return saveCall(a, shelf, kept);
  if (name === 'models') {
    const r = await fetchFn(`${router}/v1/models`), j = (await r.json()) as { data?: { id: string }[]; error?: { message?: string } };
    if (!r.ok) return say(`${host} did not say which models it pays for: ${j.error?.message ?? r.status}`, true);
    return say(j.data?.length ? `${j.data.map((m) => m.id).join('\n')}\n\n${host} pays for these. Without a model it picks one` : `no node can answer for ${host} right now. Try again in a minute`);
  }
  if (name === 'draw') return drawCall(a, router, fetchFn, host, shelf, kept);
  if (name !== 'ask') return say(`${name} needs a router of your own: ${host} pays for answers to ask and for pictures, and for nothing else`, true);
  if (typeof a.prompt !== 'string' || !a.prompt.trim()) return say('ask needs a prompt', true);
  const linked = a.link === true, none = noLinkFor(a, !!kept);
  if (none) return say(none, true);
  if (linked) a = { ...a, prompt: asLinked(a.prompt) };
  const all = asksFolder(a) ? await aboutFolder(a, shelfFor(shelf), kept) : null;
  const read = all ? null : await beside(a, shelf, web);
  if (asksPage(a)) a = unaddressed(a);
  // What the user keeps about themselves never goes into a link for somebody else.
  const mine = ownLines(a, !all && !read && !linked, notes);
  const veiled = all ? undefined : kept?.ask([String(a.prompt), typeof a.system === 'string' ? a.system : ''], read, mine.under);
  const whole = veiled ? veiled.pages : read, asked = veiled ? veiled.words[0] : String(a.prompt), system = veiled ? veiled.words[1] : a.system, prompt = `${asked}${veiled ? veiled.under : mine.under}${veiled?.note ? `\n\n${veiled.note}` : ''}`;
  const messages = (pages: Page[] | null) => [...(typeof system === 'string' && system ? [{ role: 'system', content: system }] : []), { role: 'user', content: pages ? withPages(prompt, pages) : prompt }];
  /** The question with what goes beside it, in so many bytes: what goes, how long it is, and what the names over it take. */
  const lay = (room: number): { messages: Json[]; bytes: number; spare: number; parts: string[] } => {
    if (all) return { ...all.out(room), spare: 160, parts: [] };
    const { pages, said } = whole ? pagesWithin(asked, whole, room) : { pages: null, said: [] };
    return { messages: messages(pages), bytes: pages ? pagesSize(pages) : 0, spare: 160 * (pages?.length ?? 0), parts: said };
  };
  const cap = Number(a.max_tokens), ask = (messages: Json[]) => fetchFn(`${router}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...(typeof a.model === 'string' && a.model.trim() ? { model: a.model.trim() } : {}), messages, ...(linked ? { signed: true } : {}), ...(cap > 0 ? { max_tokens: Math.floor(cap) } : {}) }) });
  let now = lay(all ? SITE_PARTS : LARGEST);
  const wallet = walletSaid(now.messages.map((m) => m.content), ' Ask again without it.');
  if (wallet) return say(wallet.message, true);
  let r = await ask(now.messages);
  // Files longer than the site carries: the parts closest to the question go. A box has one size and the site another, so
  // it can take a second look; nothing was sealed and nothing sent before it fits.
  for (let i = 0; i < 3 && now.bytes && !r.ok; i++) {
    const over = Number(r.headers.get('x-orrery-over')), room = now.bytes - over - now.spare;
    if (!(over > 0) || room < 400) break;
    now = lay(room);
    r = await ask(now.messages);
  }
  const j = (await r.json()) as { model?: string; signed?: unknown; choices?: { message?: { content?: string }; finish_reason?: string }[]; usage?: { completion_tokens?: number }; error?: { message?: string } };
  if (!r.ok) return say(`no answer: ${j.error?.message ?? r.status}${mine.line}`, true);
  const back = veiled?.back ?? ((t: string) => t), one = j.choices?.[0], own = one?.message?.content?.trim() ?? '', answer = all ? all.answer(own) : back(own), out = one?.finish_reason === 'length';
  const cut = out ? `\n— the answer reached its cap${j.usage?.completion_tokens ? ` of ${j.usage.completion_tokens} tokens` : ''} and stops there` : '';
  return say(`${answer || (out ? '(no answer: the model used its whole cap before it wrote one. A reasoning model thinks first and that counts)' : '(the model returned an empty answer)')}\n\n${carriedLines(r, j.model, host)}${all ? all.under(own) : `${foundIn(read)}${sumsIn(answer, read, String(a.prompt))}${back(quotesIn(own, whole, asked))}`}${now.parts.map((p) => `\n— ${back(p)}`).join('')}${cut}${linked && answer ? await linkLine(r.headers, [j.model], prompt, one?.message?.content ?? '', j.signed, now.messages) : ''}${mine.line}${kept ? kept.line(!!shelf) : ''}`);
}

export const asksFiles = (a: Json) => a.files !== undefined || a.lines !== undefined || a.was !== undefined;
/** What goes beside a question: the files the agent named, and a web page. A client may fill in every input it knows, so
 * next to a page an empty one counts for none. */
export async function beside(a: Json, shelf?: Shelf, web?: Web): Promise<Page[] | null> {
  if (!asksPage(a)) return asksFiles(a) ? shelfFor(shelf).read(a.files, a.lines, a.was) : null;
  const [files, lines, was] = [a.files, a.lines, a.was].map((v) => (v === null || v === '' || (Array.isArray(v) && !v.length) ? undefined : v));
  const site = webFor(web), own = asksFiles({ files, lines, was }) ? await shelfFor(shelf).read(files, lines, was) : [];
  return [...own, await site.page(a.page)];
}
/** Where the model read what this computer looks up. */
const placeOf = (pages: Page[]): string => (pages.every((p) => p.web) ? 'on the page' : pages.some((p) => p.web) ? 'in the files or on the page' : pages.length > 1 ? 'in the files' : 'in the file');
/** What this computer found in the files by itself, as lines under an answer. */
export const foundIn = (pages: Page[] | null) => (pages ?? []).map((p) => (p.found ? `\n— ${p.found}` : '')).join('');

/** The amounts of money in an answer that are not in the files it is about. The agent has not seen those, so it is told. */
export function sumsIn(answer: string, pages: Page[] | null, asked: string): string {
  const words = pages?.map((p) => p.text).join('\n') ?? '', looked = pages ? lookUp(answer, words, words, asked) : null;
  return looked ? `\n\u2014 ${lookedLine(looked, placeOf(pages!), 'this computer')}` : '';
}

/** Whether what an answer quotes is in the files word for word, and where its dates come from. `own`: the answer as the model wrote it, and `pages` as the
 * model read them, so that with stand-ins no real name comes along. */
export function quotesIn(own: string, pages: Page[] | null, asked: string): string {
  if (!pages) return '';
  const text = pages.map((p) => p.text).join('\n'), place = placeOf(pages), quoted = lookUpQuotes(own, text), dated = lookUpDays(own, text, text, asked);
  return `${quoted ? `\n\u2014 ${quotedLine(quoted, place)}` : ''}${dated ? `\n\u2014 ${datedLine(dated, place)}` : ''}`;
}

/** The folder this server was given, or in words that there is none. */
export function shelfFor(shelf: Shelf | undefined): Shelf {
  if (!shelf) throw new NotRead('this server was not given a folder to read files from. Its owner starts it with --files <folder>');
  return shelf;
}
