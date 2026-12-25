// A stand-in for an enclave behind a node, on this computer: it hands out its papers, keeps the build records of its image
// the way GitHub does, opens questions sealed to it, and answers them sealed. For the tests and the rehearsal only: its
// papers are signed under roots of its own, which a router accepts only when told to accept stand-ins.
import { randomBytes } from 'node:crypto';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { gzipSync } from 'node:zlib';
import type { AddressInfo } from 'node:net';
import { newEnclaveKey, type EnclaveKey } from '../src/seal.ts';
import { answerSealer, ENC_HEADER, NONCE_HEADER, openBody } from '../src/tee/ehbp.ts';
import { SOURCES, type Evidence } from '../src/tee/enclaved.ts';
import { StandInBuilds, StandInChip } from './stand-in-evidence.ts';

export type Asked = { headers: Record<string, string>; question: Record<string, unknown>; box: Buffer };
type Say = { status?: number; text?: string; error?: string; /** Tokens it says it read and wrote, when not what it counts. */ usage?: { prompt: number; completion: number }; webSearches?: number; /** Waits this long before it answers. */ holdMs?: number; /** Tools it calls, in an answer of one piece. */ calls?: { id: string; type: 'function'; function: { name: string; arguments: string } }[]; /** Leaves out its own [DONE]. */ cut?: boolean; clear?: boolean };

const chunkOf = (model: string, delta: object, finish: string | null = null) => ({ id: 'chatcmpl-stand-in', object: 'chat.completion.chunk', created: 1_798_200_000, model, choices: [{ index: 0, delta, finish_reason: finish }] });

export class StandInEnclave {
  readonly source = SOURCES.tinfoil;
  readonly builds = new StandInBuilds();
  readonly chip = new StandInChip();
  /** Every question it opened, with the headers that came beside it. */
  readonly asked: Asked[] = [];
  /** How often each of its papers was read, by path. */
  readonly reads = new Map<string, number>();
  key: EnclaveKey = newEnclaveKey();
  image = randomBytes(48);
  tag = 'v9.0.0';
  /** What it answers; tests change it. */
  say: (question: Record<string, unknown>) => Say = () => ({ text: 'Sealed all the way.' });
  apiKey = 'stand-in-key';
  private readonly releases: { tag: string; digest: string; bundle: unknown }[] = [];
  private server: Server | null = null;
  url = '';

  constructor() {
    this.release(this.tag, this.image);
  }

  /** Publishes a release that built an image, as the source repository would. */
  release(tag: string, image: Buffer): void {
    const bundle = this.builds.record({ repo: this.source.repo, tag, predicateType: this.source.predicate, predicate: { snp_measurement: image.toString('hex') } });
    this.releases.unshift({ tag, digest: `sha256:${randomBytes(32).toString('hex')}`, bundle });
  }

  /** The enclave starts again: the same image makes a new key, and nothing sealed to the old one opens. */
  restart(): void {
    this.key = newEnclaveKey();
  }

  /** A new release of its image, and the enclave started from it. */
  update(tag: string, published = true): void {
    this.tag = tag;
    this.image = randomBytes(48);
    if (published) this.release(tag, this.image);
    this.restart();
  }

  /** The roots a checker has to be told to accept for these papers. */
  get standIn(): NonNullable<Evidence['standIn']> {
    return { chains: this.chip.chains, roots: this.chip.roots, builds: this.builds.roots };
  }

  async listen(port = 0): Promise<string> {
    this.server = createServer((req, res) => void this.answer(req, res).catch(() => res.destroy()));
    await new Promise<void>((ok) => this.server!.listen(port, '127.0.0.1', ok));
    return (this.url = `http://127.0.0.1:${(this.server.address() as AddressInfo).port}`);
  }

  close(): void {
    this.server?.closeAllConnections();
    this.server?.close();
  }

