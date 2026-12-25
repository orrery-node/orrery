// `orrery mcp --paid-by <site>`: a private model for an agent, with no wallet, no key and no router to start. The agent
// (Claude, Cursor, any MCP client) asks through its `ask` tool. The question is sealed on this computer to the node that
// answers, the site carries it there and pays, and what comes back to the agent is the answer.
import { NotRead, pagesSize, pagesWithin, shelfText, withPages, type Page, type Shelf } from './shelf.ts';

type Json = Record<string, unknown>;
type Answer = { ok: boolean; status: number; headers: { get(name: string): string | null }; json(): Promise<unknown> };
type Fetch = (url: string, init?: { method?: string; headers?: Record<string, string>; body?: string }) => Promise<Answer>;
type Said = { content: { type: 'text'; text: string }[]; isError?: boolean };
const say = (text: string, isError = false): Said => ({ content: [{ type: 'text', text }], ...(isError ? { isError } : {}) });

/** The two inputs `ask` has when this server was given a folder, in front of a site or of a router alike. */
export const FILE_INPUTS = {
  files: { type: 'array', items: { type: 'string' }, description: 'optional: files to put into the question, by the names the files tool lists. This server reads them and you do not see what is in them: you get the answer' },
  lines: { type: 'string', description: 'optional, with one file: only these lines of it, e.g. 1-80' },
};

/** What `ask` says about them to the agent that reads its description. */
export const FILE_LINE = ' Files named in "files" are read on this computer and go into the question: you get the answer and never see the file. Use that for a file the user wants kept from you.';

export const FILES_TOOL = {
  name: 'files',
  description: 'The files this server may put into a question: names and sizes, never what is in them. Name them in the "files" of ask, and the model that answers reads them while you see only its answer.',
  inputSchema: { type: 'object', properties: {} },
};

export function paidByTools(host: string, shelf?: Shelf) {
  return [
    {
      name: 'ask',
      description: `Ask a private model. The question is sealed on this computer to the key of the computer that answers. ${host} carries it there and pays for the answer, and cannot read it; the computer that answers reads the question and is not told who asked. No account and no API key. Use it for what the user wants answered without sending it to a hosted AI service.${shelf ? FILE_LINE : ''}`,
      inputSchema: {
        type: 'object',
        properties: {
          prompt: { type: 'string', description: 'what to ask. Each call stands alone, so put in everything the answer needs' },
          system: { type: 'string', description: 'optional system prompt' },
          model: { type: 'string', description: `optional: a model ${host} pays for, as the models tool lists them. It picks one when none is named` },
          max_tokens: { type: 'number', description: `optional: cap on the answer's length. ${host} has a cap of its own` },
          ...(shelf ? FILE_INPUTS : {}),
        },
        required: ['prompt'],
      },
    },
    { name: 'models', description: `The models ${host} pays for answers from right now.`, inputSchema: { type: 'object', properties: {} } },
    ...(shelf ? [FILES_TOOL] : []),
  ];
}

/** What the largest sealed box has room for beside a question. */
const LARGEST = 60_000;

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

/** One call of a tool, when a site pays. `router` is the address on this computer that seals (`paidRouter`). */
export async function paidByCall(name: string, a: Json, router: string, fetchFn: Fetch, host: string, shelf?: Shelf): Promise<Said> {
  if (name === 'files' && shelf) return say(shelfText(shelf.list()));
  if (name === 'models') {
    const r = await fetchFn(`${router}/v1/models`), j = (await r.json()) as { data?: { id: string }[]; error?: { message?: string } };
    if (!r.ok) return say(`${host} did not say which models it pays for: ${j.error?.message ?? r.status}`, true);
    return say(j.data?.length ? `${j.data.map((m) => m.id).join('\n')}\n\n${host} pays for these. Without a model it picks one` : `no node can answer for ${host} right now. Try again in a minute`);
  }
  if (name !== 'ask') return say(`${name} needs a router of your own: ${host} pays for answers to ask, and for nothing else`, true);
  if (typeof a.prompt !== 'string' || !a.prompt.trim()) return say('ask needs a prompt', true);
  const whole = asksFiles(a) ? await shelfFor(shelf).read(a.files, a.lines) : null, prompt = a.prompt;
  const messages = (pages: Page[] | null) => [...(typeof a.system === 'string' && a.system ? [{ role: 'system', content: a.system }] : []), { role: 'user', content: pages ? withPages(prompt, pages) : prompt }];
  const cap = Number(a.max_tokens), body = (pages: Page[] | null) => ({ ...(typeof a.model === 'string' && a.model.trim() ? { model: a.model.trim() } : {}), messages: messages(pages), ...(cap > 0 ? { max_tokens: Math.floor(cap) } : {}) });
  const ask = (pages: Page[] | null) => fetchFn(`${router}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body(pages)) });
  let { pages: sent, said: parts } = whole ? pagesWithin(prompt, whole, LARGEST) : { pages: null, said: [] as string[] }, r = await ask(sent);
  // Files longer than the site carries: the parts closest to the question go. A box has one size and the site another, so
  // it can take a second look; nothing was sealed and nothing sent before it fits.
  for (let i = 0; i < 3 && sent && !r.ok; i++) {
    const over = Number(r.headers.get('x-orrery-over')), room = pagesSize(sent) - over - 160 * sent.length;
    if (!(over > 0) || room < 400) break;
    ({ pages: sent, said: parts } = pagesWithin(prompt, whole!, room));
    r = await ask(sent);
  }
  const j = (await r.json()) as { model?: string; choices?: { message?: { content?: string }; finish_reason?: string }[]; usage?: { completion_tokens?: number }; error?: { message?: string } };
  if (!r.ok) return say(`no answer: ${j.error?.message ?? r.status}`, true);
  const one = j.choices?.[0], answer = one?.message?.content?.trim() ?? '', out = one?.finish_reason === 'length';
  const cut = out ? `\n— the answer reached its cap${j.usage?.completion_tokens ? ` of ${j.usage.completion_tokens} tokens` : ''} and stops there` : '';
  return say(`${answer || (out ? '(no answer: the model used its whole cap before it wrote one. A reasoning model thinks first and that counts)' : '(the model returned an empty answer)')}\n\n${carriedLines(r, j.model, host)}${parts.map((p) => `\n— ${p}`).join('')}${cut}`);
}

export const asksFiles = (a: Json) => a.files !== undefined || a.lines !== undefined;

/** The folder this server was given, or in words that there is none. */
export function shelfFor(shelf: Shelf | undefined): Shelf {
  if (!shelf) throw new NotRead('this server was not given a folder to read files from. Its owner starts it with --files <folder>');
  return shelf;
}
