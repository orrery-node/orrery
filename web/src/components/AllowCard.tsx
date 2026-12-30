'use client';

import { choices } from '@/lib/allowance';

const count = (n: number) => n.toLocaleString('en-US');
/** Dots to a row, so 50, 250 and 1,000 of them fill the same width. */
const ACROSS: Record<number, number> = { 50: 10, 250: 25, 1000: 40 };
const dots = (from: number, to: number, across: number) => Array.from({ length: Math.max(0, to - from) }, (_, i) => `M${((from + i) % across) + 0.18} ${Math.floor((from + i) / across) + 0.5}a.32 .32 0 1 0 .64 0a.32 .32 0 1 0-.64 0`).join('');

/** Every answer of a key as a dot, and in green the ones that go to the app. They come off the end. */
function Answers({ total, left, n, gone }: { total: number; left: number; n: number; gone: boolean }) {
  const across = ACROSS[total] ?? 25;
  return (
    <svg className={gone ? 'alw__dots is-gone' : 'alw__dots'} viewBox={`0 0 ${across} ${Math.ceil(total / across)}`} role="img" aria-label={gone ? `${count(left - n)} answers left on this key` : `${count(left)} answers left on this key, ${count(n)} of them for this app`}>
      <path className="alw__used" d={dots(left, total, across)} />
      <path d={dots(0, left - n, across)} />
      <path className="alw__pick" d={dots(left - n, left, across)} />
    </svg>
  );
}

/** What an app asks for, and what it would get. */
export default function AllowCard({ as: Title = 'h1', at, asked, total, left, n, onPick, gone = false, busy = false, children }: { as?: 'h1' | 'h3'; at: string; asked: number; total: number; left: number; n: number; onPick(n: number): void; gone?: boolean; busy?: boolean; children: React.ReactNode }) {
  return (
    <section className="alw" aria-label={`What ${at} asks for`}>
      <Title className="alw__title">
        <b>{at}</b> {gone ? <>has {n === 1 ? 'one' : count(n)} of your answers.</> : <>asks for {count(asked)} private answer{asked === 1 ? '' : 's'}.</>}
      </Title>
      <Answers total={total} left={left} n={n} gone={gone} />
      <p className="alw__left"><span className="num">{count(left - n)}</span> {gone ? 'left on your key' : 'stay on your key'}</p>
      {!gone && (
        <div className="alw__sizes" role="radiogroup" aria-label="How many answers it may use">
          {choices(asked, left).map((c) => <button key={c} type="button" role="radio" aria-checked={c === n} disabled={busy} onClick={() => onPick(c)}>{count(c)}</button>)}
        </div>
      )}
      {children}
    </section>
  );
}
