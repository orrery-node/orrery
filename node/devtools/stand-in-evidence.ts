// A signing authority, a public log and a chip maker of our own, for the tests and the rehearsal: each writes exactly what
// the real one writes, under keys made here. The checks in src/tee are the same code either way; only the roots differ.
// So a test can also write what the real ones never would (a build from a fork, a certificate signed late) and see it refused.
import { createHash, generateKeyPairSync, sign, type KeyObject } from 'node:crypto';

const sha256 = (b: Buffer) => createHash('sha256').update(b).digest();

const der = (tag: number, ...parts: Buffer[]): Buffer => {
  const body = Buffer.concat(parts);
  if (body.length < 0x80) return Buffer.concat([Buffer.from([tag, body.length]), body]);
  const n = body.length < 0x100 ? 1 : body.length < 0x10000 ? 2 : 3;
  const len = Buffer.alloc(n);
  len.writeUIntBE(body.length, 0, n);
  return Buffer.concat([Buffer.from([tag, 0x80 | n]), len, body]);
};
const seq = (...p: Buffer[]) => der(0x30, ...p);
const oid = (hex: string) => der(0x06, Buffer.from(hex, 'hex'));
const int = (b: Buffer) => der(0x02, b[0] & 0x80 ? Buffer.concat([Buffer.from([0]), b]) : b);
const utf8 = (s: string) => der(0x0c, Buffer.from(s));
const octets = (b: Buffer) => der(0x04, b);
const bits = (b: Buffer) => der(0x03, Buffer.from([0]), b);
const utcTime = (d: Date) => der(0x17, Buffer.from(`${d.toISOString().slice(2, 19).replace(/[-:T]/g, '')}Z`));
const name = (cn: string) => seq(der(0x31, seq(oid('550403'), utf8(cn))));
const extension = (id: string, value: Buffer, critical = false) => seq(oid(id), ...(critical ? [der(0x01, Buffer.from([0xff]))] : []), octets(value));

const CURVES = { 'P-256': { hash: 'sha256', oid: '2a8648ce3d040302' }, 'P-384': { hash: 'sha384', oid: '2a8648ce3d040303' } } as const;
type Curve = keyof typeof CURVES;
export type Authority = { cn: string; key: KeyObject; publicKey: KeyObject; curve: Curve; raw: Buffer };

const keyPair = (curve: Curve) => generateKeyPairSync('ec', { namedCurve: curve });
let serial = 1;

/** A certificate signed by `by`, or by itself. */
export function certificate(o: { cn: string; by?: Authority; ca?: boolean; curve?: Curve; from: Date; to: Date; extensions?: Buffer[] }): Authority {
  const curve = o.curve ?? 'P-384';
  const pair = keyPair(curve);
  const signer = o.by ?? { cn: o.cn, key: pair.privateKey, curve };
  const algorithm = seq(oid(CURVES[signer.curve].oid));
  const extensions = [...(o.ca ? [extension('551d13', seq(der(0x01, Buffer.from([0xff]))), true)] : []), ...(o.extensions ?? [])];
  const id = Buffer.alloc(4);
  id.writeUInt32BE(0x01000000 + serial++);
  const tbs = seq(
    der(0xa0, der(0x02, Buffer.from([2]))), int(id), algorithm, name(signer.cn), seq(utcTime(o.from), utcTime(o.to)), name(o.cn),
    pair.publicKey.export({ format: 'der', type: 'spki' }), ...(extensions.length ? [der(0xa3, seq(...extensions))] : []),
  );
  return { cn: o.cn, key: pair.privateKey, publicKey: pair.publicKey, curve, raw: seq(tbs, algorithm, bits(sign(CURVES[signer.curve].hash, tbs, signer.key))) };
}

const FULCIO_ARC = '2b0601040183bf3001';
const fulcio = (n: number, value: string) => extension(`${FULCIO_ARC}${n.toString(16).padStart(2, '0')}`, utf8(value));

export type BuildLies = {
  /** What the certificate says about the run, by the authority's own numbering; `null` leaves the extension out. */
  issuer?: string; runner?: string; source?: string; ref?: string; workflow?: string; commit?: string | null; san?: string;
  /** Certificate life, signing time and purpose. */
  from?: Date; to?: Date; purpose?: string; ca?: boolean; more?: Buffer[];
  /** What the log holds instead of what was signed. */
  logged?: { payload?: Buffer; signature?: string; certificate?: Buffer };
  /** The statement's type and predicate, and the envelope's type. */
  predicateType?: string; predicate?: Record<string, unknown> | null; payloadType?: string;
};

