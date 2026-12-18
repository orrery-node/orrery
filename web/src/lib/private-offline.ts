// /private: checking an Intel TDX quote on a computer with no network, every check included. The file names are the
// ones orrery keeps the chip maker's lists under (node/src/tee/crl.ts fetchCrls, CRL_URLS; tee/lists-from-files.ts),
// and the TCB file is for the platform family of the Sapphire Rapids quote the tests use. node/test/private-offline.test.ts
// holds them to it.

export const OFFLINE_CMD = 'orrery enclave verify --quote quote.dat --crl intel-0.crl,intel-1.crl,intel-2.crl --tcb tdx-50806f000000.json';

export const OFFLINE_FROM = { crl: '~/.orrery/crl', tcb: '~/.orrery/tcb' };

export const OFFLINE_NOTE = `Copy the revocation lists from ${OFFLINE_FROM.crl} and Intel\u2019s TCB list from ${OFFLINE_FROM.tcb} on a machine that ran a check online. Their signatures are checked against the pinned roots all the same, so a copy counts only as far as Intel signed it.`;
