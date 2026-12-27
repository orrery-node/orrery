// A lab report for somebody who has none at hand: made up, with nobody and no laboratory in it that exists. It is a PDF that
// lies on this site, fetched like a picture.
export const SAMPLE_RESULTS = 'made-up blood test.pdf';
export const sampleResults = async (): Promise<File> => {
  const r = await fetch('/samples/blood-results.pdf');
  if (!r.ok) throw new Error('not there');
  return new File([await r.blob()], SAMPLE_RESULTS, { lastModified: 1 });
};
