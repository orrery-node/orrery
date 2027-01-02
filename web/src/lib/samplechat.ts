// A chat for somebody who has none at hand: four months of two people who don't exist. It is a text that lies on this site,
// fetched like a picture. web/scripts/samplechat.py writes it.
export const SAMPLE_CHAT = 'made-up chat.txt';
export async function sampleChat(): Promise<File> {
  const r = await fetch('/samples/chat.txt');
  if (!r.ok) throw new Error('not there');
  return new File([await r.blob()], SAMPLE_CHAT, { lastModified: 1 });
}
