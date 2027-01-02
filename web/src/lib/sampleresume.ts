// A résumé for somebody who has none at hand: made up, with nobody and no place in it that exists. It is a PDF that lies
// on this site, fetched like a picture.
export const SAMPLE_RESUME = 'made-up resume.pdf';
export async function sampleResume(): Promise<File> {
  const r = await fetch('/samples/resume.pdf');
  if (!r.ok) throw new Error('not there');
  return new File([await r.blob()], SAMPLE_RESUME, { lastModified: 1 });
}
