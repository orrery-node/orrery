// The node's side of an enclave it sells the use of and cannot open (src/tee/enclaved.ts is the router's side).
//
// It does two things. It collects the enclave's public papers for whoever asks: the report the chip signed, that chip's
// certificate and the build record of the image. And it carries a box in and a box out: the question arrives sealed to
// the enclave's key and the answer leaves sealed to whoever asked, so what this file handles is bytes, a length and a
// price. The enclave itself says how many tokens it read and wrote, in a header beside the sealed answer.
import { request as httpRequest, type IncomingMessage } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { gunzipSync } from 'node:zlib';
import type { ModelOffer } from '../manifest.ts';
import { fetchWithTimeout } from '../sse.ts';
import { ENC_HEADER, NONCE_HEADER } from '../tee/ehbp.ts';
import { sourceOf, type Evidence, type Source } from '../tee/enclaved.ts';
import { parseSnpReport } from '../tee/snp.ts';

/** `enclaved` in provider.json. `by` names the enclave, `models` what this node sells from it, each with the enclave's own
 * name for the model. `baseUrl` and `records` are for a stand-in; left out, they are the enclave's and GitHub's own. */
export type EnclavedConfig = {
  by: string;
  apiKey?: string;
  apiKeyEnv?: string;
  models: (ModelOffer & { enclaveModel: string })[];
  baseUrl?: string;
  records?: string;
  /** For a stand-in only: the roots its papers are signed under. A router not told to accept stand-ins refuses them. */
  standIn?: Evidence['standIn'];
};

export type EnclaveUsage = { prompt: number; completion: number; cached: number; toolCalls: number };
/** The enclave's own count from its usage header, `prompt=9,completion=4,…`; null when it does not read as one. */
export function readUsage(header: unknown): EnclaveUsage | null {
  if (typeof header !== 'string') return null;
  const at = new Map(header.split(',').map((p) => { const i = p.indexOf('='); return [p.slice(0, i).trim(), p.slice(i + 1).trim()] as const; }));
  const n = (k: string) => { const v = at.get(k); return v !== undefined && /^\d{1,12}$/.test(v) ? Number(v) : null; };
  const prompt = n('prompt'), completion = n('completion');
  if (prompt === null || completion === null) return null;
  return { prompt, completion, cached: Math.min(prompt, n('cached_prompt_tokens') ?? 0), toolCalls: (n('web_search_calls') ?? 0) + (Number(at.get('other_cost_usd') ?? 0) > 0 ? 1 : 0) };
}

export type EnclaveAnswer = {
  status: number;
  /** What the answer's key is made with; null when the enclave answered in the clear, which only a refusal may. */
  nonce: string | null;
  /** The box was sealed to a key this enclave does not hold: it started again since its papers were read. */
  stale: boolean;
  body: AsyncIterable<Buffer>;
  /** Known only once the body has been read to its end. */
  usage(): EnclaveUsage | null;
  drop(): void;
};

const PAPERS_EVERY_MS = 60_000;
/** After a read that failed: again after five seconds, and then after half as long as the trouble has lasted. It goes by
 * the time and not by the number of tries, because several come within one second when a router and this node ask at once. */
const RETRY_MS = 5_000;
/** GitHub answers somebody without an account there sixty times an hour, so an image it knows nothing of is looked up less
 * and less often, down to once in five minutes. */
const LOOKUP_MS = 300_000;
const pause = (lasted: number, most: number) => Math.min(most, Math.max(RETRY_MS, lasted / 2));
const RELEASES = 20;

export class EnclaveSource {
  readonly source: Source;
  readonly offers: ModelOffer[];
  private readonly base: string;
  private readonly records: string;
  private readonly named: Map<string, string>;
  private papers: { evidence: Evidence } | null = null;
  private reading: Promise<Evidence> | null = null;
  /** When the papers were last read or tried, and since when no try has worked. */
  private readAt = 0;
  private failing: number | null = null;
  /** The image nobody seems to have built: since when it is looked for, when that was last tried, and what came of it. */
  private unknown: { image: string; since: number; at: number; error: Error } | null = null;
  private readonly builds = new Map<string, unknown>();
  /** What each release was found to have built, by its digest: a record never changes, so none is read twice. */
  private readonly built = new Map<string, Map<string, unknown>>();
  private readonly chips = new Map<string, string>();
  /** The last thing that went wrong while reading the papers, for the operator; null while they read well. */
  problem: string | null = null;

