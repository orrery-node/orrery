'use client';

import { useEffect, useRef } from 'react';
import { reducedMotion } from '@/lib/bus';

/** The door at the top of /vault. It opens once, and stays open. */
export default function VaultDoor() {
  const clip = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const v = clip.current;
    if (!v) return;
    if (reducedMotion()) v.poster = '/vault/inside.webp';
    else v.play().catch(() => { v.poster = '/vault/inside.webp'; });
  }, []);
  return <video ref={clip} src="/vault/open.mp4" poster="/vault/shut.webp" width={1600} height={800} muted playsInline preload="auto" aria-hidden="true" />;
}
