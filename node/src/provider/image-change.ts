// A node in an enclave that posts a claim stating another image than the one on chain: routers started with
// --trust-first-image hold each node to the image they first verified, so from that claim on they send it no sealed
// request until their owners accept the new image. The operator hears it when the claim goes out, not from a quiet
// fall in sealed requests.

const short = (h: string) => (h.length > 16 ? `${h.slice(0, 8)}\u2026${h.slice(-4)}` : h);

/** The line a node says when the claim it posts changes the enclave image on chain; null when the listing claimed no
 * enclave before, or the same image. `address` is the node's listing, as routers name it. */
export function imageChangeLine(o: { was: { kind: number; measurement: Uint8Array } | null; now: Uint8Array; address: string }): string | null {
  if (!o.was || o.was.kind === 0) return null;
  const was = Buffer.from(o.was.measurement).toString('hex'), now = Buffer.from(o.now).toString('hex');
  if (was === now) return null;
  return `this claim changes the enclave image on chain from ${short(was)} to ${short(now)}: routers started with --trust-first-image that hold this node to ${short(was)} send it no sealed request until their owners run orrery enclaves --accept ${o.address}`;
}
