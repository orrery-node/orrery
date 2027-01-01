// `orrery batch requests.jsonl`: many requests out of one file, in the format OpenAI's Batch API takes, asked through the
// router on this computer and paid by its wallet, and the answers in one file, in the format that API gives back. Each
// answer is written down as it comes, so the same command goes on where the last one ended.
import { appendFileSync, closeSync, existsSync, openSync, readSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { request as overHttp } from 'node:http';
import { request as overHttps } from 'node:https';
import { basename, resolve } from 'node:path';
import { randomBytes } from 'node:crypto';
import { eachLine, jobOf, throughAll, type Whose } from './each.ts';
import { modelsOf, scattering } from './scattering.ts';
import { keeper } from './kept.ts';
import { called, type WalletKey } from './walletkey.ts';
import { walletIn } from './router/secrets.ts';
import { row, type Ink } from './provider/window.ts';

/** The most requests in one file, and what they may ask for: as OpenAI's Batch API has it, less what a router here does not serve. */
export const MOST_REQUESTS = 50_000;
export const TAKES = ['/v1/chat/completions', '/v1/embeddings', '/v1/responses'];
/** The most requests that go at the same time. */
export const MOST_AT_ONCE = 16;
/** Up to this many, every answer has a line of its own on the terminal. */
const SHOWN = 40;

type Json = Record<string, unknown>;
export type Req = { line: number; id: string; url: string; body: Json };
const isObject = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);

/** The lines of a file one after the other, so that a big one need not be in memory whole. */
export function* linesOf(path: string): Generator<string> {
  const fd = openSync(path, 'r'), buf = Buffer.allocUnsafe(1 << 20);
  let begun: Buffer[] = [];
  try {
    for (let n = 0; (n = readSync(fd, buf, 0, buf.length, null)) > 0;) {
      let from = 0;
      for (let at = buf.indexOf(10); at >= 0 && at < n; at = buf.indexOf(10, from)) {
        yield Buffer.concat([...begun, buf.subarray(from, at)]).toString('utf8');
        begun = [];
        from = at + 1;
      }
      begun.push(Buffer.from(buf.subarray(from, n)));
    }
  } finally {
    closeSync(fd);
  }
  const last = Buffer.concat(begun).toString('utf8');
  if (last) yield last;
}

const read = (line: string): unknown => { try { return JSON.parse(line); } catch { return undefined; } };

/** Every request in the file. One that could not be asked is said with its line, before anything is sent. */
export function requestsIn(path: string, model?: string): Req[] {
  const all: Req[] = [], ids = new Map<string, number>(), name = basename(path);
  let line = 0;
  const wrong = (why: string) => new Error(`line ${line} of ${name} ${why}. Nothing was sent`);
  let lines: Generator<string>;
  try { closeSync(openSync(path, 'r')); lines = linesOf(path); } catch { throw new Error(`${path} could not be opened`); }
  for (const raw of lines) {
    line++;
    const text = raw.replace(/^\ufeff/, '').trim();
    if (!text) continue;
    const r = read(text);
    if (!isObject(r)) throw wrong(line === 1 && text === '[' ? 'opens a list. A batch has one request on each line and no list around them' : 'is not a JSON object');
    const { custom_id: id, method, url = TAKES[0], body } = r;
    if (typeof id !== 'string' || !id) throw wrong('has no custom_id, the name its answer comes back under');
    if (ids.has(id)) throw wrong(`has the custom_id ${JSON.stringify(id)}, and so has line ${ids.get(id)}`);
    if (method !== undefined && method !== 'POST') throw wrong(`has the method ${JSON.stringify(method)}, and a batch takes POST`);
    if (typeof url !== 'string' || !TAKES.includes(url)) throw wrong(`asks for ${typeof url === 'string' ? url : JSON.stringify(url)}, and a batch takes ${TAKES.slice(0, -1).join(', ')} and ${TAKES.at(-1)}`);
    if (!isObject(body)) throw wrong('has no body');
    const said = url === TAKES[0] ? 'messages' : 'input', v = body[said];
    if (!(Array.isArray(v) ? v.length : said === 'input' && v)) throw wrong(`has no ${said} in its body`);
    if (!model && (typeof body.model !== 'string' || !body.model)) throw wrong('names no model. Put one in its body, or name one for all of them with --model');
    // An answer is written down whole, so none is streamed.
    const { stream: _s, stream_options: _o, ...rest } = body;
    ids.set(id, line);
    all.push({ line, id, url, body: { ...rest, model: model ?? body.model } });
    if (all.length > MOST_REQUESTS) throw new Error(`${name} has more than ${MOST_REQUESTS.toLocaleString('en-US')} requests in it. Split it into files of that many`);
  }
  if (!all.length) throw new Error(`${name} has no requests in it: one JSON object on each line, with a custom_id and a body`);
  return all;
}

