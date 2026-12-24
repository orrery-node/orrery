'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Tape from '@/components/Tape';
import { PROGRAM_ID } from '@/brand';
import { byModel, check, hashes, isStart, parseBill, raised, type Bill, type OnSolana, type Verdict } from '@/lib/bill';

type Chain = Record<string, OnSolana | null>;
type Open = { bill: Bill; chain: Chain; sample: boolean };
const usd = (u: bigint) => `$${(u / 1_000_000n).toLocaleString('en-US')}.${(u % 1_000_000n).toString().padStart(6, '0')}`;
const short = (h: string) => `${h.slice(0, 4)} ${h.slice(4, 8)} … ${h.slice(-4)}`;
const brief = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;
const count = (n: number) => `${n.toLocaleString('en-US')} answer${n === 1 ? '' : 's'}`;
const BIGGEST = 64 * 1024 * 1024;

/** The verdict in words: a heading, and one sentence under it. */
export function saying(v: Verdict | null, closed: boolean): { tone: 'good' | 'bad' | 'plain'; head: string; body: string } {
  if (closed) return { tone: 'plain', head: 'This channel is closed', body: 'The program keeps nothing about a channel after that, so there is no hash left to compare with.' };
  if (!v) return { tone: 'plain', head: '', body: '' };
  if (v.state === 'same') return { tone: 'good', head: 'The same', body: 'These lines make the hash on Solana. None was changed, added or left out since it was paid.' };
  if (v.state === 'changed') return { tone: 'bad', head: 'Not the same', body: `Line ${v.line.toLocaleString('en-US')} is not what was written after that answer.` };
  if (v.state === 'different') return { tone: 'bad', head: 'Not the same', body: 'The total is what was cashed and the hash is another, so a line in here is not what was paid.' };
  if (v.state === 'uncashed') return { tone: 'plain', head: 'Nothing cashed yet', body: 'The node has not taken its money out, so Solana holds no hash to compare with. Check again after it does.' };
  return { tone: 'plain', head: 'Nothing here to compare', body: 'What was cashed is not in these lines: they begin after it.' };
}

