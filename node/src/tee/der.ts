// Just enough DER to read one field out of a certificate the caller has already verified: find an object
// identifier by its bytes and return the value that follows it. Chip makers put what a verifier needs (firmware
// levels, a platform family, a chip id) in private extensions that Node's X509Certificate does not expose.

/** The value that follows the object identifier `oidBody` (hex, without tag and length), if its tag is `tag`. */
export function valueAfter(raw: Buffer, oidBody: string, tag: number): Buffer | null {
  const id = Buffer.from(`06${(oidBody.length / 2).toString(16).padStart(2, '0')}${oidBody}`, 'hex');
  const at = raw.indexOf(id);
  if (at < 0) return null;
  let o = at + id.length;
  // An extension may carry a "critical" flag (BOOLEAN) between its id and its value.
  if (raw[o] === 0x01 && raw[o + 1] === 0x01) o += 3;
  if (raw[o] !== tag) return null;
  let len = raw[o + 1];
  o += 2;
  if (len & 0x80) {
    const n = len & 0x7f;
    len = Number(BigInt(`0x${raw.subarray(o, o + n).toString('hex') || '0'}`));
    o += n;
  }
  return o + len <= raw.length ? raw.subarray(o, o + len) : null;
}

/** An unsigned DER INTEGER's content as a number. */
export const derInt = (b: Buffer) => Number(BigInt(`0x${b.toString('hex') || '0'}`));

type Tlv = { tag: number; value: Buffer; end: number };
/** One tag-length-value at `at`, inside `raw`; throws when its length runs past the end. */
function tlv(raw: Buffer, at: number): Tlv {
  if (at + 2 > raw.length) throw new Error('DER is cut short');
  const tag = raw[at], first = raw[at + 1];
  let start = at + 2, length = first;
  if (first & 0x80) {
    const n = first & 0x7f;
    if (n === 0 || n > 4 || start + n > raw.length) throw new Error('a DER length cannot be read');
    length = raw.readUIntBE(start, n);
    start += n;
  }
  if (start + length > raw.length) throw new Error('DER is cut short');
  return { tag, value: raw.subarray(start, start + length), end: start + length };
}
function parts(raw: Buffer): Tlv[] {
  const out: Tlv[] = [];
  for (let at = 0; at < raw.length; at = out[out.length - 1].end) out.push(tlv(raw, at));
  return out;
}

/** Every extension of a certificate by its object identifier (hex), read from where extensions are and nowhere else.
 * `valueAfter` finds an identifier by its bytes, which is enough in a chip maker's certificate; in one whose other
 * fields carry text a stranger chose, such as the name of a build workflow, those bytes could be written into the text. */
export function certExtensions(raw: Buffer): Map<string, Buffer> {
  const tbs = parts(tlv(raw, 0).value)[0];
  const list = parts(tbs.value).find((p) => p.tag === 0xa3);
  const out = new Map<string, Buffer>();
  if (!list) return out;
  for (const ext of parts(tlv(list.value, 0).value)) {
    const fields = parts(ext.value);
    const id = fields[0], value = fields[fields.length - 1];
    if (id?.tag !== 0x06 || value?.tag !== 0x04) throw new Error('a certificate extension cannot be read');
    const key = id.value.toString('hex');
    if (out.has(key)) throw new Error('the certificate states one extension twice');
    out.set(key, value.value);
  }
  return out;
}

/** The text of a DER UTF8String. */
export function utf8Of(raw: Buffer): string {
  const t = tlv(raw, 0);
  if (t.tag !== 0x0c || t.end !== raw.length) throw new Error('not a DER text');
  return t.value.toString('utf8');
}