/** The authority and the log together: they sign the record of any build they are told about. */
export class StandInBuilds {
  private readonly root: Authority;
  private readonly mid: Authority;
  private readonly log = keyPair('P-256');
  private readonly from = new Date('2026-01-01T00:00:00Z');
  private readonly to = new Date('2036-01-01T00:00:00Z');
  constructor() {
    this.root = certificate({ cn: 'stand-in root', ca: true, from: this.from, to: this.to });
    this.mid = certificate({ cn: 'stand-in intermediate', by: this.root, ca: true, from: this.from, to: this.to });
  }
  private get logDer() { return this.log.publicKey.export({ format: 'der', type: 'spki' }); }
  /** What a checker pins to accept these records. */
  get roots() { return { fulcio: [this.mid.raw.toString('base64'), this.root.raw.toString('base64')], rekor: this.logDer.toString('base64') }; }

  record(o: { repo: string; tag: string; at?: Date; predicateType: string; predicate: Record<string, unknown>; lies?: BuildLies }): Record<string, unknown> {
    const at = o.at ?? new Date('2026-12-20T10:00:00Z'), l = o.lies ?? {};
    const source = l.source ?? `https://github.com/${o.repo}`, ref = l.ref ?? `refs/tags/${o.tag}`;
    const workflow = l.workflow ?? `${source}/.github/workflows/build.yml@${ref}`, commit = l.commit === undefined ? createHash('sha1').update(o.tag).digest('hex') : l.commit;
    const leaf = certificate({
      cn: '', by: this.mid, curve: 'P-256', ca: l.ca, from: l.from ?? at, to: l.to ?? new Date(at.getTime() + 600_000),
      extensions: [
        extension('551d25', seq(oid(l.purpose ?? '2b06010505070303'))), extension('551d11', seq(der(0x86, Buffer.from(l.san ?? workflow))), true),
        ...(l.more ?? []), fulcio(8, l.issuer ?? 'https://token.actions.githubusercontent.com'), fulcio(9, workflow), fulcio(11, l.runner ?? 'github-hosted'), fulcio(12, source),
        ...(commit === null ? [] : [fulcio(13, commit)]), fulcio(14, ref),
      ],
    });
    const payloadType = l.payloadType ?? 'application/vnd.in-toto+json';
    const statement = { _type: 'https://in-toto.io/Statement/v1', subject: [{ name: 'deployment.json', digest: { sha256: sha256(Buffer.from(o.tag)).toString('hex') } }], predicateType: l.predicateType ?? o.predicateType, predicate: l.predicate === undefined ? o.predicate : l.predicate };
    const payload = Buffer.from(JSON.stringify(statement));
    const signature = sign('sha256', Buffer.concat([Buffer.from(`DSSEv1 ${payloadType.length} ${payloadType} ${payload.length} `), payload]), leaf.key).toString('base64');
    const pem = (raw: Buffer) => `-----BEGIN CERTIFICATE-----\n${raw.toString('base64').replace(/(.{64})/g, '$1\n').trimEnd()}\n-----END CERTIFICATE-----\n`;
    const body = Buffer.from(JSON.stringify({ apiVersion: '0.0.1', kind: 'dsse', spec: {
      envelopeHash: { algorithm: 'sha256', value: '00'.repeat(32) }, payloadHash: { algorithm: 'sha256', value: sha256(l.logged?.payload ?? payload).toString('hex') },
      signatures: [{ signature: l.logged?.signature ?? signature, verifier: Buffer.from(pem(l.logged?.certificate ?? leaf.raw)).toString('base64') }],
    } })).toString('base64');
    return {
      mediaType: 'application/vnd.dev.sigstore.bundle.v0.3+json',
      verificationMaterial: { certificate: { rawBytes: leaf.raw.toString('base64') }, tlogEntries: [this.entry(body, at)] },
      dsseEnvelope: { payload: payload.toString('base64'), payloadType, signatures: [{ sig: signature }] },
    };
  }

