import type { Metadata } from 'next';
import Link from 'next/link';
import { Mark } from '@/components/Mark';
import Elsewhere from '@/components/Elsewhere';
import { CopyButton } from '@/components/parts';
import TableBox, { Rows } from '@/components/TableBox';
import { NAME } from '@/brand';
import { EXAMPLE, EXAMPLE_COLUMNS } from '@/data/invoices';
import '../docs/docs.css';
import '../try/try.css';
import '../scam/scam.css';
import './invoices.css';

export const metadata: Metadata = {
  title: `Turn invoices into one table, privately — ${NAME}`,
  description: 'Drop up to five invoices and get one table for your spreadsheet. A private AI reads each one, and your browser looks up every number in the file it came from. No account.',
};

const LINE = 'npx -y orrery-node ask --each ~/invoices --columns "vendor, invoice number, date, total" --out invoices.csv --budget 0.50';

/** What the browser holds against the file, and what it leaves alone. */
const LOOKS = [
  { k: 'Amounts', v: '1.043,50 and $1,043.50 are the same number to it. One that stands nowhere in the file gets a mark.' },
  { k: 'Dates', v: 'The day has to be in the file, in figures or in words. 12/10/2026 can be October or December, so it says so, unless another date shows which way round the file writes them.' },
  { k: 'Invoice numbers', v: 'CH-20418 has to stand there, letters and all.' },
  { k: 'Names', v: 'Not looked up. Read down that column yourself.' },
];

/** The job somebody does by hand every month: open each file, find four things, type them into a sheet. */
export default function InvoicesPage() {
  return (
    <div className="docs tryp scam inv">
      <header className="d-nav">
        <Link href="/" className="nav__brand">
          <Mark id="invoices" />
          <span className="grad">{NAME}</span>
        </Link>
        <span className="d-nav__here">Your invoices</span>
        <nav className="d-nav__links" aria-label="Pages">
          <Link href="/try">Try it</Link>
          <Link href="/uses">Uses</Link>
          <Link href="/models">Models</Link>
          <Link href="/private">Private</Link>
          <Link href="/docs">Docs</Link>
        </nav>
        <Link href="/" className="d-nav__back">Back to the network</Link>
        <Elsewhere />
      </header>

      <main className="tryp__main">
        <h1>
          <span className="lead">Invoices in, one table out.</span> And every number looked up again.
        </h1>
        <p className="d-lead">Drop up to five. A private AI reads each one on its own and fills in its row. Then your browser looks for every amount, date and invoice number in the file it came from, and marks what isn&apos;t there. No account, and this site can&apos;t read any of it.</p>

        <TableBox />

        <section className="inv__shown" aria-label="A table it filled in">
          <h2><span className="lead">Four of these dates are right.</span> The fifth got a mark.</h2>
          <p>We made up five invoices, one of them in German and one just a note from a friend, and asked the network on 27 December 2026. This is what came back. It cost $0.001937 for all five.</p>
          <Rows rows={EXAMPLE} columns={EXAMPLE_COLUMNS} />
          <p>The van was invoiced on December 10. The model read 12/10 as the twelfth day of October, which looks just as good in a table. Without the mark it would have gone into the books.</p>
        </section>

        <section className="scam__looks" aria-label="What your browser looks up">
          <h2><span className="lead">Your browser checks the AI.</span> There is no AI in the checking.</h2>
          <dl>
            {LOOKS.map((l) => (
              <div key={l.k}>
                <dt>{l.k}</dt>
                <dd>{l.v}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="scam__how" id="folder" aria-label="More than five">
          <h2><span className="lead">Got a whole folder of them?</span> One line in a terminal.</h2>
          <div>
            <p>The same table for up to 500 files. It goes through your own router and is paid from your own wallet, a fraction of a cent for each.</p>
            <div className="inv__line"><code>{LINE}</code><CopyButton text={LINE} /></div>
            <p>Stop it halfway and the same line goes on where it was. <Link href="/docs#ask">How to set up your router</Link></p>
            <p>One question about all of them, and not a table? <Link href="/folder">Ask the whole folder</Link> in your browser.</p>
          </div>
        </section>

        <section className="scam__how" aria-label="What leaves, and what it cannot do">
          <h2><span className="lead">Each invoice is a question of its own.</span> Nothing in one can change the row of another.</h2>
          <div>
            <p>Every file is sealed in this browser to the computer that answers, and that computer isn&apos;t told whose it is. The names, addresses and account numbers your browser finds go as stand-ins, and the real ones are back in the table when it is done. <Link href="/private">Who can read what</Link></p>
            <p>A number can be in the file and still be the wrong one, such as the sum before tax. So look over the totals before you pay by them. The rows come from open models, and a photo or a scan has no words for them to read.</p>
          </div>
        </section>
      </main>
    </div>
  );
}
