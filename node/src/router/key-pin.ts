// x-orrery-enclave-key on a request: the prompt goes sealed, and only to a verified enclave whose claim names one of the
// keys. A sealed answer carries the key its prompt was sealed to, in full, under the same header, so a client can send it
// back and keep a conversation or a job inside the one enclave that opened its earlier prompts. An enclave that started
// again with a new key no longer matches, and the request is refused rather than sealed to another.

export const ENCLAVE_KEY_HEADER = 'x-orrery-enclave-key';

/** The enclave keys a request names, lowercased, or null when it names none. Anything that is not a comma list of keys
 * in hex, 16 to 64 characters each and not all zero, is refused before anything is sent. */
export function parseKeyPin(raw: unknown): string[] | null {
  if (raw === undefined) return null;
  const keys = String(raw).split(',').map((h) => h.trim().toLowerCase()).filter(Boolean);
  if (!keys.length || keys.some((h) => !/^[0-9a-f]{16,64}$/.test(h) || /^0+$/.test(h)))
    throw new Error(`${ENCLAVE_KEY_HEADER} is a comma list of enclave keys in hex, 16 to 64 characters each (a sealed answer carries its enclave's in full under the same header), and nothing was sent`);
  return keys;
}

/** Whether an enclave whose claim names this key is one the request names. */
export const holdsOneOf = (teeKey: Uint8Array, keys: string[]) => {
  const held = Buffer.from(teeKey).toString('hex');
  return keys.some((h) => held.startsWith(h));
};

/** The refusal when no verified enclave serving the model holds a key the request names. */
export const keyPinRefusedLine = (model: string, keys: string[]) =>
  `no provider with a verified enclave that holds ${keys.length === 1 ? `key ${keys[0]}` : `one of the keys ${keys.join(', ')}`} serves ${model}, so nothing was sent`;
