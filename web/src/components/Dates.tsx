import { lasted, sayGap, sayLong, sayMonth, type Gap, type Resume, type Stay } from '@/lib/resume';

type Line = { key: string; what: string; long: string; when: string; from: number; to: number; kind: 'work' | 'school' | 'gap' };
const ofStay = (s: Stay, i: number): Line => ({ key: `s${i}`, what: s.what, long: lasted(s), when: s.years ? `${Math.floor(s.from / 12)} to ${s.now ? 'now' : Math.floor(s.to / 12)}` : `${sayMonth(s.from)} to ${s.now ? 'now' : sayMonth(s.to)}`, from: s.from, to: s.to, kind: s.school ? 'school' : 'work' });
const ofGap = (g: Gap, i: number): Line => ({ key: `g${i}`, what: 'Nothing listed', long: sayGap(g), when: `${sayMonth(g.from)} to ${g.before ? sayMonth(g.to) : 'now'}`, from: g.from, to: g.before ? g.to : g.to + 1, kind: 'gap' });

/** The years of a résumé on one line, each job where it stood and each gap where nothing does, as this browser counted them. */
export default function Dates({ r }: { r: Resume }) {
  const lines = [...r.stays.map(ofStay), ...r.gaps.map(ofGap)].sort((a, b) => b.to - a.to || b.from - a.from), first = Math.min(...lines.map((l) => l.from)), wide = Math.max(1, r.today - first + 1);
  const [longest] = r.gaps, n = r.short.length;
  return (
    <div className="kept__found kept__clauses kept__out dates">
      <p>
        <b>{!longest ? 'Every month is accounted for' : r.gaps.length === 1 ? `${sayGap(longest).replace(/^a/, 'A')} with nothing listed` : `${r.gaps.length} gaps, the longest ${sayGap(longest)}`}</b>
        {n > 0 && `, and ${n === 1 ? 'one job' : `${n} jobs`} that ended within a year`}
      </p>
      <dl>
        {lines.map((l) => (
          <div key={l.key} data-kind={l.kind}>
            <dt>{l.what}</dt>
            <dd><i className="dates__at" aria-hidden="true"><b style={{ left: `${((l.from - first) / wide) * 100}%`, width: `${((l.to - l.from + 1) / wide) * 100}%` }} /></i></dd>
            <dd><b>{l.long}</b><small>{l.when}</small></dd>
          </div>
        ))}
      </dl>
      <p>
        {r.says && <>It says &ldquo;{r.says.words}&rdquo;, and its jobs add up to {sayLong(r.worked)}. </>}
        {r.others && <>The part under References goes nowhere: those names and numbers belong to other people. </>}
        Your browser counted this from the dates, with no AI, and can miss one that is written in an unusual way.
      </p>
    </div>
  );
}
