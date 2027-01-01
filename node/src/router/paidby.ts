// `orrery router --paid-by <site>`: the address AI tools already use, http://127.0.0.1:7171/v1, with no wallet behind it.
// A tool on this computer asks here as it would ask any OpenAI-compatible API. This process seals the request to the node
// that will answer, whose key it reads in the node's listing on Solana, and the site named with --paid-by carries the box
// there and pays (`orrery desk`). So a team needs one wallet, not one each: the site sees who asks and a box it cannot open,
// the node reads the request and does not see who asked.
//
// Only what travels in one box and comes back as an answer to pay for goes this way: chat, in the three forms tools speak,
// and a picture, asked for the way OpenAI's libraries do.
// Nothing asked or answered is written down here.
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { APART, askSealed, BOXES, BOX_BYTES, costOfBill, count, keyFor, namedBy, plain, roomIn, SiteSaid, tokensOf, type Get, type Target, type Through } from '../ask.ts';
import { KeyBook } from '../desk/key.ts';
import { drawSite, MOST_WORDS, ratioOf, ratioOfSize } from '../drawing.ts';
import { estimateInputTokens } from '../pricing.ts';
import { apiPath } from './api-path.ts';
import { handsTools } from '../provider/tools.ts';
import type { Short } from '../provider/window.ts';
import { sseFrame } from '../sse.ts';
import { TYPED, type Purse } from '../x402.ts';
import { anthropicError, AnthropicStream, toMessage, toOpenAI, type Chunk } from './anthropic.ts';
import { withoutIdentity } from './identity.ts';
import { ResponsesStream, responsesToChat } from './responses.ts';
import { assemble, billedUsage, nameHeader } from './server.ts';
import { answerCheck, asksCheck, checkFrame, checkHeaders, checkLine, type AnswerCheck } from './answercheck.ts';
import { asksReceipt, receiptFrame } from './streamreceipt.ts';
import { gathering, type Recorder } from '../record.ts';

type Json = Record<string, unknown>;
type Form = 'chat' | 'anthropic' | 'responses';
const FORMS: Record<string, Form> = { '/v1/chat/completions': 'chat', '/v1/messages': 'anthropic', '/v1/responses': 'responses' };
/** The most of a request that is read before it is refused: nothing near it fits a box. */
const MOST_READ = 4 * 1024 * 1024;

export type PaidBy = Omit<Through, 'get' | 'pay'> & {
  get: Get;
  /** Pays the site for each answer, when it charges for them. */
  purse?: Purse;
  /** What the site answers with right now: the ids of its models. */
  models: () => Promise<string[]>;
  /** Keeps every answer in a file, signed by the computer that gave it (record.ts). */
  record?: Recorder;
  /** The model every request goes to, whatever the tool names, `auto` for any; otherwise the one it names. */
  model?: string;
  /** A sentence for a log, and what a terminal's window shows in its place. */
  log(line: string, short?: Short): void;
};

/** A refusal in words, with the status and the code a tool acts on. */
class No extends Error {
  /** `over`: by how many bytes the request was too long. */
  constructor(readonly status: number, readonly code: string, message: string, readonly over = 0) { super(message); }
}
/** Beside a request that was too long: how many bytes of it have to go. */
export const OVER_HEADER = 'x-orrery-over';

/** What a request asks for that only a router that reads the network itself can promise, in words; null for one that asks
 * for nothing of the kind. It is refused then, never sent without. */
function promiseAsked(req: IncomingMessage, model: string): string | null {
  const h = req.headers, on = (k: string) => h[k] !== undefined && String(h[k]).trim() !== '0', keys = [h.authorization, h['x-api-key']].map((k) => String(k ?? '').trim());
  if (/:(private|privacy)$/.test(model) || h['x-orrery-route'] === 'privacy' || keys.some((k) => /\/private$/.test(k)) || ['x-orrery-task-private', 'x-orrery-task-images', 'x-orrery-enclave-key', 'x-orrery-enclave-image'].some(on)) return 'an enclave whose hardware report was checked';
  if (/:lan$/.test(model) || on('x-orrery-lan-only')) return 'a node on this network';
  return on('x-orrery-provider') ? 'one node by name' : null;
}

