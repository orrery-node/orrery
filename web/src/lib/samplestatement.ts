// Eight months of a bank statement for somebody who has none at hand: nobody's, with firms in it that do not exist. It lies on
// this site and is fetched like a picture; scripts/sample-statement.mjs writes it.
export const SAMPLE_STATEMENT = 'made-up statement.csv';
export const sampleStatement = async (): Promise<File> => {
  const r = await fetch('/samples/bank-statement.csv');
  if (!r.ok) throw new Error('not there');
  return new File([await r.blob()], SAMPLE_STATEMENT, { lastModified: 1 });
};
