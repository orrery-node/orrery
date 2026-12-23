'use client';

import { useEffect, useState } from 'react';
import { ONE_LINE, osOf } from '@/lib/first-computer';
import { CopyButton } from './parts';

/** The one line for the system this page is read on, to be copied. */
export default function OneLine({ joins = false }: { joins?: boolean }) {
  const [os, setOs] = useState(0);
  useEffect(() => setOs(osOf(navigator.userAgent)), []);
  return (
    <>
      <code className="num"><span>{os === 0 ? '>' : '$'}</span> {ONE_LINE[os].line}</code>
      <CopyButton text={ONE_LINE[os].line} joins={joins} />
    </>
  );
}
