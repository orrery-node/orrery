import type { Metadata } from 'next';
import Link from 'next/link';
import { Mark } from '@/components/Mark';
import Elsewhere from '@/components/Elsewhere';
import { CopyButton } from '@/components/parts';
import { NAME, TICKER } from '@/brand';
import { genesis, GENESIS_WEEK, OPERATOR_CAP, POOL_BPS, POOL_OPEN, POOL_WALLET } from '@/lib/genesis';
import { ANSWER_CAP_UNITS, NEWCOMER_DAYS, OWN_PRICE_UNDER } from '@/lib/newcomers';
import { usd } from '@/lib/rehearsal';
import Orbits from './Orbits';
import '../docs/docs.css';
import './run.css';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: `Run a node — ${NAME}`,
  description: `Serve the models you already run to private AI inference on ${NAME}. Asked by the demo from your first day, paid by every router that asks, and on the Genesis list for good.`,
};

const INIT = 'npx -y orrery-node provider init';
const short = (ms: number) => new Date(ms).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const whole = (n: number) => Math.round(n).toLocaleString('en-US');

const STEPS: { cmd: string; head: string; body: string }[] = [
  {
    cmd: INIT,
    head: 'Find what you already run',
    body: 'Ollama, LM Studio, vLLM or llama.cpp on this machine, a Mac included. It reads the models it serves and writes provider.json with prices you can change.',
  },
  {
    cmd: 'npm i -g orrery-node && orrery wallet new',
    head: 'Give it an address and a wallet',
    body: 'Set publicUrl in provider.json to the HTTPS address routers will call. The wallet is the one you are paid to. Send it about 0.013 SOL and no USDC: that covers the listing\u2019s rent and fee money for the node\u2019s own key.',
  },
  {
    cmd: 'orrery provider register --config provider.json --fund-key',
    head: 'List the node on Solana',
    body: 'One transaction puts your endpoint and the hash of your price list on chain, and gives the node its fee money. No application, no stake to post, and nobody who can delist you.',
  },
  {
    cmd: 'orrery provider start --config provider.json',
    head: 'Serve, and get paid as it answers',
    body: 'Every answer comes with a voucher signed by the router that asked. The first payout goes out at once, so you see USDC land in your wallet with nothing taken out.',
  },
];

