import Pair, { pairMeta } from '@/components/Pair';
import '../../onchain/onchain.css';
import '../compare.css';

export const metadata = pairMeta('surplus');

export default function Page() {
  return <Pair slug="surplus" />;
}
