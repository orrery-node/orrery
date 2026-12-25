// /docs, the provider.json table: the settings that put a node in an enclave. Each is one the node reads when it starts
// (node/src/provider/node.ts ProviderConfig, tee/snp.ts snpClaim, tee/tdx.ts tdxClaim); node/test/docs-tee-config.test.ts
// holds the rows to the code.

export type TeeRow = { key: string; does: string };

export const TEE_ROWS: TeeRow[] = [
  { key: 'tee.mode', does: 'snp on an AMD SEV-SNP VM, tdx on an Intel TDX VM. The node makes an enclave key, keeps it as enclave.key in its data folder, and serves the hardware report routers check before they seal a prompt to it; orrery provider attest then posts the claim on chain. dev is a stand-in for testing that routers never count as verified' },
  { key: 'tee.report / tee.vcek', does: 'with snp: the report the AMD CPU signed with the node\u2019s enclave key in its report data (raw bytes), and the chip\u2019s certificate (DER). A report made for another key, or by a VM launched with debugging allowed, stops the node at start. It measures what was loaded when the VM was launched, so launch it with the kernel measured too (kernel-hashes=on in QEMU)' },
  { key: 'tee.quote', does: 'with tdx: the quote the Intel CPU signed with the node\u2019s enclave key in its report data. The same two things stop the node at start, and so does a VM that did not measure the kernel it started. The image it claims covers all five of the quote\u2019s measurements (MRTD and RTMR0 to RTMR3)' },
  { key: 'tee.source / tee.build', does: 'from 1.20.0: the public GitHub repository your image was built from (owner/name), and the file with GitHub\u2019s record of that build, which actions/attest writes in the workflow of a tagged release. The node checks the record when it starts and passes it on, and routers check it too: the repository, the tag, the public log, and that the image in it is the one the chip reported. Without them a router seals to your node only when its owner names your image or takes any' },
];
