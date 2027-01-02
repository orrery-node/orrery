import Link from 'next/link';
import { hand, type Place } from '@/lib/belongs';

/** Opens a file that is not for a question on the page it belongs on. It is not picked again, and it isn't sent. */
export default function OpenThere({ place, className }: { place: Place & { file: File }; className: string }) {
  return <Link href={place.at} className={className} style={{ whiteSpace: 'nowrap' }} onClick={() => hand(place.at, place.file)}>Open it there</Link>;
}