  /** The log's answer for one entry: a tree of three, with this one in the middle, and the log's signature on both. */
  private entry(body: string, at: Date) {
    const logId = sha256(this.logDer), logIndex = 1_000_001, integratedTime = Math.floor(at.getTime() / 1000);
    const node = (a: Buffer, b: Buffer) => sha256(Buffer.concat([Buffer.from([1]), a, b]));
    const leaf = (b: Buffer) => sha256(Buffer.concat([Buffer.from([0]), b]));
    const [first, third] = [leaf(Buffer.from('first')), leaf(Buffer.from('third'))];
    const root = node(node(first, leaf(Buffer.from(body, 'base64'))), third);
    const note = `stand-in log - 1\n3\n${root.toString('base64')}\n`;
    const noteSignature = Buffer.concat([logId.subarray(0, 4), sign('sha256', Buffer.from(note), this.log.privateKey)]).toString('base64');
    const promise = sign('sha256', Buffer.from(JSON.stringify({ body, integratedTime, logID: logId.toString('hex'), logIndex })), this.log.privateKey);
    return {
      logIndex: String(logIndex), logId: { keyId: logId.toString('base64') }, kindVersion: { kind: 'dsse', version: '0.0.1' }, integratedTime: String(integratedTime),
      inclusionPromise: { signedEntryTimestamp: promise.toString('base64') },
      inclusionProof: { logIndex: '1', rootHash: root.toString('base64'), treeSize: '3', hashes: [first, third].map((h) => h.toString('base64')), checkpoint: { envelope: `${note}\n— stand-in ${noteSignature}\n` } },
      canonicalizedBody: body,
    };
  }
}

const AMD_ARC = '2b060104019c7801';

/** A chip maker with one chip: it signs the report of any virtual machine it is told about. */
export class StandInChip {
  private readonly ark: Authority;
  private readonly ask: Authority;
  private readonly chip: Authority;
  readonly chipId: Buffer;
  private readonly firmware = { bootloader: 10, tee: 0, snp: 27, microcode: 88 };
  constructor() {
    const life = { from: new Date('2026-01-01T00:00:00Z'), to: new Date('2036-01-01T00:00:00Z') };
    this.chipId = sha256(keyPair('P-256').publicKey.export({ format: 'der', type: 'spki' }));
    this.chipId = Buffer.concat([this.chipId, this.chipId]);
    this.ark = certificate({ cn: 'stand-in ARK', ca: true, ...life });
    this.ask = certificate({ cn: 'stand-in ASK', by: this.ark, ca: true, ...life });
    const part = (n: string, v: number) => extension(`${AMD_ARC}03${n}`, int(Buffer.from([v])));
    this.chip = certificate({ cn: 'stand-in VCEK', by: this.ask, ...life, extensions: [
      part('01', this.firmware.bootloader), part('02', this.firmware.tee), part('03', this.firmware.snp), part('08', this.firmware.microcode), extension(`${AMD_ARC}04`, this.chipId),
    ] });
  }
  /** The chip's certificate, and what a checker pins to accept it. */
  get vcek() { return this.chip.raw; }
  get chains(): Record<string, string> {
    const pem = (raw: Buffer) => `-----BEGIN CERTIFICATE-----\n${raw.toString('base64').replace(/(.{64})/g, '$1\n').trimEnd()}\n-----END CERTIFICATE-----\n`;
    return { Genoa: pem(this.ask.raw) + pem(this.ark.raw) };
  }
  get roots(): Record<string, string> { return { Genoa: sha256(this.ark.raw).toString('hex') }; }

  report(o: { reportData: Buffer; measurement: Buffer; policy?: bigint; vmpl?: number; hostData?: Buffer; version?: number }): Buffer {
    const r = Buffer.alloc(0x4a0);
    r.writeUInt32LE(o.version ?? 5, 0);
    r.writeBigUInt64LE(o.policy ?? 0x30000n, 0x08);
    r.writeUInt32LE(o.vmpl ?? 0, 0x30);
    r.writeUInt32LE(1, 0x34);
    o.reportData.copy(r, 0x50);
    o.measurement.copy(r, 0x90);
    o.hostData?.copy(r, 0xc0);
    r[0x180] = this.firmware.bootloader; r[0x181] = this.firmware.tee; r[0x186] = this.firmware.snp; r[0x187] = this.firmware.microcode;
    this.chipId.copy(r, 0x1a0);
    const raw = sign('sha384', r.subarray(0, 0x2a0), { key: this.chip.key, dsaEncoding: 'ieee-p1363' });
    Buffer.from(raw.subarray(0, 48)).reverse().copy(r, 0x2a0);
    Buffer.from(raw.subarray(48)).reverse().copy(r, 0x2a0 + 72);
    return r;
  }
}
