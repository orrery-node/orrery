'use client';

import { useState } from 'react';
import { toComputer } from '@/lib/first-computer';

/** For a phone, where the command has nowhere to go: opens the phone's own share sheet with the command and this page, or
 * copies both when the browser has none. Without a command it sends the one line for each system. */
export default function SendToComputer({ command, className = 'copy' }: { command: string | null; className?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className={`${className} tosend`}
      onClick={async () => {
        const it = toComputer(command);
        try {
          if (navigator.share) return await navigator.share(it);
        } catch (e) {
          if ((e as Error).name === 'AbortError') return;
        }
        try {
          await navigator.clipboard.writeText(`${it.text}\n${it.url}`);
          setCopied(true);
          setTimeout(() => setCopied(false), 4000);
        } catch {
          setCopied(false);
        }
      }}
    >
      {copied ? 'Copied. Paste it to yourself' : 'Send to my computer'}
    </button>
  );
}