const readJson = async (req: IncomingMessage): Promise<Json> => {
  const parts: Buffer[] = [];
  let n = 0;
  for await (const c of req) if ((n += (c as Buffer).length) <= MOST_READ) parts.push(c as Buffer);
  if (n > MOST_READ) throw new No(413, 'context_length_exceeded', `this request is ${count(n)} bytes, and one sealed box holds ${count(BOXES.at(-1)!)} at the most. Your own router takes a request of any length`);
  try {
    const j = JSON.parse(Buffer.concat(parts).toString('utf8')) as unknown;
    if (j && typeof j === 'object' && !Array.isArray(j)) return j as Json;
  } catch { /* said below */ }
  throw new No(400, 'invalid_request', 'the request is not a JSON object');
};

/** The request as it goes into the box: nothing that says who asks, and nothing meant for this process. */
function forNode(body: Json, model: string, longest: number, sign = false): Buffer {
  const { model: _m, stream: _s, stream_options: _o, max_tokens, max_completion_tokens, n: _n, store: _st, orrery: _p, ...rest } = withoutIdentity(body) as Json;
  const asked = Number(max_completion_tokens ?? max_tokens);
  return Buffer.from(JSON.stringify({ model, stream: true, max_tokens: asked > 0 ? Math.min(Math.floor(asked), longest) : longest, apart: APART, ...rest, ...(sign ? { signed: true } : {}) }));
}

/** Whether a chunk says something: words, a call, or that the answer is over. Over because it was full is no answer when
 * nothing came before it: the model spent all it may write on thinking. */
const says = (c: Chunk): boolean => !!c.choices?.some((x) => (typeof x.delta?.content === 'string' && x.delta.content.trim()) || x.delta?.tool_calls?.length || (x.finish_reason && x.finish_reason !== 'length'));

/** One answer on its way to a tool, in the form it asked in. */
class Reply {
  /** Every chunk of an answer that is not streamed, and the first ones of one that is, until it says something: up to
   * there another node can still be asked. */
  private chunks: Chunk[] = [];
  private readonly id: string;
  private turned: AnthropicStream | ResponsesStream | null = null;
  /** What was said so far in a streamed answer that is to be checked: its chunks are gone by the time it ends. */
  private text = '';
  /** The node's signature under its answer, for a tool that asked for one (signed.ts). */
  private signed: unknown;
  /** All that one node said, with what it signed under it. */
  private said = gathering();
  begun = false;

  constructor(private readonly res: ServerResponse, private readonly form: Form, private readonly body: Json, private readonly host: string, private readonly receipt: boolean, private readonly checks: ((c: AnswerCheck) => void) | null = null, private readonly t0 = Date.now()) {
    this.id = form === 'anthropic' ? `msg_${t0.toString(36)}` : form === 'responses' ? `resp_${t0.toString(36)}` : `chatcmpl-${t0}`;
  }

  private headers(n: Target) {
    return { 'x-orrery-provider': n.address, 'x-orrery-provider-name': nameHeader(n.name), 'x-orrery-privacy': 'sealed to the node\'s key', 'x-orrery-paid-by': this.host, ...(this.checks && this.form !== 'chat' ? checkHeaders({ none: 'chat-only' }) : {}) };
  }

  /** The answer held against what the tool sent, when it asked for that. */
  private checked(answer: string): AnswerCheck | null {
    if (!this.checks || this.form !== 'chat') return null;
    const c = answerCheck(answer, this.body);
    this.checks(c);
    return c;
  }

  /** One frame, as it opened: a chunk, or several in a list when they left the node on one beat. */
  frame(n: Target, opened: string): void {
    const j = JSON.parse(opened) as Chunk | Chunk[];
    for (const c of Array.isArray(j) ? j : [j]) {
      const { usage: _u, ...rest } = c as Chunk & { usage?: unknown; signed?: unknown };
      if (rest.signed !== undefined) this.signed = rest.signed;
      this.said.take(rest);
      if (!rest.choices?.length) continue;
      if (!this.begun) this.chunks.push(rest);
      if (this.body.stream !== true || (!this.begun && !says(rest))) continue;
      if (this.begun) this.pass(n, rest); else this.begin(n);
    }
  }