export default async function Run() {
  const g = await genesis();
  const fresh = g.rows.filter((r) => r.newcomer && r.live && !r.team);
  const outside = g.rows.filter((r) => !r.team).length;
  const poolPct = (POOL_BPS / 100).toFixed(1);
  return (
    <div className="docs runp">
      <header className="d-nav">
        <Link href="/" className="nav__brand">
          <Mark id="run" />
          <span className="grad">{NAME}</span>
        </Link>
        <span className="d-nav__here">Run a node</span>
        <nav className="d-nav__links" aria-label="Pages">
          <Link href="/network">Network</Link>
          <Link href="/try">Try it</Link>
          <Link href="/prices">Prices</Link>
          <Link href="/changelog">Changelog</Link>
          <Link href="/docs#provide">Docs</Link>
        </nav>
        <Link href="/" className="d-nav__back">Back to the network</Link>
        <Elsewhere />
        <Link href="#genesis" className="pill d-nav__cta">Genesis list</Link>
      </header>

      <main className="runp__main">
        <section className="runp__head">
          <div className="runp__say">
          {POOL_OPEN && (
            <p className="runp__flag">
              <span className="runp__pill">Genesis week</span>
              {short(GENESIS_WEEK.from)} to {short(GENESIS_WEEK.to)}, UTC
            </p>
          )}
          <h1>
            <span className="lead">Private inference needs more machines.</span> Yours is asked from day one.
          </h1>
          <p className="d-lead">
            A node on {NAME} serves the models you already run to routers that pay it for every answer, in USDC, straight into channels it redeems to its own wallet. The program keeps none of it. A sealed prompt can only go where there are nodes to take it, so every node that joins is one more place a private prompt can go.
          </p>
          <div className="installbar">
            <code className="num">
              <span>$</span> {INIT}
            </code>
            <CopyButton text={INIT} />
          </div>
          <p className="runp__live">
            <span className="runp__now"><i aria-hidden="true" /> On Solana mainnet</span>
            {g.checked ? (
              <span className="num">
                {g.rows.length} {g.rows.length === 1 ? 'node' : 'nodes'} listed · {fresh.length > 0 ? `${fresh.length} in ${fresh.length === 1 ? 'its' : 'their'} first week` : `place no. ${g.rows.length + 1} is open`}
                {POOL_OPEN && g.pool.tokens !== null && <> · pool <span className="green">{whole(g.pool.tokens)} ${TICKER}</span></>}
              </span>
            ) : (
              <span className="num">read from the program every hour</span>
            )}
          </p>
          </div>
          {g.checked && <Orbits rows={g.rows} />}
        </section>

        <section className="runp__steps" aria-labelledby="steps">
          <h2 id="steps">From install to the first paid answer</h2>
          <ol className="runp__list">
            {STEPS.map((s) => (
              <li key={s.cmd}>
                <div>
                  <b>{s.head}</b>
                  <p>{s.body}</p>
                </div>
                <code className="num">{s.cmd}</code>
              </li>
            ))}
          </ol>
          <p className="runp__note">
            <code>orrery provider check</code> says whether the node is ready to earn, and the <Link href="/docs#provide">operator docs</Link> cover the rest, from holder prices to a systemd unit.
          </p>
        </section>

        <section className="runp__home" aria-labelledby="home">
          <h2 id="home">Running it at home</h2>
          <p className="d-lead">
            Routers find your node at the HTTPS address in its listing, so it needs one that stays the same. Most home connections do not come with one. These give you one:
          </p>
          <ul className="runp__ways">
            <li>
              <b>A small server you rent</b>
              <p>It holds the name and the certificate and passes requests on to the machine with the model.</p>
            </li>
            <li>
              <b>A domain pointed at your home</b>
              <p>Forward one port on your home&apos;s modem to that machine, and run a web server there that answers with HTTPS.</p>
            </li>
            <li>
              <b>A tunnel that keeps its name</b>
              <p>One that hands out a new address at every start will not do: routers keep going to the address in your listing.</p>
            </li>
          </ul>
          <p className="runp__note">
            Whatever you put in front carries prompts sealed to your node&apos;s own key, so it cannot read them. If your address stops working, the next orrery-node release notices that routers have gone quiet and tells you, in its log and in your Slack or Discord.
          </p>
        </section>

        <section className="runp__first" aria-labelledby="first">
          <h2 id="first">Asked first for its first {NEWCOMER_DAYS} days</h2>
          <p className="d-lead">
            A node that has just joined has nobody who knows it yet, so the demo on this site goes to it first. Of the new nodes that serve the model a visitor picks and answer the network&apos;s health checks, it asks the one it has asked least, with no wait. Each answer is paid into a channel to that node, and when it does not answer, the rest of the network does.
          </p>
          <p className="runp__note">
            The models new nodes serve are added to the list on <Link href="/try">the demo</Link>, so a small model on a Mac is asked too. It asks for chat models at up to ${usd(BigInt(ANSWER_CAP_UNITS), 3)} an answer, which any price under $0.75 per million tokens stays within. Its own question to each new node is shorter, so there any price under ${OWN_PRICE_UNDER} will do.
          </p>
          {fresh.length > 0 && (
            <ul className="runp__fresh">
              {fresh.map((r) => (
                <li key={r.address}>
                  <b>{r.name}</b>
                  <span className="num">listed {short(r.registeredAt)}{r.region ? ` · ${r.region}` : ''}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        {POOL_OPEN && (
          <section className="runp__pool" aria-labelledby="pool">
            <div className="runp__figure">
              <p className="runp__big">{poolPct}%</p>
              <p className="runp__figcap">of ${TICKER}&apos;s supply, for the first operators</p>
            </div>
            <div className="runp__rules">
              <h2 id="pool">Genesis week pool</h2>
              <p className="d-lead">
                Every operator whose node answers the demo this week gets the same share, whether it runs a rack of GPUs or one Mac. Prices and volume change nothing, so there is nothing to gain from asking your own node.
              </p>
              <ul>
                <li>You are in when the demo has paid your node for an answer this week and the node still answers on its last day. The list below shows what the demo has paid each node.</li>
                <li>Listed before this week? You are in it too: every six hours the demo asks each node outside the team a question of its own, and it comes back within the hour to one that did not answer. All it needs is a chat model under ${OWN_PRICE_UNDER} per million tokens.</li>
                <li>One share per operator, however many nodes. The team merges wallets that are plainly one operator.</li>
                <li>No operator gets more than {Math.round(OPERATOR_CAP * 100)}% of the pool. What is left stays in the wallet below.</li>
                <li>Nodes the {NAME} team runs are on the list and get nothing from the pool.</li>
                <li>The week ends {short(GENESIS_WEEK.to)}, 13:00 UTC.</li>
              </ul>
              <p className="runp__wallet">
                Pool wallet{' '}
                <a className="num" href={`https://solscan.io/account/${POOL_WALLET}`} target="_blank" rel="noopener noreferrer">{POOL_WALLET.slice(0, 4)}…{POOL_WALLET.slice(-4)}</a>
                {g.pool.tokens !== null && (
                  <>
                    {' '}holds <span className="green num">{whole(g.pool.tokens)} ${TICKER}</span>
                    {g.pool.share !== null && <span className="num"> ({(g.pool.share * 100).toFixed(2)}% of supply)</span>}
                  </>
                )}
              </p>
            </div>
          </section>
        )}

        <section className="runp__genesis" id="genesis" aria-labelledby="genesis-h">
          <h2 id="genesis-h">
            <span className="lead">Genesis list.</span> Every node in the order it listed on Solana.
          </h2>
          <p className="d-lead">
            Read from each node&apos;s own account on chain, so a place on it cannot be added later or taken away. {outside > 0 && `${outside} ${outside === 1 ? 'node' : 'nodes'} from outside the team so far. `}The next row is open.
          </p>
          {g.checked ? (
            <div className="runp__tablewrap">
              <table className="d-table runp__table">
                <thead>
                  <tr>
                    <th scope="col">#</th>
                    <th scope="col">Node</th>
                    <th scope="col">Listed</th>
                    <th scope="col">Models</th>
                    <th scope="col" className="r">Paid by the demo</th>
                    <th scope="col" className="r">Settled on chain</th>
                  </tr>
                </thead>
                <tbody>
                  {g.rows.map((r) => (
                    <tr key={r.address} className={!r.live ? 'is-off' : undefined}>
                      <td className="num">{r.n}</td>
                      <td>
                        <Link href={`/address/${r.address}`}>{r.name}</Link>
                        {r.team ? <span className="runp__tag">team</span> : r.newcomer && r.live ? <span className="runp__tag runp__tag--new">first week</span> : null}
                        {!r.live && <span className="runp__off">off right now</span>}
                      </td>
                      <td className="num">{short(r.registeredAt)}</td>
                      <td className="runp__models">{r.models.slice(0, 3).join(', ')}{r.models.length > 3 ? ` +${r.models.length - 3}` : ''}</td>
                      <td className="num r">{r.demoUnits === null ? '—' : `$${usd(BigInt(r.demoUnits), 4)}`}</td>
                      <td className="num r">${usd(BigInt(r.settledUnits), 4)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="runp__note">The list is read from the program every hour; it is being read now.</p>
          )}
          <div className="runp__close">
            <div className="installbar">
              <code className="num">
                <span>$</span> {INIT}
              </code>
              <CopyButton text={INIT} />
            </div>
            <div className="cta">
              <Link href="/docs#provide" className="ghost">Operator docs</Link>
              <Link href="/try" className="ghost">Ask the network something</Link>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
