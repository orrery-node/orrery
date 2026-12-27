// A hospital bill for somebody who has none at hand: made up, with nobody and no hospital in it that exists. It is a PDF that
// lies on this site, fetched like a picture.
export const SAMPLE_BILL = 'made-up hospital bill.pdf';
export const sampleBill = async (): Promise<File> => {
  const r = await fetch('/samples/hospital-bill.pdf');
  if (!r.ok) throw new Error('not there');
  return new File([await r.blob()], SAMPLE_BILL, { lastModified: 1 });
};
