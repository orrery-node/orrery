import type { Attached } from '@/lib/attach';
import LookedUp from './LookedUp';
import type { Vouch } from '@/lib/signedtalk';
import type { Answer } from './useAsk';
import Vouched from './Vouched';
import Words from './Words';

/** What the computers asked before this one said to the same question, each closed until somebody wants to compare. */
export default function Also({ answers, asked, vouched }: { answers: Answer[]; vouched?: Vouch[]; /** The question, with the file that went along. */ asked: { q: string; file?: Attached | null } }) {
  return answers.map(({ text, paid }, i) => (
    <details className="also" key={paid.provider.address}>
      <summary>{paid.provider.name} answered it too{paid.totalMs > 0 && `, in ${(paid.totalMs / 1000).toFixed(1)} s`}</summary>
      <p><Words text={text} /></p>
      <LookedUp answer={text} turns={[asked]} />
      <Vouched by={vouched?.[i]} />
    </details>
  ));
}
