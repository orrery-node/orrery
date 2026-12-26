import Pair, { pairMeta } from '@/components/Pair';
import '../../onchain/onchain.css';
import '../compare.css';

export const metadata = pairMeta('chutes');

export default function Page() {
  return <Pair slug="chutes" />;
}
