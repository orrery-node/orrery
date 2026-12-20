// x-orrery-enclave-image on a request: the prompt goes sealed, and only to an enclave this router verified that booted
// one of the named images. A sealed answer carries the first 32 hex characters of its enclave's image under the same
// header, so a client can send that back and hold its next prompt to the very build that answered the last one.

export const ENCLAVE_IMAGE_HEADER = 'x-orrery-enclave-image';

/** The images a request names, lowercased, or null when it names none. Anything that is not a comma list of image
 * measurements in hex, 32 to 96 characters each and not all zero, is refused before anything is sent. */
export function parseImagePin(raw: unknown): string[] | null {
  if (raw === undefined) return null;
  const images = String(raw).split(',').map((h) => h.trim().toLowerCase()).filter(Boolean);
  if (!images.length || images.some((h) => !/^[0-9a-f]{32,96}$/.test(h) || /^0+$/.test(h)))
    throw new Error(`${ENCLAVE_IMAGE_HEADER} is a comma list of enclave image measurements in hex, 32 to 96 characters each (a sealed answer carries the first 32 of its enclave's under the same header), and nothing was sent`);
  return images;
}

/** Whether an enclave that booted this measurement is one the request names. */
export const bootedOneOf = (measurement: Uint8Array, images: string[]) => {
  const booted = Buffer.from(measurement).toString('hex');
  return images.some((h) => booted.startsWith(h));
};

/** The refusal when no verified enclave serving the model booted an image the request names. */
export const imagePinRefusedLine = (model: string, images: string[]) =>
  `no provider with a verified enclave that booted ${images.length === 1 ? `image ${images[0]}` : `one of the images ${images.join(', ')}`} serves ${model}, so nothing was sent`;
