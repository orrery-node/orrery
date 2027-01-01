'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { OnSale } from '@/lib/keybuy';

let asked: Promise<OnSale | null> | null = null;
/** What the desk that sells the keys says, asked for once a page. */
const now = () => (asked ??= fetch('/api/key').then((r) => (r.ok ? (r.json() as Promise<OnSale>) : null)).catch(() => null));
const useSale = (): OnSale | null => {
  const [sale, setSale] = useState<OnSale | null>(null);
  useEffect(() => void now().then(setSale), []);
  return sale;
};

/** What an answer of a key can come from right now. */
export default function KeyModels() {
  const models = useSale()?.models;
  return models?.length ? <>{models.join(', ')}.</> : <>DeepSeek, gpt-oss-120b, GLM-5.3, Qwen, Llama and others.</>;
}

/** What a picture takes of a key, while keys draw here. */
export function KeyPicture() {
  const n = useSale()?.picture;
  return !n ? null : (
    <div>
      <dt>It draws too</dt>
      <dd>A picture on <Link href="/draw">/draw</Link> takes {n === 1 ? 'one answer' : `${n} answers`} of your key, and none when nobody draws it. What you type goes to the computer that draws, sealed. The free ones of a day go first.</dd>
    </div>
  );
}
