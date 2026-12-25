// An enclave somebody else runs in public view, reached through a node that cannot open what it carries.
//
// The node takes the payment and passes on a box; the box is sealed to a key that exists only inside the enclave. This
// decides whether to seal to it. Three things have to agree, and none of them is the node's word:
//   1. the chip's report, signed by AMD's own key for that chip: which image booted, and which key that image made;
//   2. the build record: GitHub built that very image from the source repository named here, at a tagged release;
//   3. the repository, which is on the short list below and not something a node can choose.
import { routerVerdict } from './full-check.ts';
import { verifyBuild, type BuildRecord } from './sigstore.ts';
import { verifySnp, type Check, type Firmware } from './snp.ts';

export type Source = {
  id: string;
  /** What people call it. */
  name: string;
  /** Where a node reaches it. */
  host: string;
  /** The public repository its image is built from. */
  repo: string;
  /** The kind of statement its builds sign, which holds the image's measurement. */
  predicate: string;
  /** The file of each release that those statements are about. */
  asset: string;
  /** Builds logged before this day are refused: an old release is genuine for ever, its fixed bugs included. */
  notBefore: string;
  /** The field of a question that tells it whose prompt this is, so that it answers nobody sooner for having read the same
   * from somebody else. Every question a node carries comes under that node's one account. */
  whose: string;
};

/** The enclaves a router knows how to check. A price list names one of these by its id, never a repository of its own. */
export const SOURCES: Record<string, Source> = {
  tinfoil: { id: 'tinfoil', name: 'Tinfoil', host: 'https://inference.tinfoil.sh', repo: 'tinfoilsh/confidential-model-router', predicate: 'https://tinfoil.sh/predicate/snp-tdx-multiplatform/v1', asset: 'tinfoil-deployment.json', notBefore: '2026-12-01', whose: 'user_cache_secret' },
};
export const sourceOf = (id: unknown): Source | null => (typeof id === 'string' && Object.hasOwn(SOURCES, id) ? SOURCES[id] : null);

/** What a node passes on so that a router can decide: the enclave's own papers, all of them public. */
export type Evidence = {
  by: string;
  /** The report the chip signed, and that chip's certificate, base64. */
  report: string;
  vcek: string;
  /** The build record of the image, a Sigstore bundle. */
  build: unknown;
  /** Roots of a stand-in chip maker and build log. Only a router told to accept stand-ins reads them. */
  standIn?: { chains: Record<string, string>; roots: Record<string, string>; builds: { fulcio: string[]; rekor: string } };
};

export type EnclavedVerdict = {
  ok: boolean;
  reason: string;
  by: string;
  /** The key to seal to, only when everything held. */
  key: Buffer | null;
  image: string | null;
  build: Omit<BuildRecord, 'statement'> | null;
  checks: Check[];
  /** Checks that could not run, by name; with --full-check they refuse. */
  unchecked: string[];
  standIn: boolean;
};

const KEY_AT = 32;
const MIGRATION_AGENT = 1n << 18n;

/** Checks the papers of an enclave behind a node. Never throws: what is wrong is the verdict's reason. */
export function checkEvidence(e: Evidence, o: { now?: Date; crls?: Buffer[]; minFirmware?: Firmware | null; fullCheck?: boolean; allowDev?: boolean } = {}): EnclavedVerdict {
  const source = sourceOf(e?.by), checks: Check[] = [];
  const no = (reason: string, more: Partial<EnclavedVerdict> = {}): EnclavedVerdict => ({ ok: false, reason, by: String(e?.by ?? ''), key: null, image: null, build: null, checks, unchecked: [], standIn: !!e?.standIn, ...more });
  if (!source) return no('this version does not know that enclave');
  if (e.standIn && !o.allowDev) return no('a stand-in for testing, not hardware');
  if (typeof e.report !== 'string' || typeof e.vcek !== 'string') return no('the node did not pass on the report');

  let build: BuildRecord;
  try {
    build = verifyBuild(e.build, { repo: source.repo, roots: e.standIn?.builds });
  } catch (err) {
    checks.push({ name: 'build', ok: false, detail: (err as Error).message });
    return no((err as Error).message);
  }
  const { statement, ...built } = build;
  const wrongBuild = statement.predicateType !== source.predicate ? 'the build record is not one of an enclave image'
    : build.at < new Date(`${source.notBefore}T00:00:00Z`) ? `the image is release ${build.tag} of ${build.at.toISOString().slice(0, 10)}; this version accepts builds from ${source.notBefore} on`
    : null;
  checks.push({ name: 'build', ok: !wrongBuild, detail: wrongBuild ?? `GitHub built it from ${source.repo} at ${build.tag} (${build.commit.slice(0, 8)}), in the public log since ${build.at.toISOString().slice(0, 10)}` });
  if (wrongBuild) return no(wrongBuild, { build: built });
  const image = statement.predicate.snp_measurement;
  if (typeof image !== 'string' || !/^[0-9a-f]{96}$/.test(image)) return no('the build record names no image for an AMD chip', { build: built });

  const report = Buffer.from(e.report, 'base64');
  const key = Buffer.from(report.subarray(0x50 + KEY_AT, 0x50 + KEY_AT + 32));
  if (key.length !== 32 || key.every((b) => b === 0)) return no('the report names no encryption key', { build: built });
  const v = verifySnp({ report, vcek: Buffer.from(e.vcek, 'base64'), measurement: Buffer.from(image, 'hex'), enclaveKey: key, keyAt: KEY_AT, now: o.now, crls: o.crls, minFirmware: o.minFirmware, chains: e.standIn?.chains, roots: e.standIn?.roots });
  checks.push(...(v.checks ?? []));
  if (v.report) {
    // What a build record cannot say and a careful host would never set: another machine allowed to take the running
    // image over, a report asked for from outside the guest's own kernel, or words from the host at launch.
    const moved = (v.report.policy & MIGRATION_AGENT) !== 0n, vmpl = report.readUInt32LE(0x30), told = report.subarray(0xc0, 0xe0).some((b) => b !== 0);
    checks.push(
      { name: 'moving', ok: !moved, detail: moved ? 'the launch policy lets another machine take this one over' : 'off: the running machine cannot be handed to another' },
      { name: 'asked from', ok: vmpl === 0, detail: vmpl === 0 ? 'the most trusted level inside the machine' : `level ${vmpl} inside the machine, not its most trusted one` },
      { name: 'host data', ok: !told, detail: told ? 'the host gave the image data at launch that its build record does not name' : 'none: the host told the image nothing at launch' },
    );
  }
  const rv = routerVerdict(v, !!o.fullCheck), failed = checks.find((c) => !c.ok);
  if (failed || !rv.verified) return no(failed?.detail ?? rv.reason, { image, build: built, unchecked: rv.unchecked });
  return { ok: true, reason: `sealed to ${source.name}: AMD ${v.family} chip, image ${build.tag} built by GitHub from ${source.repo}`, by: source.id, key, image, build: built, checks, unchecked: rv.unchecked, standIn: !!e.standIn };
}