  /** `key` is asked for when the node runs: listing its prices from another computer takes none. */
  constructor(private readonly cfg: EnclavedConfig, private readonly key: string | undefined, private readonly now: () => number = Date.now) {
    const source = sourceOf(cfg.by);
    if (!source) throw new Error(`"enclaved.by" names an enclave this version does not know: ${String(cfg.by)}`);
    if (!Array.isArray(cfg.models) || !cfg.models.length) throw new Error('"enclaved.models" lists what this node sells from the enclave, at least one model');
    this.source = source;
    this.base = (cfg.baseUrl ?? source.host).replace(/\/$/, '');
    this.records = (cfg.records ?? 'https://api.github.com').replace(/\/$/, '');
    this.named = new Map(cfg.models.map((m) => [m.id, m.enclaveModel]));
    for (const m of cfg.models) if (typeof m.enclaveModel !== 'string' || !m.enclaveModel) throw new Error(`"enclaveModel" for ${m.id} is the name ${source.name} gives that model`);
    this.offers = cfg.models.map(({ enclaveModel, ...o }) => ({ ...o, enclave: { by: source.id, model: enclaveModel } }));
  }

  /** Said before a node starts to sell what it could not ask for. */
  needsKey(): void {
    if (!this.key) throw new Error(`selling from ${this.source.name} takes a key of your own there: ${this.cfg.apiKeyEnv ? `the environment variable ${this.cfg.apiKeyEnv} is not set` : 'set "enclaved.apiKeyEnv" to the environment variable that holds it'}`);
  }

  /** The enclave's papers, read again at most once a minute; the build record and the chip's certificate only when the
   * image or the chip changes. When a read fails, the last papers stay good until the enclave shows it has a new key, and
   * it is tried again within seconds: what was missing may just have been published. */
  async evidence(fresh = false): Promise<Evidence> {
    // While they are being read again, whoever asks waits for those: the enclave may just have shown it has a new key.
    const every = this.failing === null ? PAPERS_EVERY_MS : pause(this.readAt - this.failing, PAPERS_EVERY_MS);
    if (!fresh && !this.reading && this.now() - this.readAt < every) {
      if (this.papers) return this.papers.evidence;
      if (this.problem) throw new Error(this.problem);
    }
    this.reading ??= this.read().then((evidence) => {
      this.papers = { evidence };
      this.problem = null;
      this.failing = null;
      return evidence;
    }).catch((e: Error) => {
      this.problem = e.message;
      this.failing ??= this.now();
      if (!fresh && this.papers) return this.papers.evidence;
      throw e;
    }).finally(() => {
      this.reading = null;
      this.readAt = this.now();
    });
    return this.reading;
  }

  private async json(url: string, what: string): Promise<unknown> {
    const r = await fetchWithTimeout(url, { timeoutMs: 10_000, headers: { accept: 'application/json' } });
    if (!r.ok) throw new Error(`${what} could not be read (${r.status})`);
    return r.json();
  }

  private async read(): Promise<Evidence> {
    const doc = (await this.json(`${this.base}/.well-known/tinfoil-attestation`, `${this.source.name}'s report`)) as { format?: string; body?: string };
    if (!/\/sev-snp-guest\/v2$/.test(doc.format ?? '')) throw new Error(`${this.source.name} runs on ${/tdx/.test(doc.format ?? '') ? 'an Intel chip now, which this version cannot check behind a node yet' : 'something this version cannot check'}`);
    const report = gunzipSync(Buffer.from(String(doc.body ?? ''), 'base64'), { maxOutputLength: 65_536 });
    const { measurement, chipId, firmware } = parseSnpReport(report), image = measurement.toString('hex');
    const chip = `${chipId.toString('hex')}/${Object.values(firmware).join('.')}`;
    if (!this.chips.has(chip)) this.chips.set(chip, await this.chipCertificate());
    if (!this.builds.has(image)) this.builds.set(image, await this.lookUp(image));
    return { by: this.source.id, report: report.toString('base64'), vcek: this.chips.get(chip)!, build: this.builds.get(image), ...(this.cfg.standIn ? { standIn: this.cfg.standIn } : {}) };
  }

  /** The chip's certificate from AMD, as the enclave hands it out with its full papers. Whoever checks it checks AMD's
   * signature on it, so where it came from does not matter. */
  private async chipCertificate(): Promise<string> {
    const full = (await this.json(`${this.base}/.well-known/tinfoil-attestation?nonce=${'00'.repeat(32)}`, `${this.source.name}'s chip certificate`)) as { collateral?: { format?: string; data?: { vcek_der_base64?: string } }[] };
    const vcek = full.collateral?.find((c) => /\/amd-vcek\/v1$/.test(c.format ?? ''))?.data?.vcek_der_base64;
    if (typeof vcek !== 'string') throw new Error(`${this.source.name} did not hand out its chip's certificate`);
    return vcek;
  }

