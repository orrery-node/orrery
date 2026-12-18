// /private: the switches that keep a router private, so a prompt goes sealed without each request asking for it. Each
// flag is the router's own, as `orrery router --help` gives it (node/src/cli.ts). node/test/private-lock.test.ts holds
// them to it.

export type LockRow = { flag: string; does: string };

export const LOCK: LockRow[] = [
  { flag: '--private-only', does: 'seals every request to an enclave your router verified, or refuses it. No suffix or header turns it off, and /v1/models lists only the models such an enclave serves' },
  { flag: '--private-models', does: 'lists <model>:private in /v1/models beside each chat model an enclave serves, so an editor or a chat app can pick private from its model menu' },
  { flag: '--agent-route inbox=private', does: 'sends every request from the agent named inbox sealed, whatever it asks for. An agent names itself with the x-orrery-agent header' },
  { flag: '--enclave-images <hex,...>', does: 'seals only to enclaves that booted one of these images' },
  { flag: '--trust-first-image', does: 'holds each enclave to the image it first showed your router. A node that lists another gets nothing sealed until you accept it with orrery enclaves --accept' },
];

export const LOCK_CMD = 'orrery router --private-only --trust-first-image';
