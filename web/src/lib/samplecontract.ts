// A job offer for somebody who has no contract at hand: made up, with nobody and no firm in it that exists. It is a PDF
// that lies on this site, fetched like a picture.
export const SAMPLE_OFFER = 'made-up job offer.pdf';
export async function sampleOffer(): Promise<File> {
  const r = await fetch('/samples/job-offer.pdf');
  if (!r.ok) throw new Error('not there');
  return new File([await r.blob()], SAMPLE_OFFER);
}
