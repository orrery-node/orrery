import Take from './Take';
import { screens, TAKES, type Recorded } from '@/lib/take';
import javascript from '../../public/takes/javascript.json';
import lease from '../../public/takes/lease.json';
import log from '../../public/takes/log.json';
import python from '../../public/takes/python.json';
import review from '../../public/takes/review.json';
import sql from '../../public/takes/sql.json';

const recorded = { lease, python, javascript, log, sql, review } as unknown as Record<(typeof TAKES)[keyof typeof TAKES]['file'], Recorded>;

/** One recording, sent with its last screen drawn; the rest of it is fetched when somebody is close to it. */
export default function Filmed({ of }: { of: keyof typeof TAKES }) {
  const take = TAKES[of], t = recorded[take.file];
  return <Take {...take} last={screens(t).at(-1)!} ms={t.ms} />;
}
