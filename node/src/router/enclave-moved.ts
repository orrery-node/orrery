// A node in an enclave refused a sealed request with 409 enclave_key: it holds another enclave key than the claim this
// router read, as when its enclave started again and its new claim is not read yet. Nothing is read from the chain for
// it now: the node gets nothing more sealed until the next read of the map checks its claim and its report again, and
// the request goes on to the next enclave this router verified. The node said what happened, so it is not counted against.

export const ENCLAVE_KEY_MOVED = 'holds another enclave key than its claim this router read; checked again on the next read of the map';

export class EnclaveKeyMoved extends Error {
  constructor() {
    super('holds another enclave key than the claim this router read (409 enclave_key); nothing more is sealed to it until the next read of the map');
  }
}

export const enclaveKeyMovedLine = (name: string) =>
  `${name} holds another enclave key than the claim this router read (409 enclave_key): nothing more is sealed to it until the next read of the map checks its claim and report again, and the request goes to the next enclave this router verified; nothing is counted against the node`;

/** What the next read of the map says about a node that answered 409 enclave_key since the read before: it passes again. */
export const keyMovedAgainLine = (name: string, models: number) =>
  `private inference: ${name} passes this router's checks again since its 409 enclave_key: its claim on chain names the key its report shows, so :private requests for its ${models} model${models === 1 ? '' : 's'} can be sealed to it again`;

/** Or it still does not, and why; a report that names another key clears once the node posts a claim for its own key. */
export const keyMovedStillLine = (name: string, why: string) =>
  `private inference: ${name} still does not pass this router's checks since its 409 enclave_key (${why}), so nothing is sealed to it${why === 'report names another key' ? '; that clears once it posts a claim for the key it runs with' : ''}`;

/** Seconds until a router's next read of the map, which checks again a node that answered 409 enclave_key: what
 * Retry-After says on a :private refusal while such a node serves the model. A read that is overdue (the map could not
 * be read) is said as one whole period, the most the next one can be away. */
export const nextReadSecs = (refreshedAt: number, refreshSecs: number, now: number): number => {
  const due = refreshedAt + refreshSecs * 1000;
  return due <= now ? refreshSecs : Math.max(1, Math.ceil((due - now) / 1000));
};