  /** The build record of an image, or what was wrong a moment ago when it is too soon to look again. */
  private async lookUp(image: string): Promise<unknown> {
    const before = this.unknown?.image === image ? this.unknown : null;
    if (before && this.now() - before.at < pause(before.at - before.since, LOOKUP_MS)) throw before.error;
    try {
      const build = await this.buildRecord(image);
      this.unknown = null;
      return build;
    } catch (e) {
      const at = this.now();
      this.unknown = { image, since: before?.since ?? at, at, error: e as Error };
      throw e;
    }
  }

  /** The build record of an image: the newest releases of the source repository, until one built this very image. */
  private async buildRecord(image: string): Promise<unknown> {
    const repo = `${this.records}/repos/${this.source.repo}`;
    const releases = (await this.json(`${repo}/releases?per_page=${RELEASES}`, `the releases of ${this.source.repo}`)) as { assets?: { name?: string; digest?: string }[] }[];
    for (const r of Array.isArray(releases) ? releases : []) {
      const digest = r.assets?.find((a) => a.name === this.source.asset)?.digest;
      if (typeof digest !== 'string' || !/^sha256:[0-9a-f]{64}$/.test(digest)) continue;
      const images = this.built.get(digest) ?? (await this.recordsOf(repo, digest));
      if (images.size) this.built.set(digest, images);
      const bundle = images.get(image);
      if (bundle) return bundle;
    }
    throw new Error(`none of the last ${RELEASES} releases of ${this.source.repo} built the image ${this.source.name} runs now`);
  }

  /** The build records of one release: which image each says it built. None when there is no record of it yet. */
  private async recordsOf(repo: string, digest: string): Promise<Map<string, unknown>> {
    const found = (await this.json(`${repo}/attestations/${digest}`, `a build record of ${this.source.repo}`).catch(() => null)) as { attestations?: { bundle?: { dsseEnvelope?: { payload?: string } } }[] } | null, images = new Map<string, unknown>();
    for (const a of found?.attestations ?? []) {
      try {
        const statement = JSON.parse(Buffer.from(a.bundle?.dsseEnvelope?.payload ?? '', 'base64').toString('utf8')), built = statement.predicate?.snp_measurement;
        if (typeof built === 'string' && !images.has(built)) images.set(built, a.bundle);
      } catch {
        // Not a statement this can read: the next one.
      }
    }
    return images;
  }

  /** Carries a box in. The headers beside it say only what the enclave holds the box to: the model, the most tokens it
   * may write, and one answer, so a box cannot spend more than its payment covers. */
  ask(o: { model: string; enc: string; box: Buffer; maxOut: number; signal: AbortSignal }): Promise<EnclaveAnswer> {
    const url = new URL(`${this.base}/v1/chat/completions`);
    const send = url.protocol === 'http:' ? httpRequest : httpsRequest;
    return new Promise((resolve, reject) => {
      const q = send(url, { method: 'POST', signal: o.signal, headers: {
        'content-type': 'application/json', 'content-length': o.box.length, authorization: `Bearer ${this.key}`, [ENC_HEADER]: o.enc,
        'x-tinfoil-model': this.named.get(o.model) ?? '', 'x-tinfoil-max-output-tokens': String(o.maxOut), 'x-tinfoil-completion-count': '1', 'x-tinfoil-request-usage-metrics': 'true',
      } }, (res: IncomingMessage) => {
        const nonce = res.headers[NONCE_HEADER.toLowerCase()], status = res.statusCode ?? 0;
        resolve({
          status, nonce: typeof nonce === 'string' && /^[0-9a-f]{64}$/i.test(nonce) ? nonce : null, stale: status === 422 && nonce === undefined,
          body: res as AsyncIterable<Buffer>, usage: () => readUsage(res.trailers['x-tinfoil-usage-metrics'] ?? res.headers['x-tinfoil-usage-metrics']), drop: () => void res.destroy(),
        });
      });
      q.once('error', reject);
      q.end(o.box);
    });
  }

  /** Whether the enclave takes work now, as far as this node can tell: its papers can be read. */
  async up(): Promise<boolean> {
    return this.evidence().then(() => this.problem === null, () => false);
  }
}
