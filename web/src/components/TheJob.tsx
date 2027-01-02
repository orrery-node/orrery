'use client';

import { useState } from 'react';
import { byLine, type Job } from '@/lib/jobad';
import { sayLong } from '@/lib/resume';

/** As many lines of a job as anybody works through before they write. */
const MOST = 7;
const many = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;

/** The job somebody wants beside their résumé: which of its words theirs doesn't have, line by line, as this browser found them. */
export default function TheJob({ job, worked, onJob }: { job?: Job; /** Months the dates add up to. */ worked: number; /** True when that was a posting. */ onJob?: (text: string | null) => Promise<boolean> }) {
  const [text, setText] = useState(''), [not, setNot] = useState(false);
  const put = async (t: string) => { if (onJob && !(await onJob(t))) return setNot(true); setNot(false); setText(''); };

  if (!job) return !onJob ? null : (
    <div className="kept__found job">
      <p><b>Is it for one job?</b> Paste the posting. Your browser shows which of its words your résumé doesn&apos;t have.</p>
      <form onSubmit={(e) => { e.preventDefault(); void put(text); }}>
        <label className="sr" htmlFor="the-job">The job posting</label>
        <textarea id="the-job" rows={3} value={text} placeholder="The whole posting, the way their site has it" onPaste={(e) => e.stopPropagation()} onChange={(e) => { setText(e.target.value); setNot(false); }} />
        <button type="submit" className="pill" disabled={text.trim().length < 80}>Compare</button>
      </form>
      <p>{not ? <span role="status">That doesn&apos;t read like a job posting. Paste all of it, with what they ask for, or look at </span> : 'None at hand? Look at '}<button type="button" className="att__try" onClick={() => void import('@/lib/samplejob').then((m) => put(m.SAMPLE_JOB))}>one we made up</button>.</p>
    </div>
  );

  const rows = byLine(job), shown = rows.slice(0, MOST), rest = rows.slice(MOST).flatMap((r) => r.words), n = job.missing.length;
  return (
    <div className="kept__found kept__clauses kept__out job">
      <p><b>{n ? `${many(n, 'word')} the job asks with ${n === 1 ? 'isn\u2019t' : 'aren\u2019t'} in your résumé` : 'Every word that stands out in the job is in your résumé'}</b>{n > 0 && job.both.length > 0 && `, and ${job.both.length} ${job.both.length === 1 ? 'is' : 'are'} in both`}</p>
      <dl>
        {job.wants && <div data-has={job.wants.years * 12 <= worked || undefined}><dt>{job.wants.words}</dt><dd>Your jobs add up to {sayLong(worked)}.</dd></div>}
        {shown.map((r) => <div key={r.line}><dt>{r.words.join(', ')}</dt><dd>{r.line}</dd></div>)}
      </dl>
      <p>
        {rest.length > 0 && <>And {rest.join(', ')}. </>}
        {job.both.length > 0 && <>In both: {job.both.slice(0, 12).join(', ')}{job.both.length > 12 ? ' and more' : ''}. </>}
        Write in a word only if it&apos;s true of you. Your browser compared the words, with no AI, so it can&apos;t tell when two of them mean the same.{onJob && <> <button type="button" className="att__try" onClick={() => void onJob(null)}>Take the job away</button></>}
      </p>
    </div>
  );
}
