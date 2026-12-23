'use client';

import Link from 'next/link';
import { sharePaid } from '@/lib/node-face';
import OneField from './OneField';

/** One field: the demo asks this node a question now and pays it for the answer. */
export default function FirstAsk() {
  return (
    <OneField<{ answer: string; node: string; paid: string }>
      id="first-node"
      api="/api/first"
      field="node"
      label="Your node's wallet or listing"
      placeholder="Your wallet or listing"
      button="Ask my node"
      busy="Asking"
      idle="The demo pays your node for the answer, at the price you set."
      asking="Finding your node on Solana and asking it. This can take a minute."
      failed="This site could not ask just now. Try again in a minute."
      more={(got) => (
        <>
          {got.answer && <blockquote className="acheck__quote">{got.answer}</blockquote>}
          {got.node && (
            <p className="acheck__page">
              <Link href={`/address/${got.node}`}>Your node&apos;s page</Link>
              {got.paid && <a href={sharePaid(got.node, got.paid)} target="_blank" rel="noopener noreferrer">Post it on X</a>}
            </p>
          )}
        </>
      )}
    />
  );
}
