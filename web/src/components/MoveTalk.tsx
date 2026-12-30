'use client';

import MoveIt from './MoveIt';
import type { Run } from './useAsk';

/** The way to go on with a talk on another device. */
export default function MoveTalk({ run }: { run: Run }) {
  const make = async () => {
    const [{ dayOf, talkText }, { talkOfRun }, { toSave }] = await Promise.all([import('@/lib/talk'), import('@/lib/talkrun'), import('@/lib/signedby')]);
    return talkText(await toSave(talkOfRun(run, dayOf(new Date()))));
  };
  return <MoveIt make={make} upTo={run.text} label="Continue on another device" what="The talk" there="The talk opens there and goes on." />;
}
