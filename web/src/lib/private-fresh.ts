// /private: how a request asks for a more recent check of the enclave than the router's own limit. The header is the
// router's (node/src/router/check-age.ts MAX_CHECK_AGE_HEADER) and the refusal is its own sentence, as the rehearsal
// printed it (tooOldLine); node/test/private-fresh.test.ts holds both to the code.

export const FRESH_HEADER = 'x-orrery-max-check-age';

export const FRESH_SECS = 30;

export const FRESH_CMD = `curl localhost:7171/v1/chat/completions -H '${FRESH_HEADER}: ${FRESH_SECS}' -d '{"model": "llama-3.3-70b", "messages": [...]}'`;

export const FRESH_REFUSED =
  "no enclave serving llama-3.3-70b was checked by this router in the last 10 s (x-orrery-max-check-age); the most recent, Vault Nine, was checked 20 s ago. This router checks every enclave each time it reads the map, every 60 s, and nothing was sent";
