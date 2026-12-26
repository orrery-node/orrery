import type { Answer } from './useAsk';
import Words from './Words';

/** What the computers asked before this one said to the same question, each closed until somebody wants to compare. */
export default function Also({ answers }: { answers: Answer[] }) {
  return answers.map(({ text, paid }) => (
    <details className="also" key={paid.provider.address}>
      <summary>{paid.provider.name} answered it too, in {(paid.totalMs / 1000).toFixed(1)} s</summary>
      <p><Words text={text} /></p>
    </details>
  ));
}
