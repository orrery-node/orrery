// /private: what comes back when a request that has to go sealed cannot be. Each row is one refusal as the router
// (node/src/router/server.ts refusedPrivate and forward, check-age.ts, image-pin.ts, policy.ts, secrets.ts) or a node in an enclave
// (node/src/provider/node.ts, sealed-only.ts, enclave-key.ts) gives it. node/test/private-refusals.test.ts holds them to it.

export const REFUSALS_NOTE = 'A request that has to go sealed is never sent in the clear instead. When no enclave your router verified can take it, the answer is a refusal: nothing was sent, nothing is owed, and a header names the rule that held it back. Every refusal from your router also lists, in x-orrery-private-models, the models a private prompt can reach right now.';

export type RefusalRow = { when: string; back: string; says: string };

export const REFUSALS: RefusalRow[] = [
  { when: 'the model is named with :private (or x-orrery-route: privacy) and no verified enclave serves it', back: '503 no_provider', says: 'why not, for each node that claims an enclave' },
  { when: 'x-orrery-max-check-age asks for a check more recent than any enclave serving the model has', back: '503 no_provider', says: 'x-orrery-max-check-age, echoed, and the enclave checked most recently' },
  { when: 'x-orrery-enclave-image names an image no verified enclave serving the model booted', back: '503 no_provider', says: 'x-orrery-enclave-image, echoed: send back the one a sealed answer carried to stay on that build' },
  { when: 'x-orrery-enclave-key names a key no verified enclave serving the model holds, as when that enclave started again with a new one', back: '503 no_provider', says: 'x-orrery-enclave-key, echoed: send back the one a sealed answer carried to stay in that enclave' },
  { when: 'the model is named with :private:root-<hex>, and only nodes outside an enclave state weight files whose root starts with those digits', back: '503 no_provider', says: 'the files root each enclave serving the model states, the nodes outside an enclave that state yours, and that without :root- the prompt goes sealed to those enclaves' },
  { when: 'with --seal-secrets, the request carries what looks like a key or a token', back: '503 no_provider', says: 'x-orrery-credential: the kind it looked like, never the value' },
  { when: 'with --seal-words, the request mentions a term on your list', back: '503 no_provider', says: 'x-orrery-seal-words-line: the line of your list, never the term' },
  { when: 'a private task, or an agent routed private, asks for a model no verified enclave serves', back: '503 no_provider', says: 'the task or the agent, and that every answer of it goes sealed or not at all' },
  { when: 'a node that answers sealed only gets a request not sealed to its enclave', back: '403 sealed_only', says: 'nothing to you: your router sends it again, sealed to that enclave if it verified it, or asks another node' },
  { when: 'a request reaches a node sealed to an enclave key it no longer holds', back: '409 enclave_key', says: 'nothing to you: your router seals nothing more to that node until its next read of the map, and asks the next enclave it verified; nothing is owed' },
];
