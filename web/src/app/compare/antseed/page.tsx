import Pair, { pairMeta } from '@/components/Pair';
import '../../onchain/onchain.css';
import '../compare.css';

export const metadata = pairMeta('antseed');

export default function Page() {
  return <Pair slug="antseed" />;
}
