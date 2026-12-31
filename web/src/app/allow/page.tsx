import type { Metadata } from 'next';
import Allow from '@/components/Allow';
import { Mark } from '@/components/Mark';
import { NAME } from '@/brand';
import '../key/key.css';
import './allow.css';

export const metadata: Metadata = {
  title: `Give an app private AI answers — ${NAME}`,
  description: 'An app asks for answers from your key. You say how many it may use, and it never gets the key.',
  robots: { index: false, follow: false },
};

/** The window public/app.js opens. */
export default function AllowPage() {
  return (
    <main className="alwp">
      <p className="alwp__by"><Mark id="allow" size={18} /> {NAME} <span>orrerynode.com</span></p>
      <Allow />
    </main>
  );
}
