// /private: what a provider sets to serve sealed prompts, as provider.json for an AMD SEV-SNP node, and the line
// `orrery provider check` gives for it. The keys are the node's own (node/src/provider/node.ts ProviderConfig), and the
// line is the check's own (provider/sealed-path.ts upstreamPlaceLine, rendered as check.ts renderCheck does). What
// tee.renew does is provider/claim-renew.ts claimStep and the node's hourly claimTick.
// node/test/private-serve.test.ts holds them to it.

export const SERVE_CONFIG = `{
  "upstream": { "baseUrl": "http://127.0.0.1:8000/v1", "cacheSalt": true },
  "tee": { "mode": "snp", "report": "report.bin", "vcek": "vcek.der", "renew": true, "sealedOnly": true }
}`;

export type ServeRow = { key: string; does: string };

export const SERVE_ROWS: ServeRow[] = [
  { key: 'upstream.baseUrl', does: 'a model server in the same confidential VM, so a prompt sealed to you is answered inside what routers checked' },
  { key: 'tee.mode', does: 'snp with the chip\u2019s report and certificate for AMD SEV-SNP, or tdx with a quote for Intel TDX' },
  { key: 'tee.renew', does: 'keeps the claim on chain going: inside its last day, the node posts the next week-long claim itself, and when its enclave starts again with a new key or report, it replaces the claim as soon as it starts, or at its next hourly read, and says when routers seal to it again; if that post fails, it says routers refuse it until one goes through' },
  { key: 'tee.sealedOnly', does: 'answers only prompts sealed to the enclave key; a prompt in the clear is refused before it is served' },
  { key: 'upstream.cacheSalt', does: 'each wallet shares cached prompt prefixes only with itself, so no other wallet can time a guess at them' },
];

export const SERVE_CHECK = 'orrery provider check --config provider.json';

export const SERVE_SAYS = '✓ sealed prompts opened inside the enclave and answered by the model server on this machine (127.0.0.1), so no prompt sealed to you leaves what routers checked';
