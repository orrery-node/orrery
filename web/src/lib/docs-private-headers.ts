// /docs, Models and routes: the request headers that keep a request private, beside the :private suffix. Each name is
// one the router reads (node/src/router/server.ts, check-age.ts, image-pin.ts, key-pin.ts, payment-ask.ts); node/test/docs-private-headers.test.ts holds the
// list to the code, so a header the router stops reading cannot stay on the page.

export type PrivateHeader = { header: string; does: string };

export const PRIVATE_HEADERS: PrivateHeader[] = [
  { header: 'x-orrery-route: privacy', does: 'the same as :private: sealed, and only to a node whose enclave your router verified' },
  { header: 'x-orrery-max-check-age: 30', does: 'sealed as well, and only to an enclave your router checked in the last 30 seconds (1 to 86,400); when none was, nothing is sent and the refusal names the enclave checked most recently' },
  { header: 'x-orrery-enclave-image: <hex>', does: 'sealed as well, and only to a verified enclave that booted this image; send back the x-orrery-enclave-image a sealed answer carries to hold the next prompt to the same build. When none serves the model, nothing is sent' },
  { header: 'x-orrery-enclave-key: <hex>', does: 'sealed as well, and only to a verified enclave holding this key; send back the x-orrery-enclave-key a sealed answer carries to keep a conversation in the same enclave. When none serving the model holds it, nothing is sent' },
  { header: 'x-orrery-payment: inside', does: 'only to a node that reads the channel and the voucher inside the seal, so nothing in front of it sees which channel pays; every answer says which way its payment went under the same header. When none serving the model does, nothing is sent and the refusal names the nodes that read them from headers' },
  { header: 'x-orrery-task-private: 1', does: 'with x-orrery-task: every request of that job goes sealed from then on, whatever a later step asks' },
  { header: 'x-orrery-task-images: <hex>', does: 'with x-orrery-task: the job is private and only enclaves that booted one of these images answer it' },
  { header: 'x-orrery-receipt: 1', does: 'a streamed answer ends with the enclave it ran in and when your router last checked it' },
];