  private begin(n: Target): void {
    this.begun = true;
    this.res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', ...this.headers(n) });
    if (this.form !== 'chat') {
      const emit = (event: string, d: Json) => void this.res.write(`event: ${event}\ndata: ${JSON.stringify(d)}\n\n`);
      this.turned = this.form === 'anthropic' ? new AnthropicStream(emit, this.id, n.model, estimateInputTokens(this.body)) : new ResponsesStream(emit, this.id, n.model);
      this.turned.start();
    }
    for (const first of this.chunks.splice(0)) this.pass(n, first);
  }

  private pass(n: Target, c: Chunk): void {
    if (this.checks) for (const x of c.choices ?? []) if (typeof x.delta?.content === 'string') this.text += x.delta.content;
    if (this.turned) this.turned.chunk(c); else this.res.write(sseFrame(JSON.stringify({ ...c, model: n.model })));
  }

  /** For the record. */
  get given(): { answer: string; calls: ReturnType<typeof gathering>['calls']; signed: unknown } | null {
    return this.said.empty ? null : { answer: this.said.text, calls: this.said.calls, signed: this.signed };
  }

  /** The signature, for a tool that asked for one: another may not know what to make of it. */
  private get mark(): unknown {
    return this.body.signed === true ? this.signed : undefined;
  }

  /** Whether nothing came that a tool can use. */
  get empty(): boolean {
    return !this.begun && !this.chunks.some(says);
  }

  /** Whether the model wrote all it may and none of it was an answer. */
  get allThinking(): boolean {
    return this.empty && this.chunks.some((c) => c.choices?.some((x) => x.finish_reason === 'length'));
  }

  /** What a node said so far, to be handed over later if nobody says more. */
  kept(...bill: Parameters<Reply['end']>): () => void {
    const { chunks, signed } = this;
    return () => {
      this.chunks = chunks;
      this.signed = signed;
      this.end(...bill);
    };
  }

  /** What a node said before it stopped is dropped: the next one answers from the start. */
  again(): void {
    this.chunks = [];
    this.signed = undefined;
    this.said = gathering();
  }

  end(n: Target, input: number, output: number, cost: string | null, charged?: string): void {
    const usage = { ...billedUsage(input, output, cost ?? '0'), paid_by: this.host };
    if (this.body.stream === true) {
      if (!this.begun) this.begin(n);
      if (this.turned) this.turned.finish(input, output);
      else {
        const check = this.checked(this.text);
        if (check) this.res.write(checkFrame(check, { id: this.id, created: Math.floor(this.t0 / 1000), model: n.model }));
        if (this.mark) this.res.write(sseFrame(JSON.stringify({ model: n.model, choices: [], signed: this.mark })));
        if ((this.body.stream_options as { include_usage?: boolean } | undefined)?.include_usage === true) this.res.write(sseFrame(JSON.stringify({ id: this.id, object: 'chat.completion.chunk', created: Math.floor(this.t0 / 1000), model: n.model, choices: [], usage })));
        if (this.receipt) this.res.write(receiptFrame({ node: n.name, provider: n.address, model: n.model, cost: cost ?? '0.000000', ttftMs: 0, wire: true, paidBy: this.host }));
        this.res.write(sseFrame('[DONE]'));
      }
      return void this.res.end();
    }
    const headers = { 'content-type': 'application/json', ...this.headers(n), ...(cost ? { 'x-orrery-cost': cost } : {}), ...(charged ? { 'x-orrery-charged': charged } : {}) };
    const said = this.form === 'chat' ? assemble(this.chunks as Json[], n.model, input, output) : null;
    const check = said && this.checked(said.choices[0]?.message.content ?? '');
    const whole = this.form === 'anthropic' ? toMessage(this.chunks, this.id, n.model, input, output)
      : this.form === 'responses' ? this.chunks.reduce((r, c) => (r.chunk(c), r), new ResponsesStream(null, this.id, n.model)).finish(input, output)
        : { ...said, usage, ...(check ? { orrery: { check } } : {}), ...(this.mark ? { signed: this.mark } : {}) };
    this.res.writeHead(200, { ...headers, ...(check ? checkHeaders(check) : {}) }).end(JSON.stringify(whole));
  }

  /** The start is on its way already: the tool is told in the stream that the rest is not coming. */
  broke(message: string): void {
    this.res.write(this.form === 'anthropic' ? `event: error\ndata: ${JSON.stringify(anthropicError(502, message))}\n\n` : sseFrame(JSON.stringify({ error: { message, type: 'upstream_error', code: 'upstream_error' } })));
    this.res.end();
  }
}

