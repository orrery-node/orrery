// /private: what a provider sets to serve sealed prompts, as provider.json for an AMD SEV-SNP node, and the lines
// `orrery provider check` gives for it. The keys are the node's own (node/src/provider/node.ts ProviderConfig), and the
// lines are the check's own, in its order (provider/check.ts renewCheckLine, sealedOnlyCheckLine, promptCacheCheckLine
// and provider/sealed-path.ts upstreamPlaceLine, then provider/key-rest.ts enclaveKeyRestLine for the data folder on an
// ext4 disk, rendered as check.ts renderCheck does). What
// tee.renew does is provider/claim-renew.ts claimStep and the node's hourly claimTick.
// node/test/private-serve.test.ts holds them to it.

export const SERVE_CONFIG = `{
  "dataDir": "/var/lib/orrery",
  "upstream": { "baseUrl": "http://127.0.0.1:8000/v1", "cacheSalt": true },
  "tee": { "mode": "snp", "report": "report.bin", "vcek": "vcek.der", "renew": true, "sealedOnly": true,
           "source": "you/your-image", "build": "build.json" }
}`;

export type ServeRow = { key: string; does: string };

export const SERVE_ROWS: ServeRow[] = [
  { key: 'upstream.baseUrl', does: 'a model server in the same confidential VM, so a prompt sealed to you is answered inside what routers checked' },
  { key: 'tee.mode', does: 'snp with the chip\u2019s report and certificate for AMD SEV-SNP, or tdx with a quote for Intel TDX' },
  { key: 'tee.source', does: 'from 1.20.0: the public GitHub repository your image was built from, so anybody can read what answers them; with tee.build, GitHub\u2019s record of that build, which routers check against the image the chip reported' },
  { key: 'tee.renew', does: 'keeps the claim on chain going: inside its last day, the node posts the next week-long claim itself, and when its enclave starts again with a new key or report, it replaces the claim as soon as it starts, or at its next hourly read, and says when routers seal to it again; if that post fails, it says routers refuse it until one goes through' },
  { key: 'tee.sealedOnly', does: 'answers only prompts sealed to the enclave key; a prompt in the clear is refused before it is served' },
  { key: 'upstream.cacheSalt', does: 'each wallet shares cached prompt prefixes only with itself, so no other wallet can time a guess at them' },
  { key: 'dataDir', does: 'a folder on the VM\u2019s own disk: the node keeps enclave.key there, the key that opens prompts sealed to it, so a folder shared in from the host would hand that key to whoever runs it' },
];

export const SERVE_CHECK = 'orrery provider check --config provider.json';

export const SERVE_SAYS = [
  '✓ claim renewal  on: this node posts a new claim on chain in the last 24 hours of the one it holds, and as soon as it starts with a key or report the claim does not name',
  '✓ sealed only    answers only prompts sealed to the enclave key its hardware report names; anything else is refused before it is served or owed',
  '✓ prompt cache   kept to each wallet: every sealed request reaches your model server with a salt made inside the enclave for the channel it was paid from, so no wallet is answered from another\'s cache',
  '✓ sealed prompts opened inside the enclave and answered by the model server on this machine (127.0.0.1), so no prompt sealed to you leaves what routers checked',
  '✓ enclave key    /var/lib/orrery/enclave.key is on ext4 (/), not a folder shared into this VM from outside it',
].join('\n');
