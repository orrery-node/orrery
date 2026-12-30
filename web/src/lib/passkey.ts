// The passkey that opens the talks kept in this browser (lib/locked). It stands for nobody: there is no account behind it, no
// server is told about it, and what is used of it is the secret it makes for this one purpose (WebAuthn's `prf`).
import { ASKS, keyFrom } from './locked.ts';

type Bytes = Uint8Array<ArrayBuffer>;
/** As much of a browser as this needs, so a test can stand in for one. */
export type Asks = Pick<CredentialsContainer, 'create' | 'get'>;
type Gave = { prf?: { enabled?: boolean; results?: { first?: ArrayBuffer | Bytes } } };

export const CANT = 'This browser can\u2019t lock talks with a passkey, so nothing is kept. Save a talk as a file instead.';
export const NOT_IT = 'That passkey isn\u2019t the one these talks were locked with.';
const some = (n: number): Bytes => crypto.getRandomValues(new Uint8Array(n));
const bytesOf = (b: ArrayBuffer | Bytes | undefined): Bytes | null => (b ? new Uint8Array(b instanceof Uint8Array ? b.slice().buffer : b.slice(0)) : null);
const gave = (c: Credential | null) => bytesOf((c as PublicKeyCredential).getClientExtensionResults ? ((c as PublicKeyCredential).getClientExtensionResults() as Gave).prf?.results?.first : undefined);

/** What the passkey gives for this purpose, after a fingerprint, a face or a PIN. */
async function ask(by: Asks, host: string, cred: Bytes | null): Promise<{ cred: Bytes; given: Bytes } | null> {
  const c = (await by.get({ publicKey: { challenge: some(32), rpId: host, userVerification: 'required', timeout: 120_000, allowCredentials: cred ? [{ type: 'public-key', id: cred }] : [], extensions: { prf: { eval: { first: ASKS } } } as AuthenticationExtensionsClientInputs } })) as PublicKeyCredential | null, given = gave(c);
  return c && given ? { cred: new Uint8Array(c.rawId.slice(0)), given } : null;
}

/** A new passkey for this browser, and the key it makes. Some give it at once, and some only when they are asked a second time:
 * `key` is null then, and `can` says whether asking has a chance. */
export async function setUp(by: Asks, host: string, name: string): Promise<{ cred: Bytes; key: Bytes | null; can: boolean }> {
  const c = (await by.create({
    publicKey: {
      challenge: some(32), rp: { id: host, name: 'Orrery' }, user: { id: some(16), name, displayName: name }, pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }], timeout: 120_000,
      authenticatorSelection: { authenticatorAttachment: 'platform', residentKey: 'required', userVerification: 'required' }, attestation: 'none', extensions: { prf: { eval: { first: ASKS } } } as AuthenticationExtensionsClientInputs,
    },
  })) as PublicKeyCredential | null;
  if (!c) throw new Error(CANT);
  const given = gave(c);
  return { cred: new Uint8Array(c.rawId.slice(0)), key: given && keyFrom(given), can: !!given || !!(c.getClientExtensionResults() as Gave).prf?.enabled };
}
/** What it is called among somebody's passkeys: the day and the time, so two of them can be told apart. */
export const passkeyName = (now: Date): string => `My talks, ${now.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}, ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

/** The key again, from the passkey the talks were locked with. */
export async function keyAgain(by: Asks, host: string, cred: Bytes): Promise<Bytes> {
  const got = await ask(by, host, cred);
  if (!got) throw new Error(NOT_IT);
  return keyFrom(got.given);
}

/** Tells whoever keeps the passkeys that this one opens nothing any more, so that it can go. Not every browser has a way to say it. */
export async function forget(host: string, cred: Uint8Array, w: { PublicKeyCredential?: unknown } = globalThis): Promise<void> {
  const p = w.PublicKeyCredential as { signalUnknownCredential?: (o: { rpId: string; credentialId: string }) => Promise<void> } | undefined;
  try { await p?.signalUnknownCredential?.({ rpId: host, credentialId: btoa(String.fromCharCode(...cred)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') }); } catch { /* it stays with the others until somebody deletes it */ }
}

/** Somebody closed the window that asks for a fingerprint, or didn't touch in time. Nothing went wrong. */
export const turnedAway = (e: unknown): boolean => ['NotAllowedError', 'AbortError'].includes((e as Error)?.name);
