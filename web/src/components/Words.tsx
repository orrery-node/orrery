import { said } from '@/lib/said';

/** A model's answer with its **marks** shown as they were meant. */
export default function Words({ text, live }: { text: string; live?: boolean }) {
  return said(text, live).map((r, i) => {
    const As = r.as;
    return As ? <As key={i}>{r.text}</As> : r.text;
  });
}
