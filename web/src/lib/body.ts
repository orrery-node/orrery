// Server only. What a request carries, up to a length. A request can leave out how long it is, so it is counted as it comes in
// and left alone from there on.
export async function readUpTo(req: Pick<Request, 'headers' | 'body'>, most: number): Promise<string | null> {
  if (Number(req.headers.get('content-length') ?? 0) > most) return null;
  const from = req.body?.getReader(), utf8 = new TextDecoder();
  let out = '', n = 0;
  for (let r = await from?.read(); r && !r.done; r = await from!.read()) {
    if ((n += r.value.length) > most) { void from!.cancel().catch(() => undefined); return null; }
    out += utf8.decode(r.value, { stream: true });
  }
  return out + utf8.decode();
}

export const parsed = (text: string): unknown => { try { return JSON.parse(text); } catch { return null; } };
