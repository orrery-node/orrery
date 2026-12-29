import { SIGNED_MEANS, vouchLine, type Vouch } from '@/lib/signedtalk';

/** Under an answer out of an opened file: whether it is still what the computer signed. Nothing under one that was just given. */
export default function Vouched({ by, last }: { by: Vouch | undefined; /** The last one says what a signature is. */ last?: boolean }) {
  if (!by) return null;
  return (
    <div className="vouch" data-state={by.state === 'held' && by.asked !== 'all' ? 'part' : by.state}>
      {vouchLine(by)}{last && by.state !== 'none' && ` ${SIGNED_MEANS}`}
    </div>
  );
}