/** The local address, paid for by a site. */
export const paidRouter = (o: PaidBy): Server => createServer(paidHandler(o));

/** What answers there, for `createServer` and for a program that has it answer without one (sealed-fetch.ts). */
export function paidHandler(o: PaidBy): (req: IncomingMessage, res: ServerResponse) => void {
  const host = o.site.host, heard = new Map<string, string>();
  let listed: { at: number; ids: Promise<string[]> } | null = null;
  const models = () => {
    if (!listed || Date.now() - listed.at > 30_000) {
      const ids = o.models();
      listed = { at: Date.now(), ids };
      ids.catch(() => (listed = null));
    }
    return listed.ids;
  };

  async function answer(req: IncomingMessage, res: ServerResponse, form: Form, asked: Json): Promise<void> {
    let spare: (() => void) | undefined;
    try {
      await askEach(req, res, form, asked, (hand) => (spare ??= hand));
    } catch (e) {
      if (!spare || res.headersSent) throw e;
      spare();
    }
  }

  async function askEach(req: IncomingMessage, res: ServerResponse, form: Form, asked: Json, keep: (hand: () => void) => void): Promise<void> {
    const body = form === 'anthropic' ? toOpenAI(asked) : form === 'responses' ? { ...responsesToChat(asked), ...(asked.max_output_tokens ? {} : { max_tokens: undefined }) } : asked;
    const named = typeof body.model === 'string' ? body.model.trim() : '';
    const promise = promiseAsked(req, named);
    if (promise) throw new No(400, promise.includes('enclave') ? 'no_private_provider' : 'not_through_a_site', `this request asks for ${promise}, and ${host}, which pays, picks the node: nothing was sent. Your own router can promise that: orrery router --wallet <keypair.json>`);
    if (!Array.isArray(body.messages) || !body.messages.length) throw new No(400, 'invalid_request', 'the request has no messages');
    const goes = o.model ?? named, want = goes && goes !== 'auto' ? goes : null, ids = await models();
    if (want !== null && !ids.includes(want)) throw new No(404, 'model_not_found', ids.length ? `${host} does not pay for ${plain(want).slice(0, 80)}. It answers with ${ids.slice(0, 12).join(', ')}. Name one of them, or "auto" for any, or ${(o.names ?? TYPED).model} to send every request to one` : `no node can answer for ${host} right now. Try again in a minute`);

    // Which size it takes is asked about before anything is sealed, with the longest answer the tool may ask for.
    const least = forNode(body, want ?? 'x'.repeat(24), BOX_BYTES, !!o.record).length, size = BOXES.find((b) => least <= b);
    if (!size) throw new No(400, 'context_length_exceeded', `this request is ${count(least)} bytes, and one sealed box holds ${count(BOXES.at(-1)!)} at the most. Your own router takes a request of any length`, least - BOXES.at(-1)!);
    // The computer that answered last is asked first: a conversation comes back whole every time, and stays with one reader.
    const last = heard.get(want ?? ''), reply = new Reply(res, form, { ...body, stream: asked.stream === true, stream_options: asked.stream_options }, host, asksReceipt(req.headers['x-orrery-receipt']), asksCheck(req.headers['x-orrery-check']) ? (c) => { const line = checkLine(c); if (line) o.log(line); } : null), tried = new Set<string>(), way: Through = { ...o, ...(o.purse ? { pay: o.purse.forOne() } : {}) };
    let failed: No = new No(503, 'no_provider', `no node that takes a sealed request is up for ${host} right now. Try again in a minute`);
    for (const only of last ? [last, undefined] : [undefined]) {
      const { longest, targets: named } = await namedBy(o, { model: want, size, ...(only ? { only } : {}) });
      // An agent's request hands the model tools. The list says which models cannot use any, so the site is not told.
      const targets = handsTools(body) ? named.filter((n) => n.tools !== false) : named;
      if (named.length && !targets.length) failed = new No(400, 'tools_not_supported', `this request hands the model tools, and no node that ${host} can ask right now ${want === null ? 'has a model that can use them' : `can let ${want} use them`}. Send it without tools, or name another model`);
      if (size > longest.question) throw new No(400, 'context_length_exceeded', `${host} carries requests of up to ${count(longest.question)} bytes, and this one is ${count(least)}. Its owner can raise that with --longest-question; your own router takes a request of any length`, least - longest.question);
      for (const [i, n] of targets.entries()) {
        if (tried.has(n.address)) continue;
        tried.add(n.address);
        const to = await keyFor(o, n);
        if (typeof to === 'string') { failed = new No(502, 'upstream_error', to); continue; }
        const text = forNode(body, n.model, longest.answer, !!o.record), room = roomIn(n.context), box = BOXES.find((b) => text.length <= b && b <= longest.question);
        if (!box) throw new No(400, 'context_length_exceeded', `${host} carries requests of up to ${count(longest.question)} bytes, and this one is ${count(text.length)}`, text.length - longest.question);
        if (text.length > room) { failed = new No(400, 'context_length_exceeded', `This model's maximum context length is ${n.context} tokens on ${n.name}. However, your messages resulted in about ${Math.ceil(text.length / 3)} tokens. Please reduce the length of the messages.`, text.length - Math.floor(room)); continue; }
        reply.again();
        const answered = await askSealed(way, n, to, Buffer.concat([text, Buffer.alloc(box - text.length, 0x20)]), (opened) => reply.frame(n, opened), !only && targets.slice(i + 1).some((x) => !tried.has(x.address))).catch((e: Error) => {
          // A site that charges says before the first word that its node does not answer, and charges nothing then.
          if (!(e instanceof SiteSaid) || e.status !== 502 || !o.purse) throw e;
          failed = new No(502, 'upstream_error', e.message);
          return null;
        });
        if (!answered) continue;
        const { paid, broke, charged, ofKey } = answered, given = reply.given;
        if (o.record && given) void o.record.add({ by: { name: n.name, address: n.address }, node: n.node, model: n.model, messages: body.messages, tools: body.tools, ...given, paid: paid ? charged?.usd ?? costOfBill(paid) : null, paidBy: charged ? 'this wallet' : host, ...(broke || !paid ? { cut: true } : {}) });
        if (paid && !broke && (!reply.empty || (reply.allThinking && want !== null))) {
          heard.set(want ?? '', n.address);
          const input = tokensOf(paid.inputTokens), output = tokensOf(paid.outputTokens), cost = costOfBill(paid);
          if (charged) o.log(`${n.name} answered with ${n.model}: ${input}+${output} tokens, $${charged.usd} paid to ${host} (${charged.transaction})`, ['paid', `$${charged.usd} to ${host}, ${input}+${output} tokens with ${n.model}`]);
          else o.log(`${n.name} answered with ${n.model}: ${input}+${output} tokens, ${cost ? `$${cost} ` : ''}paid by ${host}`, ['paid', `${cost ? `$${cost} ` : ''}to ${n.name}, ${input}+${output} tokens with ${n.model}`]);
          return reply.end(n, input, output, charged?.usd ?? cost, charged?.transaction);
        }
        const why = broke || (reply.allThinking ? 'its model spent the whole answer thinking' : 'the answer came back empty');
        o.log(`${n.name} did not finish an answer (${why})`);
        // A model that thought until its room was gone has answered nothing, so where the site picks the model another one is
        // asked. When nobody else answers, the tool gets what there is, and that it was cut off.
        if (paid && !broke && reply.allThinking) keep(reply.kept(n, tokensOf(paid.inputTokens), tokensOf(paid.outputTokens), charged?.usd ?? costOfBill(paid), charged?.transaction));
        if (reply.begun) return reply.broke(why);
        failed = new No(502, 'upstream_error', `${n.name}: ${why}`);
        // The next node would take another answer of the key, so whoever paid for it decides.
        if (ofKey) throw new No(502, 'upstream_error', `${n.name}: ${why}. It counts as one answer of your key`);
      }
    }
    throw failed;
  }

  /** One picture, for a tool that asks as it would ask OpenAI. */
  async function draws(req: IncomingMessage, res: ServerResponse, body: Json): Promise<void> {
    const promise = promiseAsked(req, typeof body.model === 'string' ? body.model : '');
    if (promise) throw new No(400, 'not_through_a_site', `this request asks for ${promise}, and ${host}, which pays, picks the node: nothing was sent`);
    if (typeof body.prompt !== 'string' || !body.prompt.trim()) throw new No(400, 'invalid_request', 'the request does not say what to draw');
    if (body.n !== undefined && body.n !== null && Number(body.n) !== 1) throw new No(400, 'invalid_request', `${host} pays for one picture at a time. Ask again for the next one`);
    if (body.image !== undefined || body.mask !== undefined) throw new No(400, 'invalid_request', `${host} pays for pictures made from words. It takes none along`);
    if ([...body.prompt.trim()].length > MOST_WORDS) throw new No(400, 'context_length_exceeded', `a description has ${count(MOST_WORDS)} characters at the most`);
    let ratio: string;
    try { ratio = typeof body.aspect_ratio === 'string' ? ratioOf(body.aspect_ratio) : ratioOfSize(body.size) ?? ratioOf('square'); } catch (e) { throw new No(400, 'invalid_request', (e as Error).message); }
    // The site's free ones go first. Past them a picture takes several answers of a key, when there is one.
    const { pass, ...way } = o, d = await drawSite({ ...way, ...(pass instanceof KeyBook ? { pass } : {}), words: body.prompt, ratio, freeFirst: true }), by = d.ofKey ? `${d.ofKey} answer${d.ofKey === 1 ? '' : 's'} of your key` : '';
    o.log(`${d.node.name} drew with ${d.model}: ${d.cost ? `$${d.cost} ` : ''}paid by ${host}${by ? ` for ${by}` : ''}`, ['paid', `${d.cost ? `$${d.cost} ` : ''}to ${d.node.name}, a picture with ${d.model}${by ? `, for ${by}` : ''}`]);
    res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-orrery-provider': d.node.address, 'x-orrery-provider-name': nameHeader(d.node.name), 'x-orrery-privacy': 'sealed to the node\'s key', 'x-orrery-paid-by': host, ...(d.cost ? { 'x-orrery-cost': d.cost } : {}) })
      .end(JSON.stringify({ created: Math.floor(Date.now() / 1000), model: d.model, output_format: d.picture.ext === 'jpg' ? 'jpeg' : d.picture.ext, data: [{ b64_json: d.picture.bytes.toString('base64') }] }));
  }

  return (req, res) => {
    const path = apiPath((req.url ?? '/').split('?')[0].replace(/\/+$/, '') || '/'), form = FORMS[path];
    const send = (status: number, body: unknown) => void res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(JSON.stringify(body));
    const refuse = (e: No) => { if (e.over > 0) res.setHeader(OVER_HEADER, String(e.over)); (form === 'anthropic' || path.startsWith('/v1/messages') ? send(e.status, anthropicError(e.status, e.message)) : send(e.status, { error: { message: e.message, type: e.status === 429 ? 'rate_limit_error' : e.status < 500 ? 'invalid_request_error' : 'api_error', code: e.code } })); };
    const handle = async () => {
      const origin = req.headers.origin;
      if (origin && !/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(origin)) throw new No(403, 'origin', 'the router only answers this computer');
      if (req.method === 'GET' && path === '/health') return send(200, { ok: true, paid_by: host });
      if (req.method === 'GET' && path === '/v1/models') return send(200, { object: 'list', data: (await models()).map((id) => ({ id, object: 'model', owned_by: 'network', paid_by: host })) });
      if (req.method === 'POST' && path === '/v1/messages/count_tokens') return send(200, { input_tokens: estimateInputTokens(toOpenAI(await readJson(req))) });
      if (req.method === 'POST' && form) return answer(req, res, form, await readJson(req));
      if (req.method === 'POST' && path === '/v1/images/generations') return draws(req, res, await readJson(req));
      throw new No(404, 'not_found', `${path} does not go through a site that pays: chat does, at /v1/chat/completions, /v1/messages and /v1/responses, and a picture at /v1/images/generations. Your own router has the rest: orrery router --wallet <keypair.json>`);
    };
    handle().catch((e: Error) => {
      if (res.headersSent) return void res.end();
      if (e instanceof No) return refuse(e);
      if (e instanceof SiteSaid) return refuse(new No(e.status, e.status === 429 ? 'rate_limit_exceeded' : 'paid_by_refused', e.message));
      o.log(`a request ended badly (${e.message.split('\n')[0]})`);
      refuse(new No(502, 'upstream_error', e.message.split('\n')[0]));
    });
  };
}
