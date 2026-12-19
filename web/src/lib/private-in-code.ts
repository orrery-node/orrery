// /private: how your own code refuses an answer that was not sealed to an enclave. The header is the one the router
// writes itself on every answer it sealed to an enclave it verified, and on no other (node/src/router/server.ts
// enclaveHeaders); node/test/private-in-code.test.ts holds the name, the port and the :private model to the code.

export const SEALED_HEADER = 'x-orrery-sealed';

export const IN_CODE_NOTE = `Your router writes ${SEALED_HEADER}: 1 on every answer it sealed to an enclave it verified, and on no other. It sets the header itself and never passes one on from a node, so a node cannot claim it. One line in your code refuses anything else:`;

export const IN_CODE = `const r = await fetch('http://localhost:7171/v1/chat/completions', {
  method: 'POST',
  body: JSON.stringify({ model: 'llama-3.3-70b:private', messages }),
});
if (r.headers.get('${SEALED_HEADER}') !== '1') throw new Error('not sealed to an enclave');
console.log(r.headers.get('x-orrery-enclave'), r.headers.get('x-orrery-enclave-checked'));`;

export const IN_CODE_FORMATS = `The same holds on every API shape the router speaks: an Anthropic client on /v1/messages and an OpenAI Responses client on /v1/responses. Add :private to the model name and the answer carries the same ${SEALED_HEADER}: 1, streamed or not; a model no verified enclave serves is refused, in the shape that client reads, with nothing sent.`;

export const IN_CODE_LOCAL = 'An answer from the model server on your own computer (orrery router --local <url>) carries x-orrery-local: 1 instead. Nothing left the computer, so nothing was sealed.';
