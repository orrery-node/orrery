import { FIRST, FIRST_READ } from '@/lib/compare';

/** What each AI API wants before its first answer: one belt of grey trays, ours last. Its looks are in app/compare/compare.css. */
export default function Trays() {
  return (
    <section className="onc__part cmp__first">
      <h2><span className="lead">Before the first answer.</span> What goes into the tray.</h2>
      <p>What an AI API wants from you before it says a word. Each line links to the page of theirs it came from, read on {FIRST_READ}.</p>
      <ol>
        {FIRST.map((f) => (
          <li key={f.slug} className={f.from ? undefined : 'cmp__ours'}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/trays/${f.slug}.webp`} alt={`A grey tray for ${f.name}. In it: ${f.says.toLowerCase().replace('usdc', 'USDC')}`} width={960} height={640} loading="lazy" decoding="async" />
            <h3>{f.name}</h3>
            <p>{f.from ? <a href={f.from} target="_blank" rel="noopener noreferrer">{f.says}</a> : f.says}</p>
            {f.then && <p className="cmp__then">{f.then}</p>}
          </li>
        ))}
      </ol>
    </section>
  );
}
