// Three invoices for somebody who has none at hand: made up, with nobody and no firm in them that exists. They lie on this
// site and are fetched like pictures.
export const SAMPLE_INVOICES = ['copper-heron.pdf', '2026-1187.pdf', 'scan_0031.pdf'] as const;
export const sampleInvoices = (): Promise<File[]> => Promise.all(SAMPLE_INVOICES.map(async (name) => {
  const r = await fetch(`/samples/invoices/${name}`);
  if (!r.ok) throw new Error('not there');
  return new File([await r.blob()], name, { lastModified: 1 });
}));
