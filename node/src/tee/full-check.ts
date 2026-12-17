import type { Check } from './snp.ts';

export type RouterVerdict = { verified: boolean; reason: string; unchecked: string[] };

const both = (names: string[]) => (names.length <= 2 ? names.join(' and ') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);
const why = (c: Check) => c.detail.replace(/; not (checked|compared)( yet)?$/, '');

/** A hardware verdict as a router acts on it. A check the verifier could not run, such as revocation when the chip
 * maker's current list could not be read, or an Intel patch level when Intel's TCB list could not be, passes by default,
 * so private inference keeps working through an outage at AMD or Intel; the verdict then names what was not checked and
 * why. With --full-check (ORRERY_FULL_CHECK=1) an enclave is verified only when every check ran. */
export function routerVerdict(v: { ok: boolean; reason: string; checks?: Check[] }, fullCheck: boolean): RouterVerdict {
  const skipped = (v.checks ?? []).filter((c) => c.skipped);
  const unchecked = skipped.map((c) => c.name);
  if (!v.ok || !skipped.length) return { verified: v.ok, reason: v.reason, unchecked };
  const said = skipped.map(why).join('; ');
  if (fullCheck) return { verified: false, reason: `${both(unchecked)} not checked (${said}); --full-check seals only to enclaves whose every check ran`, unchecked };
  return { verified: true, reason: `${v.reason}, without ${both(unchecked)} (${said})`, unchecked };
}