/** What came back for a request: the router's answer, or its refusal, or nothing at all. */
export type Said = { status: number; body: unknown; headers: Record<string, string | string[] | undefined> };
export class Failed extends Error {
  constructor(readonly status: number | null, readonly body: unknown, message: string) { super(message); }
}

/** One request to the router here. There is no time limit on it: a home computer may write for minutes. */
export function send(router: string, url: string, body: unknown, headers: Record<string, string> = {}): Promise<Said> {
  const to = new URL(`${router.replace(/\/$/, '')}${url}`), words = Buffer.from(JSON.stringify(body));
  return new Promise((done, fail) => {
    const gone = () => fail(new Failed(null, null, `the router at ${to.origin} stopped answering`));
    const req = (to.protocol === 'https:' ? overHttps : overHttp)(to, { method: 'POST', headers: { ...headers, 'content-type': 'application/json', 'content-length': words.length } }, (res) => {
      const parts: Buffer[] = [];
      res.on('data', (d: Buffer) => parts.push(d)).on('error', gone).on('end', () => {
        const said = read(Buffer.concat(parts).toString('utf8')), status = res.statusCode ?? 0;
        if (status === 200 && isObject(said)) return done({ status, body: said, headers: res.headers });
        fail(new Failed(status, said ?? null, (said as { error?: { message?: string } } | undefined)?.error?.message ?? `the router answered with status ${status}`));
      });
    });
    req.on('error', gone).end(words);
  });
}

/** A line of the file that comes out, as OpenAI's Batch API writes it. */
export const answerLine = (id: string, a: { status: number; body: unknown } | { why: string }): Json => {
  const name = randomBytes(12).toString('hex');
  return { id: `batch_req_${name}`, custom_id: id, ...('why' in a
    ? { response: null, error: { code: 'no_answer', message: a.why } }
    : { response: { status_code: a.status, request_id: `req_${name}`, body: a.body }, error: null }) };
};

/** The file the answers go into. Requests it has an answer to are not asked again; those that failed are. */
export class Results {
  readonly done = new Set<string>();
  constructor(readonly path: string, ours: ReadonlySet<string>) {
    if (!existsSync(path)) return;
    const part = `${path}.part`;
    let line = 0, dropped = false, mine = 0, kept: string[] = [], size = 0;
    const flush = () => { if (kept.length) appendFileSync(part, kept.join('')); kept = []; size = 0; };
    writeFileSync(part, '');
    try {
      for (const raw of linesOf(path)) {
        line++;
        if (!raw.trim()) continue;
        const r = read(raw) as { custom_id?: unknown; response?: { status_code?: number } | null } | undefined;
        // The last line of a run that was cut off may be half of one.
        if (r === undefined && line > 1) { dropped = true; continue; }
        if (!isObject(r) || typeof r.custom_id !== 'string') throw new Error(`${path} is there already, and its line ${line} is not an answer of a batch. Name another file with --out`);
        if (ours.has(r.custom_id)) mine++;
        if (r.response?.status_code !== 200) { dropped = true; continue; }
        this.done.add(r.custom_id);
        kept.push(`${raw}\n`);
        if ((size += raw.length) > 1 << 22) flush();
      }
      if (line && !mine) throw new Error(`${path} is there already with the answers to other requests. Name another file with --out`);
      flush();
      if (dropped) renameSync(part, path);
    } finally {
      rmSync(part, { force: true });
    }
  }
  add(line: Json) { appendFileSync(this.path, `${JSON.stringify(line)}\n`); }
}