export default function BillCheck() {
  const [open, setOpen] = useState<Open | null>(null), [picked, setPicked] = useState(0), [cheat, setCheat] = useState(false);
  const [busy, setBusy] = useState(false), [wrong, setWrong] = useState(''), [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null), result = useRef<HTMLDivElement>(null);

  const show = (o: Open) => {
    // The channel with the most answers first: the one worth looking at.
    const most = o.bill.channels.reduce((b, c, i, all) => (c.lines.length > all[b].lines.length ? i : b), 0);
    setCheat(false); setPicked(most); setOpen(o);
  };
  const read = async (file: File | undefined) => {
    if (!file || busy) return;
    setBusy(true); setWrong('');
    try {
      if (file.size > BIGGEST) throw new Error('This file is over 64 MB. A terminal checks it: npx orrery-node bill --check <file>');
      const bill = parseBill(await file.text());
      if (bill.program !== PROGRAM_ID) throw new Error('This bill is for channels of another program than the one on Solana mainnet.');
      const res = await fetch(`/api/channel?at=${bill.channels.map((c) => c.channel).join(',')}`).catch(() => null);
      const body = (await res?.json().catch(() => null)) as { channels?: Chain; error?: string } | null;
      if (!body?.channels) throw new Error(body?.error ?? 'This site did not answer. Try again in a moment.');
      show({ bill, chain: body.channels, sample: false });
    } catch (e) {
      setWrong((e as Error).message);
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  };
  // The page opens with a real one printed beside the words, and its result behind a button.
  const [sample, setSample] = useState<Open | null>(null);
  useEffect(() => {
    void import('@/data/sample-bill.json').then((m) => { const s = m.default as unknown as { bill: unknown; chain: Chain }; setSample({ bill: parseBill(JSON.stringify(s.bill)), chain: s.chain, sample: true }); }, () => {});
  }, []);

  // A file let go anywhere on the page is taken, and never opened by the browser in its place.
  const readNow = useRef(read);
  readNow.current = read;
  useEffect(() => {
    const files = (e: DragEvent) => !!e.dataTransfer?.types.includes('Files');
    const hover = (e: DragEvent) => { if (files(e)) { e.preventDefault(); setOver(true); } };
    const leave = (e: DragEvent) => { if (!e.relatedTarget) setOver(false); };
    const drop = (e: DragEvent) => { if (files(e)) { e.preventDefault(); setOver(false); void readNow.current(e.dataTransfer!.files[0]); } };
    window.addEventListener('dragover', hover); window.addEventListener('dragleave', leave); window.addEventListener('drop', drop);
    return () => { window.removeEventListener('dragover', hover); window.removeEventListener('dragleave', leave); window.removeEventListener('drop', drop); };
  }, []);
  useEffect(() => { if (open) result.current?.focus({ preventScroll: window.innerWidth > 860 }); }, [open]);

  const on = open ?? sample, one = on?.bill.channels[picked] ?? null, chain = one ? on!.chain[one.channel] ?? null : null;
  const seen = useMemo(() => {
    if (!one) return null;
    const answers = one.lines.reduce((n, l) => n + (isStart(l) ? 0 : 1), 0), up = cheat ? raised(one.lines, Math.min(38, Math.floor(answers * 0.7))) : null, lines = up?.lines ?? one.lines;
    // A file that says another node was paid than the channel pays is not that channel's bill.
    const node = one.lines.find(isStart)?.node, elsewhere = chain && node && node !== chain.node;
    const verdict: Verdict | null = !chain ? null : elsewhere ? { state: 'changed', line: 1 } : check(lines, chain), rows = hashes(lines), models = byModel(lines);
    return { answers, verdict, rows, models, row: up?.row ?? null, proved: verdict?.state === 'same' ? rows.length - 1 - verdict.later.answers : null, total: models.reduce((n, m) => n + m.units, 0n) };
  }, [one, chain, cheat]);
  const said = seen ? saying(seen.verdict, !chain) : null, v = seen?.verdict;
  const mine = v?.state === 'same' ? chain!.usageHash : v?.state === 'different' || v?.state === 'changed' ? seen!.rows.at(-1 - restOf(one!, chain!))! : null;

  return (
    <div className={`bill${open ? ' is-open' : ''}${over ? ' is-over' : ''}`}>
      <div className="bill__side">
        <h1><span className="lead">What it cost, proved.</span> What you asked, <br />not in it.</h1>
        <p className="bill__lede">Drop the file <code>orrery bill --out</code> wrote. This page makes the hash again from its lines, in your browser, and compares it with the one Solana holds.</p>
        <div className="cta">
          <button type="button" className="pill" disabled={busy} onClick={() => input.current?.click()}>{busy ? 'Asking Solana…' : open && !open.sample ? 'Check another' : 'Choose a file'}</button>
          {sample && !open?.sample && <button type="button" className="ghost" onClick={() => { setWrong(''); show(sample); }}>{open ? 'See ours' : 'See what ours says'}</button>}
          <input ref={input} type="file" accept=".json,application/json" className="sr" tabIndex={-1} aria-label="A bill to check" onChange={(e) => void read(e.target.files?.[0])} />
        </div>
        <p className="bill__wrong" role="alert">{wrong}</p>

        {open && one && seen && said && (
          <div className="bill__result" ref={result} tabIndex={-1} aria-live="polite">
            {open.bill.channels.length > 1 && (
              <div className="bill__pick" role="group" aria-label="Channels in this file">
                {open.bill.channels.map((c, i) => <button key={c.channel} type="button" aria-pressed={i === picked} onClick={() => { setPicked(i); setCheat(false); }}>{c.name ?? brief(c.channel)}</button>)}
              </div>
            )}
            <h2 className={`bill__said is-${said.tone}`}>{said.head}</h2>
            <p>{said.body}</p>
            {(cheat || v?.state === 'same') && (
              <p className="bill__try">
                <button type="button" className={cheat ? 'pill' : 'pill pill--gray'} onClick={() => setCheat(!cheat)}>{cheat ? 'Put the price back' : 'Raise one price by $0.000001'}</button>
                <span>{cheat ? 'Every row below it came out different' : 'and see what a changed bill looks like'}</span>
              </p>
            )}
            <dl>
              {chain && BigInt(chain.redeemed) > 0n && <div><dt>On Solana</dt><dd><span className="num">{short(chain.usageHash)}</span><span>{usd(BigInt(chain.redeemed))} cashed</span></dd></div>}
              {mine && <div className={said.tone === 'bad' ? 'is-bad' : ''}><dt>This bill</dt><dd><span className="num">{short(mine)}</span><span>{v?.state === 'same' ? `${count(v.answers)}, ${usd(v.units)}` : count(seen.answers)}</span></dd></div>}
              {v?.state === 'same' && v.from > 0n && <div><dt>Before that</dt><dd><span>{usd(v.from)} these lines do not cover</span></dd></div>}
              {v && 'later' in v && v.later.answers > 0 && <div><dt>Since then</dt><dd><span>{count(v.later.answers)} not cashed yet</span><span>{usd(v.later.units)}</span></dd></div>}
              {chain && <div><dt>Paid by</dt><dd>{open.sample ? <span className="num">{brief(chain.payer)}</span> : <a className="num" href={`https://solscan.io/account/${chain.payer}`} target="_blank" rel="noopener noreferrer">{brief(chain.payer)}</a>}</dd></div>}
              {chain && <div><dt>Paid to</dt><dd><span>{one.name ?? 'a node'}</span>{open.sample ? <span className="num">{brief(chain.node)}</span> : <a className="num" href={`/address/${chain.node}`}>{brief(chain.node)}</a>}</dd></div>}
            </dl>
            <table>
              <thead><tr><th>Model</th><th>Answers</th><th>Tokens in</th><th>Tokens out</th><th>Paid</th></tr></thead>
              <tbody>{seen.models.map((m) => <tr key={m.model}><td>{m.model}</td><td>{m.answers.toLocaleString('en-US')}</td><td>{m.in.toLocaleString('en-US')}</td><td>{m.out.toLocaleString('en-US')}</td><td>{usd(m.units)}</td></tr>)}</tbody>
            </table>
            {open.sample && <p className="bill__small">From our test network: a bill our own tests paid, with what the program held for it.</p>}
          </div>
        )}
      </div>
      <div className="bill__tape">
        {seen && <Tape rows={seen.rows} wrong={seen.row} proved={seen.proved} />}
        {seen && <p className="bill__key">1 row = 1 answer, 32 bytes{seen.proved === null ? '' : '. Solana keeps the green one'}</p>}
        {over && <p className="bill__drop">Let go to check it</p>}
      </div>
    </div>
  );
}

/** How many answers at the end of these lines were signed for after the total that was cashed. */
function restOf(c: Bill['channels'][number], chain: OnSolana): number {
  let paid = 0n, n = 0;
  for (const l of c.lines) {
    if (isStart(l)) paid = BigInt(l.paid);
    else { paid += BigInt(l.cost); if (paid > BigInt(chain.redeemed)) n++; }
  }
  return Math.min(n, c.lines.filter((l) => !isStart(l)).length - 1);
}
