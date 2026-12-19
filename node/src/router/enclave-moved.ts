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
