'use client';

import { useEffect, useState } from 'react';
import type { OnSale } from '@/lib/keybuy';

/** What an answer of a key can come from right now, as the desk that sells it says. */
export default function KeyModels() {
  const [models, setModels] = useState<string[] | null>(null);
  useEffect(() => {
    fetch('/api/key').then(async (r) => setModels(r.ok ? ((await r.json()) as OnSale).models ?? null : null)).catch(() => undefined);
  }, []);
  return models?.length ? <>{models.join(', ')}.</> : <>DeepSeek, gpt-oss-120b, GLM-5.3, Qwen, Llama and others.</>;
}