  private async answer(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const url = new URL(req.url ?? '/', 'http://stand-in');
    this.reads.set(url.pathname, (this.reads.get(url.pathname) ?? 0) + 1);
    const json = (status: number, body: unknown, type = 'application/json') => res.writeHead(status, { 'content-type': type }).end(JSON.stringify(body));
    if (url.pathname === '/.well-known/tinfoil-attestation') {
      const report = this.chip.report({ reportData: Buffer.concat([randomBytes(32), this.key.publicKey]), measurement: this.image });
      if (url.searchParams.has('nonce')) return void json(200, { format: 'https://tinfoil.sh/predicate/attestation/v3', collateral: [{ format: 'https://tinfoil.sh/predicate/amd-vcek/v1', data: { vcek_der_base64: this.chip.vcek.toString('base64') } }] });
      return void json(200, { format: 'https://tinfoil.sh/predicate/sev-snp-guest/v2', body: gzipSync(report).toString('base64') });
    }
    if (url.pathname === `/repos/${this.source.repo}/releases`) return void json(200, this.releases.map((r) => ({ tag_name: r.tag, assets: [{ name: 'notes.txt', digest: null }, { name: this.source.asset, digest: r.digest }] })));
    const digest = url.pathname.startsWith(`/repos/${this.source.repo}/attestations/`) ? url.pathname.split('/').pop()! : null;
    if (digest) {
      const r = this.releases.find((x) => x.digest === decodeURIComponent(digest));
      return void (r ? json(200, { attestations: [{ bundle: r.bundle }] }) : json(404, { message: 'Not Found' }));
    }
    if (req.method !== 'POST' || url.pathname !== '/v1/chat/completions') return void json(404, { error: 'not here' });
    const parts: Buffer[] = [];
    for await (const p of req) parts.push(p as Buffer);
    if (req.headers.authorization !== `Bearer ${this.apiKey}`) return void json(401, { error: { message: 'no such key' } });
    const enc = String(req.headers[ENC_HEADER] ?? ''), box = Buffer.concat(parts);
    let opened: ReturnType<typeof openBody>;
    try {
      opened = openBody(this.key, enc, box);
    } catch {
      return void json(422, { type: 'urn:ietf:params:ehbp:error:key-config', title: 'key configuration mismatch' }, 'application/problem+json');
    }
    const question = JSON.parse(opened.plaintext.toString('utf8')) as Record<string, unknown>;
    this.asked.push({ headers: Object.fromEntries(Object.entries(req.headers).map(([k, v]) => [k, String(v)])), question, box });
    const nonce = randomBytes(32).toString('hex'), seal = answerSealer(opened.secret, enc, nonce), model = String(question.model);
    const refuse = (status: number, message: string) => res.writeHead(status, { 'content-type': 'application/json', [NONCE_HEADER]: nonce }).end(seal(Buffer.from(JSON.stringify({ error: { message } }))));
    if (req.headers['x-tinfoil-model'] !== model) return void refuse(400, 'the model beside the box is not the model inside it');
    const s = this.say(question);
    if (s.holdMs) await new Promise((r) => setTimeout(r, s.holdMs));
    if (s.clear) return void res.writeHead(200, { 'content-type': 'text/event-stream' }).end('data: [DONE]\n\n');
    if (s.status && s.status !== 200) return void refuse(s.status, s.error ?? 'refused');
    const most = Number(req.headers['x-tinfoil-max-output-tokens'] ?? 1e9), words = (s.text ?? '').split(/(?<= )/).slice(0, most);
    const usage = s.usage ?? { prompt: Math.ceil(JSON.stringify(question.messages).length / 4), completion: words.length };
    const metrics = `prompt=${usage.prompt},completion=${usage.completion},total=${usage.prompt + usage.completion},model=${model}${s.webSearches ? `,web_search_calls=${s.webSearches}` : ''},cost_usd=0.000100`;
    if (question.stream !== true) {
      // Asked for in one piece: the count stands in a header before it, and the pieces it travels in say nothing about words.
      const whole = JSON.stringify(s.error ? { error: { message: s.error } } : { id: 'chatcmpl-stand-in', object: 'chat.completion', created: 1, model, choices: [{ index: 0, message: { role: 'assistant', content: s.calls ? null : words.join(''), ...(s.calls ? { tool_calls: s.calls } : {}) }, finish_reason: s.calls ? 'tool_calls' : 'stop' }], usage: { prompt_tokens: usage.prompt, completion_tokens: usage.completion, total_tokens: usage.prompt + usage.completion } });
      res.writeHead(200, { 'content-type': 'application/json', [NONCE_HEADER]: nonce, 'x-tinfoil-usage-metrics': metrics });
      const sent = Buffer.from(s.cut ? whole.slice(0, -20) : whole), half = Math.ceil(sent.length / 2);
      res.write(seal(sent.subarray(0, half)));
      return void res.end(seal(sent.subarray(half)));
    }
    res.writeHead(200, { 'content-type': 'text/event-stream', [NONCE_HEADER]: nonce, trailer: 'x-tinfoil-usage-metrics' });
    const event = (o: unknown) => res.write(seal(Buffer.from(`data: ${typeof o === 'string' ? o : JSON.stringify(o)}\n\n`)));
    event(chunkOf(model, { role: 'assistant', content: '' }));
    if (s.error) event({ error: { message: s.error } });
    for (const w of words) event(chunkOf(model, { content: w }));
    event(chunkOf(model, {}, 'stop'));
    event({ ...chunkOf(model, {}), choices: [], usage: { prompt_tokens: usage.prompt, completion_tokens: usage.completion, total_tokens: usage.prompt + usage.completion } });
    if (!s.cut) event('[DONE]');
    res.addTrailers({ 'x-tinfoil-usage-metrics': metrics });
    res.end();
  }
}
