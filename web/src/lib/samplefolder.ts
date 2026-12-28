// The papers of one household, for somebody who would rather not try it with their own: made up, with nobody and no firm in
// them that exists. They lie on this site and are fetched like pictures.
import type { Named } from './papersin.ts';

export const SAMPLE_PAPERS = [
  'home/lease.pdf', 'home/renters-insurance.pdf', 'home/electricity-november.pdf', 'home/internet.pdf',
  'subscriptions/gym.pdf', 'subscriptions/phone-plan.pdf', 'subscriptions/storage-unit.pdf', 'subscriptions/lingoloop-receipt.txt',
  'car/extended-warranty.pdf', 'health/dentist-estimate.pdf', 'letters/landlord.eml', 'receipts/bicycle.pdf', 'notes.md',
] as const;
export const sampleFolder = (): Promise<Named[]> => Promise.all(SAMPLE_PAPERS.map(async (name) => {
  const r = await fetch(`/samples/folder/${name}`);
  if (!r.ok) throw new Error('not there');
  return { name, file: new File([await r.blob()], name.split('/').at(-1)!, { lastModified: 1 }) };
}));