/** Every piece of text in a value, through `f`. What names a thing for a program, and not for a reader, stays as it is. */
const LEFT = new Set(['role', 'type', 'id', 'call_id', 'tool_call_id', 'model', 'object', 'finish_reason']);
const eachText = (v: unknown, f: (t: string) => string, key = ''): unknown =>
  typeof v === 'string' ? (LEFT.has(key) ? v : f(v))
    : Array.isArray(v) ? v.map((x) => eachText(x, f, key))
      : isObject(v) ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, eachText(x, f, k)])) : v;

/** A request with stand-ins for the names in it, and the way back for its answer. */
export function veiled(body: Json): { body: Json; back: (answer: unknown) => unknown; kept: number } {
  const k = keeper();
  // Once through all of it, so that somebody named at the end is known at the beginning too.
  eachText(body.messages, (t) => (k.out(t), t));
  const messages = eachText(body.messages, k.again) as { role?: string; content?: unknown }[], note = k.note(), first = messages[0];
  const told = !note ? messages : first?.role === 'system' && typeof first.content === 'string' ? [{ ...first, content: `${first.content}\n\n${note}` }, ...messages.slice(1)] : [{ role: 'system', content: note }, ...messages];
  return { body: { ...body, messages: told }, kept: k.list().length, back: (a) => eachText(a, k.whole) };
}

/** The words of an answer, for one line on a terminal. */
export function inShort(body: unknown): string {
  const b = body as { choices?: { message?: { content?: unknown; tool_calls?: { function?: { name?: string } }[] } }[]; data?: { embedding?: unknown[] }[]; output?: { content?: { text?: string }[] }[] };
  const m = b.choices?.[0]?.message, call = m?.tool_calls?.[0]?.function?.name;
  if (typeof m?.content === 'string' && m.content.trim()) return m.content.replace(/\s+/g, ' ').trim();
  if (call) return `calls ${call}`;
  if (b.data) return `${b.data.length} vector${b.data.length === 1 ? '' : 's'}`;
  return (b.output ?? []).flatMap((o) => o.content ?? []).map((c) => c.text ?? '').join(' ').replace(/\s+/g, ' ').trim();
}

/** What a failure says about the requests that are left. */
export const about = (e: Error): Whose => {
  const status = e instanceof Failed ? e.status : null;
  return status === 402 || status === 429 ? 'every file' : status !== null && status >= 400 && status < 500 ? 'this file' : 'who knows';
};

type Look = { said?: string; says?: string };
const span = (ms: number): string => (ms < 90_000 ? `${Math.max(1, Math.round(ms / 1000))} seconds` : ms < 5_400_000 ? `${Math.round(ms / 60_000)} minutes` : `${(ms / 3_600_000).toFixed(1)} hours`);
const units = (cost: unknown): number => Math.round(Number(cost ?? 0) * 1e6) || 0;
const plural = (n: number, one: string, more = `${one}s`): string => `${n.toLocaleString('en-US')} ${n === 1 ? one : more}`;

export type BatchOptions = { file: string; out: string; router: string; model?: string; budget?: string; atOnce: number; isPrivate?: boolean; keepNames?: boolean; check?: boolean; /** No node gets all of it. */ scatter?: boolean; pauseMs?: number };
export type BatchReport = { requests: number; had: number; answered: number; failed: number; left: number; paid: string; nodes: number; out: string; stopped: string | null };

