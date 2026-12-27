// A job offer for somebody who has no contract at hand: made up, with nobody and no firm in it that exists. It is a PDF
// that lies on this site, fetched like a picture.
export const SAMPLE_OFFER = 'made-up job offer.pdf';
const fetched = async (at: string, name: string, lastModified: number): Promise<File> => {
  const r = await fetch(at);
  if (!r.ok) throw new Error('not there');
  return new File([await r.blob()], name, { lastModified });
};
export const sampleOffer = (): Promise<File> => fetched('/samples/job-offer.pdf', SAMPLE_OFFER, 1);
/** The same offer as it came back, with six clauses changed. */
export const sampleBack = (): Promise<File> => fetched('/samples/job-offer-back.pdf', 'made-up job offer, sent back.pdf', 2);