/** Asks everything in the file that has no answer yet. `say` gets what a person at the terminal reads. */
export async function runBatch(o: BatchOptions, say: { row(label: string, text: string): void; line(at: string, id: string, text: string, longest: number): void; far?(text: string): void }): Promise<BatchReport> {
  if (resolve(o.file) === resolve(o.out)) throw new Error('--out names the file with the requests in it. The answers need one of their own');
  const all = requestsIn(o.file, o.scatter && o.model ? modelsOf(o.model) : o.model);
  const other = o.keepNames || o.check ? all.find((r) => r.url !== TAKES[0]) : undefined;
  if (other) throw new Error(`line ${other.line} asks for ${other.url}, and ${o.keepNames ? '--keep-names' : '--check'} goes with ${TAKES[0]}. Nothing was sent`);
  const drawn = o.keepNames ? all.find((r) => (r.body.messages as { content?: unknown }[]).some((m) => Array.isArray(m?.content) && m.content.some((p: { type?: string }) => p?.type !== 'text'))) : undefined;
  if (drawn) throw new Error(`line ${drawn.line} has a picture or a sound in it, and --keep-names finds names in text only. Nothing was sent`);
  // What opens a wallet goes to nobody. With --keep-names a stand-in goes in its place.
  let opens: WalletKey | null = null;
  const opening = o.keepNames ? undefined : all.find((r) => (opens = walletIn(r.body)));
  if (opening) throw new Error(`line ${opening.line} has what looks like ${called(opens!)} in it. Whoever reads it can empty the wallet, so nothing was sent. Take it out${opening.url === TAKES[0] ? ', or add --keep-names, and [key 1] goes in its place' : ''}`);
  const byId = new Map(all.map((r) => [r.id, r])), placeOf = new Map(all.map((r, i) => [r.id, i])), results = new Results(o.out, new Set(byId.keys()));
  const todo = all.filter((r) => !results.done.has(r.id)).map((r) => r.id), had = all.length - todo.length, longest = Math.max(...all.map((r) => r.id.length));
  const scatter = o.scatter && todo.length ? await scattering(o.router, all.length, basename(o.file)) : null;
  const headers = { ...jobOf('batch', o.budget, o.isPrivate), ...(o.check ? { 'x-orrery-check': '1' } : {}) };
  const failed = new Map<string, Failed>(), nobody = new Map<string, Failed>(), by = new Map<string, number>(), look: string[] = [];
  let spent = 0, answered = 0, kept = 0, tenth = 0;
  const began = Date.now();
  say.row('requests', `${all.length.toLocaleString('en-US')}${had ? `, and ${basename(o.out)} has the answers to ${had === all.length ? 'all of them' : had.toLocaleString('en-US')} already` : ''}${todo.length ? `. Each is sealed and asked on its own, ${o.atOnce === 1 ? 'one after the other' : `${Math.min(o.atOnce, todo.length)} at a time`}` : ''}`);
  const far = () => {
    if (todo.length <= SHOWN) return;
    const gone = answered + failed.size, left = todo.length - gone;
    if (say.far) return say.far(`${(had + gone).toLocaleString('en-US')} of ${all.length.toLocaleString('en-US')}   $${(spent / 1e6).toFixed(6)}${failed.size ? `   ${failed.size.toLocaleString('en-US')} failed` : ''}${left && gone >= 5 ? `   about ${span(((Date.now() - began) / gone) * left)} left` : ''}`);
    const now = Math.floor((gone / todo.length) * 10);
    if (now > tenth) { tenth = now; say.row('answered', `${(had + answered).toLocaleString('en-US')} of ${all.length.toLocaleString('en-US')}, $${(spent / 1e6).toFixed(6)}`); }
  };
  const asked = async (id: string) => {
    const q = byId.get(id)!, veil = o.keepNames ? veiled(q.body) : null, model = String(q.body.model), known = nobody.get(model);
    // A model nobody serves is not asked for a second time.
    if (known) throw known;
    let a: Said;
    try { a = await send(o.router, q.url, veil?.body ?? q.body, { ...headers, ...scatter?.on(placeOf.get(id)!) }); }
    catch (e) { if (e instanceof Failed && e.status === 404) nobody.set(model, e); throw e; }
    const body = veil ? veil.back(a.body) : a.body, node = String(a.headers['x-orrery-provider-name'] ?? a.headers['x-orrery-provider'] ?? 'this computer');
    results.add(answerLine(id, { status: 200, body }));
    failed.delete(id);
    answered++;
    kept += veil?.kept ?? 0;
    spent += units(a.headers['x-orrery-cost']);
    by.set(node, (by.get(node) ?? 0) + 1);
    const wants = (body as { orrery?: { check?: { second_look?: Look[] } } }).orrery?.check?.second_look ?? [];
    if (wants.length) look.push(`${id}: ${wants.slice(0, 3).map((w) => w.said ?? w.says ?? '').join(', ')}`);
    if (todo.length <= SHOWN) say.line(`${had + answered} of ${all.length}`, id, inShort(body), longest);
    far();
  };
  const one = async (id: string) => {
    try { await asked(id); } catch (e) {
      // Where the budget is spent the request is as good as it was, and it is asked the next time.
      if (e instanceof Failed && about(e) !== 'every file') failed.set(id, e);
      throw e;
    }
  };
  const stopped = todo.length ? await throughAll(todo, o.atOnce, one, {
    about, pauseMs: o.pauseMs,
    missed: (id, why) => {
      if (todo.length <= SHOWN) say.line('', id, why, longest);
      far();
    },
    again: (n, waits) => say.row('again', `${plural(n, 'request')} got no answer and ${n === 1 ? 'is' : 'are'} asked once more${waits ? `, in ${waits / 1000} seconds` : ''}`),
  }) : null;
  for (const [id, e] of failed) results.add(answerLine(id, e.status === null ? { why: e.message } : { status: e.status, body: e.body ?? { error: { message: e.message } } }));
  const left = todo.length - answered - failed.size, most = Math.max(0, ...by.values()), nodes = [...by.keys()].map(named);
  if (answered) say.row('paid', `$${(spent / 1e6).toFixed(6)} from your wallet, ${nodes.length === 1 ? `to ${nodes[0]}` : `to ${nodes.length} computers. None of them read more than ${most.toLocaleString('en-US')} of the ${answered.toLocaleString('en-US')}`}`);
  const went = await scatter?.went();
  if (went) say.row('scattered', went.said);
  if (answered && o.keepNames) say.row('kept here', kept ? `${plural(kept, 'name or number', 'names and numbers')}. The nodes read stand-ins` : 'nothing: no names or numbers were found');
  if (look.length) say.row('look at', `${plural(look.length, 'answer')} with something in ${look.length === 1 ? 'it' : 'them'} that is not in what was sent. ${look.slice(0, 5).join('. ')}${look.length > 5 ? `. And ${look.length - 5} more, under orrery.check` : ''}`);
  const whys = new Map<string, string[]>();
  for (const [id, e] of failed) whys.set(e.message, [...(whys.get(e.message) ?? []), id]);
  for (const [why, ids] of [...whys].sort((a, b) => b[1].length - a[1].length).slice(0, 3)) say.row('failed', `${ids.length > 3 ? plural(ids.length, 'request') : ids.join(', ')}: ${why.replace(/\.$/, '')}${nobody.size && [...nobody.values()].some((e) => e.message === why) ? '. --model <id> asks another one for all of them' : ''}`);
  if (answered || had || failed.size) say.row('answers', `${o.out}, ${plural(had + answered, 'answer')}${failed.size ? ` and ${plural(failed.size, 'failure')}` : ''}`);
  return { requests: all.length, had, answered, failed: failed.size, left, paid: (spent / 1e6).toFixed(6), nodes: by.size, out: o.out, stopped };
}

const named = (name: string): string => { try { return decodeURIComponent(name); } catch { return name; } };

/** What a person reads, on standard error. */
export function batchRows(ink: Ink, wide: number, tty: boolean): Parameters<typeof runBatch>[1] & { end(): void } {
  let open = false;
  const put = (t: string) => { process.stderr.write(`${open ? '\r\x1b[2K' : ''}${t}\n`); open = false; };
  return {
    row: (label, text) => put(row(label, text, wide, ink)),
    line: (at, id, text, longest) => put(eachLine(at, id, [text], wide, ink, longest)),
    ...(tty ? { far: (t: string) => { process.stderr.write(`${open ? '\r\x1b[2K' : ''}  ${t.slice(0, Math.max(10, wide - 3))}`); open = true; } } : {}),
    end: () => { if (open) process.stderr.write('\n'); open = false; },
  };
}
