import type { Metadata } from 'next';
import Link from 'next/link';
import AddressCheck from '@/components/AddressCheck';
import { Mark } from '@/components/Mark';
import Elsewhere from '@/components/Elsewhere';
import FirstAsk from '@/components/FirstAsk';
import Orrery from '@/components/Orrery';
import OneLine from '@/components/OneLine';
import AskDocs from '@/components/AskDocs';
import SendToComputer from '@/components/SendToComputer';
import StartHere from '@/components/StartHere';
import { Arrow, CopyButton, NavGround } from '@/components/parts';
import { NAME, TICKER } from '@/brand';
import { RELEASES } from '@/data/changelog';
import { genesis, GENESIS_SHARED, GENESIS_WEEK, nextShare, OPERATOR_CAP, place, POOL_BPS, POOL_OPEN, POOL_WALLET, poolNow, silent, weekStage } from '@/lib/genesis';
import { timeLeft } from '@/lib/genesis-rows';
import { ANSWER_CAP_UNITS, NEWCOMER_DAYS, OWN_PRICE_UNDER } from '@/lib/newcomers';
import { AGENT_LINE } from '@/lib/node-md';
import { checkLines, REBUILT } from '@/lib/rebuilt';
import { usd } from '@/lib/rehearsal';
import { paidWhen, sky } from '@/lib/sky';
import '../docs/docs.css';
import './run.css';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: `Sell AI answers from your computer, paid in USDC — ${NAME}`,
  description: `Serve an open model from your Mac, Windows or Linux computer, get asked from your first day, and get paid in USDC on Solana for every answer. Every node on ${NAME} is here, live from the chain.`,
  openGraph: {
    title: `Every node on ${NAME}, live. The next one is yours.`,
    description: 'Serve the models you already run. The demo asks you first and pays you in USDC for every answer.',
  },
};

const INIT = 'npx -y orrery-node join';
const short = (ms: number) => new Date(ms).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const whole = (n: number) => Math.round(n).toLocaleString('en-US');

// `row`: what the command says in a terminal from 1.17.0 on (node/src/provider/window.ts); `says` is what it said before.
const ROWS_FROM = '1.17.0';
const STEPS: { cmd?: string; says?: string; row?: [string, string]; head: string; body: string; needs?: boolean }[] = [
  {
    cmd: INIT,
    needs: true,
    head: 'Type one command',
    body: 'It finds Ollama, LM Studio, vLLM or llama.cpp on this machine, a Mac included, makes the wallet you are paid to, and writes the settings with prices you can change.',
  },
  {
    says: 'asked 4 nodes on Solana for a way in: Walk-in Node is 3 ms away and carries 15 more, so this one is reached through it. It passes on sealed bytes and reads none of them',
    row: ['way in', 'Walk-in Node, 3 ms away. It carries sealed bytes it cannot read'],
    head: 'It finds its own way in',
    body: 'No port to open, no domain, no certificate. Your node dials out to one on the network that has an address, and what comes through is sealed to your node\u2019s own key.',
  },
  {
    says: '0.0118 SOL is there. Listing the node',
    head: 'Send it about 0.012 SOL, once',
    body: 'It shows a QR code your phone\u2019s wallet reads, with the amount filled in: the listing\u2019s rent, fee money for payouts, and the little Solana keeps in every wallet. The moment it arrives your node is on Solana. No application, no stake to post, and nobody who can delist you.',
  },
  {
    says: 'first paid answer: a router signed $0.000019 to this node for porch-8b. It goes to your wallet in a few seconds',
    row: ['paid', '$0.000019 arrived in your wallet'],
    head: 'It answers, and gets paid',
    body: 'Every answer comes with a voucher signed by the router that asked. The first payout goes out at once, so you see USDC land in your wallet with nothing taken out.',
  },
  {
    cmd: `${INIT} --always-on`,
    head: 'Leave it on',
    body: 'Your computer starts the node again after a restart, and whenever it stops. Mac, Linux or Windows. Close the window; the node stays. No administrator password, and one word turns it off.',
  },
];

// Said once the release that has the command is on npm.
const PULLS_FROM = '1.17.0';
const ONE_LINE_FROM = '1.17.0';
const LEAVE_FROM = '1.17.0';
const LEAVE = ' Done with it one day? npx -y orrery-node leave takes it off the network, pays you what is owed and stops it.';
const TAKE_OUT_FROM = '1.17.0';
const TAKE_OUT: (typeof STEPS)[number] = {
  cmd: 'npx -y orrery-node withdraw --to <your address>',
  head: 'Move it to your own wallet',
  body: 'Any Solana address you choose: the wallet on your phone, for one. All of it or an amount, whenever you like, and nothing is held back. When the node\u2019s wallet has no SOL, the node\u2019s own key pays for the transfer.',
};

const DRAWS_FROM = '1.25.0';
const DRAWS: (typeof STEPS)[number] = {
  cmd: `${INIT} --pictures`,
  head: 'Let it draw',
  body: 'Is there ComfyUI or Stable Diffusion WebUI on that computer? Then it sells pictures as well, on a node you have or a new one. The words come sealed, your graphics card draws, and USDC comes for each picture, $0.003 until you change it. A chat model of yours reads each request first and turns down what must not be drawn.',
};

// Said only once the release that can do it is on npm, and only while places are left.
const PAID_FROM = '1.16.0';
const PAID_BY = '--paid-by orrerynode.com';
const PAID_INIT = `${INIT} ${PAID_BY}`;
const words = (cmd: string) => cmd.split(/(--[a-z-]+)/).map((w, i) => (i % 2 ? <span key={i} className="runp__flag">{w}</span> : w));
const PAID: (typeof STEPS)[number] = {
  says: 'orrerynode.com paid for this node\u2019s listing on Solana, its USDC account and the fees of its first payouts. You send nothing',
  row: ['listed', 'on Solana. orrerynode.com paid'],
  head: 'Orrery pays for its listing',
  body: 'Your node builds the transaction and signs it. This site checks that the node answers from outside, then pays the rent of its listing, opens its wallet\u2019s USDC account and gives its key the fees of its first payouts. No SOL to find, no stake to post, and nobody who can delist you.',
};

export default async function Run() {
  const g = await genesis();
  const fresh = g.rows.filter((r) => r.newcomer && r.live && !r.team);
  const poolPct = (POOL_BPS / 100).toFixed(1);
  // A node whose model server turns everything away is on the network, and nobody gets an answer from it.
  const mute = (r: (typeof g.rows)[number]) => silent(r, g.away.get(r.address));
  const up = g.rows.filter((r) => r.live && !mute(r)).length;
  const now = Date.now(), stage = weekStage(now), ended = stage === 'closed' || stage === 'sent';
  const stand = POOL_OPEN && g.checked ? poolNow(g.rows, g.pool.tokens, now) : null;
  const full = Math.floor(1 / OPERATOR_CAP);
  const share = POOL_OPEN && g.checked ? nextShare(g.rows, g.pool.tokens, now) : null;
  const free = RELEASES.some((r) => r.version === PAID_FROM) ? g.free ?? 0 : 0;
  const init = free > 0 ? PAID_INIT : INIT;
  const has = (v: string) => RELEASES.some((r) => r.version === v), oneLine = has(ONE_LINE_FROM), last = STEPS[STEPS.length - 1];
  const known = [...STEPS.slice(0, -1), ...(has(TAKE_OUT_FROM) ? [TAKE_OUT] : []), ...(has(DRAWS_FROM) ? [DRAWS] : []), has(LEAVE_FROM) ? { ...last, body: last.body + LEAVE } : last];
  const steps = free > 0 ? known.map((s) => (s.head.startsWith('Send it about') ? PAID : s.cmd === INIT ? { ...s, cmd: PAID_INIT } : s)) : known;
  return (
    <div className="docs runp">
      <NavGround />
      <header className="nav">
        <Link href="/" className="nav__brand" aria-label={`${NAME} home`}>
          <Mark id="run" />
          <span className="grad">{NAME}</span>
        </Link>
        <nav className="nav__links" aria-label="Pages">
          <Link href="/network">Network</Link>
          <Link href="/private">Private</Link>
          <Link href="/prices">Prices</Link>
          <Link href="/changelog">Changelog</Link>
          <Link href="/try">Try it</Link>
          <Link href="/docs#provide">Docs</Link>
        </nav>
        <Elsewhere />
        <div className="nav__cta">
          <a href="#start" className="pill">Run a node</a>
        </div>
      </header>

      <section className="hero">
        <Orrery variant="run" nodes={sky(g.rows, new Set(g.rows.filter(mute).map((r) => r.address)))} />
        <div className="hero__head" data-orrery-clear>
          <h1>
            <span className="lead">Every node on {NAME}, live.</span> The next one is yours.
          </h1>
          <p className="hero__lede">Each light is a machine someone runs, read from Solana. The demo sends it sealed questions and pays it in USDC for every answer.</p>
          <div className="cta cta--center hero__try">
            <a href="#start" className="pill">Run a node</a>
            <a href="#genesis" className="ghost">See the list <Arrow /></a>
          </div>
        </div>
        <div className="hero__foot" data-orrery-clear>
          <div className="req__bar joinbar">
            {oneLine ? <OneLine joins /> : (
              <>
                <code className="num"><span>$</span> {INIT}{free > 0 && <> <em>{PAID_BY}</em></>}</code>
                <CopyButton text={init} joins />
              </>
            )}
            <SendToComputer command={oneLine ? null : init} />
          </div>
          <div className="joinbar__log">
            <span className="runp__now"><i aria-hidden="true" /> {g.checked ? `${up} answering now` : 'On Solana mainnet'}</span>
            {!share && <span>{g.checked ? `${g.rows.length} listed on Solana, place no. ${g.rows.length + 1} is open` : 'read from the program every hour'}</span>}
            {free > 0 && <span>Orrery pays for the next <b className="green">{free} {free === 1 ? 'listing' : 'listings'}</b></span>}
            {share
              ? <span>One Genesis share now <b className="green">{whole(share.each)} ${TICKER}</b>, {timeLeft(now)}</span>
              : POOL_OPEN && !ended && g.pool.tokens !== null && <span>Genesis pool <b className="green">{whole(g.pool.tokens)} ${TICKER}</b></span>}
          </div>
        </div>
      </section>

      <section className="facts runp__facts" aria-label="At a glance">
        <div>
          <span className="cap">Program fee</span>
          <p className="green num">0%</p>
        </div>
        <div>
          <span className="cap">Your first {NEWCOMER_DAYS} days</span>
          <p>The demo asks you first</p>
        </div>
        <div>
          <span className="cap">Payout</span>
          <p>To your wallet, once a day</p>
        </div>
        <div>
          <span className="cap">Approval</span>
          <p>None. One transaction</p>
        </div>
      </section>

      <main className="runp__main">
        <StartHere command={init} paid={free > 0} pulls={has(PULLS_FROM)} oneLine={oneLine} share={share && { each: `${whole(share.each)} $${TICKER}`, before: share.before }} until={`${short(GENESIS_WEEK.to)}, 13:00 UTC`} />

        <div className="runp__ask">
          <h2 id="ask"><span className="lead">Not sure yet?</span> Ask first</h2>
          <AskDocs on="run" />
        </div>

        <section className="runp__genesis" id="genesis" aria-labelledby="genesis-h">
          <h2 id="genesis-h">
            <span className="lead">Every node,</span> in the order it listed on Solana
          </h2>
          <p className="d-lead">
            Read from each node&apos;s own account on chain, so a place on it cannot be added later or taken away. {g.rows.length > 0 && `${g.rows.length} ${g.rows.length === 1 ? 'node' : 'nodes'} so far. `}A green light means it answered the last check, and its model turns nobody away. A check comes twice a minute.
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
                    <th scope="col" className="r">Sent to its wallet</th>
                  </tr>
                </thead>
                <tbody>
                  {g.rows.map((r) => {
                    const at = POOL_OPEN ? place(r, now) : null;
                    return (
                    <tr key={r.address} className={!r.live ? 'is-off' : undefined}>
                      <td className="num">{r.n}</td>
                      <td>
                        <Link href={`/address/${r.address}`}><i className={r.live && !mute(r) ? 'runp__dot is-live' : 'runp__dot'} aria-hidden="true" />{r.name}</Link>
                        {r.team ? <span className="runp__tag">team</span> : r.newcomer && r.live ? <span className="runp__tag runp__tag--new">first week</span> : null}
                        {!r.live && <span className="runp__off">off right now</span>}
                        {mute(r) && <span className="runp__off">its model is not answering right now</span>}
                        {at && <small className={at.in ? 'runp__place is-in' : 'runp__place'}>{at.text}</small>}
                        {r.live && g.ways.has(r.address) && <small className="runp__place">{g.ways.get(r.address)}</small>}
                      </td>
                      <td className="num" data-k="Listed">{short(r.registeredAt)}</td>
                      <td className="runp__models" data-k="Models">{r.models.slice(0, 3).join(', ')}{r.models.length > 3 ? ` +${r.models.length - 3}` : ''}</td>
                      <td className="num r" data-k="Paid by the demo">{r.demoUnits === null ? '—' : `$${usd(BigInt(r.demoUnits), 4)}`}</td>
                      <td className="num r" data-k="Sent to its wallet">
                        <span>
                          ${usd(BigInt(r.settledUnits), 4)}
                          {r.lastPaidAt && <small className="runp__when">last {paidWhen(r.lastPaidAt)}</small>}
                        </span>
                      </td>
                    </tr>
                    );
                  })}
                  <tr className="is-open">
                    <td className="num">{g.rows.length + 1}</td>
                    <td><a href="#start">Yours</a></td>
                    <td colSpan={4}><span>This place is open. The next node to list on Solana takes it, and keeps it.{share && <> Its share of the Genesis pool, as things stand: <b className="green num">{whole(share.each)} ${TICKER}</b>.</>}</span></td>
                  </tr>
                </tbody>
              </table>
            </div>
          ) : (
            <p className="runp__note">The list is read from the program every hour; it is being read now.</p>
          )}
        </section>

        {POOL_OPEN && ended && (
          <section className="runp__pool" aria-labelledby="pool">
            <div className="runp__figure">
              <p className="runp__big">{stage === 'sent' ? GENESIS_SHARED.length : `${poolPct}%`}</p>
              <p className="runp__figcap">{stage === 'sent' ? `${GENESIS_SHARED.length === 1 ? 'operator was' : 'operators were'} there first, and each got the same` : `of $${TICKER}'s supply, for the first operators`}</p>
            </div>
            <div className="runp__rules">
              <h2 id="pool"><span className="lead">Genesis week</span> {stage === 'sent' ? 'has been shared out' : 'has closed'}</h2>
              <p className="d-lead">
                The pool {stage === 'sent' ? 'went' : 'goes'} to every operator whose node the demo had paid for an answer and that was still answering on {short(GENESIS_WEEK.to)}, 13:00 UTC. {stage === 'sent' ? 'Here is each transfer, on Solana.' : 'Each transfer is linked here once it is on Solana.'}
              </p>
              <ul className={stage === 'sent' ? 'runp__shared' : undefined}>
                {stage === 'sent' ? GENESIS_SHARED.map((x) => (
                  <li key={x.signature}>
                    <Link href={`/address/${x.address}`}>{x.name}</Link>
                    <a className="num" href={`https://solscan.io/tx/${x.signature}`} target="_blank" rel="noopener noreferrer">{whole(x.tokens)} ${TICKER}</a>
                  </li>
                )) : (
                  <>
                    <li>One equal share per operator, however many nodes, and never more than {Math.round(OPERATOR_CAP * 100)}% of the pool.</li>
                    <li>Nodes the {NAME} team runs get nothing from it.</li>
                    <li>What is left stays in the wallet below.</li>
                  </>
                )}
              </ul>
              <p className="runp__wallet">
                Pool wallet{' '}
                <a className="num" href={`https://solscan.io/account/${POOL_WALLET}`} target="_blank" rel="noopener noreferrer">{POOL_WALLET.slice(0, 4)}…{POOL_WALLET.slice(-4)}</a>
              </p>
            </div>
          </section>
        )}

        {POOL_OPEN && !ended && (
          <section className="runp__pool" aria-labelledby="pool">
            <div className="runp__figure">
              <p className="runp__big">{poolPct}%</p>
              <p className="runp__figcap">of ${TICKER}&apos;s supply, for the first operators</p>
              {stand && (
                <p className="runp__stand">
                  <b>{stand.operators === 0 ? 'Nobody is in yet.' : `${stand.operators} ${stand.operators === 1 ? 'operator is' : 'operators are'} in.`}</b>{' '}
                  {stand.operators === 0 ? 'The first would get' : `If the week ended now, ${stand.operators === 1 ? 'it' : 'each'} would get`} <span className="green num">{whole(stand.each)} ${TICKER}</span>.
                  {stand.operators < full && ` That is the most one operator can get, and it gets smaller only when more than ${full} are in.`}
                </p>
              )}
            </div>
            <div className="runp__rules">
              <h2 id="pool"><span className="lead">Genesis week.</span> One equal share for every operator</h2>
              <p className="d-lead">
                Every operator whose node answers the demo this week gets the same share, whether it runs a rack of GPUs or one Mac. Prices and volume change nothing, so there is nothing to gain from asking your own node.
              </p>
              <ul>
                <li>You are in when the demo has paid your node for an answer this week and the node still answers on its last day. The list above shows what the demo has paid each node.</li>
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

        <section className="runp__steps" aria-labelledby="steps">
          <h2 id="steps"><span className="lead">One command</span> from your computer to the first paid answer</h2>
          <p className="d-lead">
            A node serves the models you already run to routers that pay it for every answer, in USDC, straight into channels it redeems to its own wallet. A sealed prompt can only go where there are nodes to take it, so every node that joins is one more place a private prompt can go.
          </p>
          <ol className="runp__list">
            {steps.map((s) => (
              <li key={s.head}>
                <div>
                  <b>{s.head}</b>
                  <p>{s.body}</p>
                  {s.needs && (
                    <p className="runp__needs">
                      It runs on Node.js 22 or newer. If your terminal says <code>npx: command not found</code>, install that from <a href="https://nodejs.org/en/download">nodejs.org</a>, open a new terminal and type the command again.
                    </p>
                  )}
                </div>
                {s.cmd ? <code className="num">{words(s.cmd)}</code> : <p className="runp__says num">{s.row && has(ROWS_FROM) ? <><span>{s.row[0]}</span> {s.row[1]}</> : s.says}</p>}
              </li>
            ))}
          </ol>
          <div className="runp__check runp__agent">
            <div>
              <h3 id="agent">Or hand it to your coding agent</h3>
              <p>
                Claude Code, Codex, Cursor or any agent with a terminal can do the typing. <a href="/node.md">The guide it reads</a> tells it to ask you before anything costs money or opens your computer, and never to touch the wallet&apos;s key.
              </p>
            </div>
            <div className="runp__say">
              <code className="num">{AGENT_LINE}</code>
              <CopyButton text={AGENT_LINE} />
            </div>
          </div>
          <p className="runp__note">
            Each step shows what the command itself says, from a rehearsal of it. Type <code>orrery join</code> again after a restart and the same node comes back. The <Link href="/docs#provide">operator docs</Link> have each step on its own, and the rest, from holder prices to a systemd unit.
          </p>
        </section>

        <section className="runp__home" aria-labelledby="look">
          <div className="runp__split">
            <h2 id="look"><span className="lead">Look first.</span> What it does on your computer</h2>
            <p className="d-lead">
              A command from a project you have just met deserves a look before you type it. Here is what it touches, and how to see for yourself that what npm gives you is the source you can read.
            </p>
          </div>
          <ul className="runp__ways">
            <li>
              <b>A new wallet, never yours</b>
              <p>It makes one for the node, in a file on your computer. It does not ask for a seed phrase, nor for the key of a wallet you have.</p>
            </li>
            <li>
              <b>One folder</b>
              <p>The wallet, the keys, the settings and the money records are all in <code>~/.orrery</code>. The node writes no question and no answer to disk.</p>
            </li>
            <li>
              <b>No open port</b>
              <p>With a borrowed address your node listens to its own computer only, and dials out. No administrator password, and nothing to change on your modem.</p>
            </li>
            <li>
              <b>Ctrl-C, and it is off</b>
              <p>Nothing keeps running or starts by itself unless you ask for that with <code>--always-on</code>, and <code>--always-on off</code> takes it out again.</p>
            </li>
            <li>
              <b>A question is only text</b>
              <p>What comes in is text for your model, and what goes out is its answer. The node runs nothing that a question says and opens none of your files for one.</p>
            </li>
            <li>
              <b>Room for one model</b>
              <p>The model stays in memory while the node runs, so a question is answered at once, and the graphics chip works only while it answers. Stop the node and the memory is yours again within ten minutes.</p>
            </li>
          </ul>
          <div className="runp__check runp__source">
            <div>
              <h3 id="source">The package is the source, to the byte</h3>
              <p>
                We built all {REBUILT.releases} releases since {REBUILT.from} again from the public repository and compared them with what npm serves: {REBUILT.files.toLocaleString('en-US')} files, and not one byte differs.
              </p>
              <p>Do it yourself on a Mac or Linux in about a minute. The last line prints nothing when the two are the same.</p>
            </div>
            <div className="runp__say">
              <code className="num">{checkLines(REBUILT.last).map((l) => <span key={l}>{l}</span>)}</code>
              <CopyButton text={checkLines(REBUILT.last).join('\n')} />
            </div>
          </div>
        </section>

        <section className="runp__home" aria-labelledby="home">
          <div className="runp__split">
            <h2 id="home"><span className="lead">Running it</span> at home</h2>
            <p className="d-lead">
              Routers find your node at the HTTPS address in its listing, so it needs one that stays the same. Most home connections do not come with one, so the command borrows one. If you would rather bring your own, these work too:
            </p>
          </div>
          <ul className="runp__ways">
            <li>
              <b>Nothing to set up</b>
              <p>Your node dials out to one that has an address and is reached there. That node sees which node was asked, how much and when, never the words.</p>
              <p><code>npx -y orrery-node join</code></p>
              {g.lending && <p>{g.lending}</p>}
            </li>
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
          <div className="runp__check">
            <h3 id="sleep">When your computer goes to sleep</h3>
            <div className="runp__asleep">
              <p>Your node picks up again by itself. While the computer sleeps, questions go to other nodes, and your listing and what you earned stay as they are. Once it wakes, the node connects again, is asked as soon as it passes the next check, and tells you how long it was away.</p>
              <p>A laptop can run one all day. A Mac stays awake for as long as its node runs, and only closing the lid puts it to sleep, so leave it open and plugged in. On Windows and Linux, turn off sleep in the power settings.</p>
            </div>
          </div>
          <div className="runp__check">
            <h3 id="move">When you get a new computer</h3>
            <div className="runp__asleep">
              <p>A new laptop is not a new node. Yours is one folder, <code>~/.orrery</code>, and to move the node is to copy that folder. Stop it on the old computer, copy the folder into the home folder of the new one, and type <code>npx orrery-node join</code> there. It is the same node: the same listing, the same wallet, the same prices, and no listing to pay for a second time.</p>
              <p>The wallet is a file in it, so move the folder the way you would move money, and delete the old one once the new computer answers. The new computer needs a model server with the models your node lists.</p>
            </div>
          </div>
          <div className="runp__check">
            <div>
              <h3 id="check">Check your address before you list it</h3>
              <p>Start the node, then put its address here. This site asks it for its health from the outside, the same request routers send, and tells you what came back.</p>
            </div>
            <div>
              <AddressCheck />
            </div>
          </div>
          <p className="runp__note">
            If your node has an address, it can be the way in for up to 16 that have none: <code>orrery join --carry</code>. It passes on what is sealed to them, 5 GB a day at most, reads none of it and is paid nothing for it.
          </p>
          <p className="runp__note">
            Whatever you put in front carries prompts sealed to your node&apos;s own key, so it cannot read them. If your address stops working, the node notices that routers have gone quiet and tells you, in its log and in your Slack or Discord.
          </p>
        </section>

        <section className="runp__first" aria-labelledby="first">
          <div className="runp__split">
            <h2 id="first"><span className="lead">Asked first</span> for its first {NEWCOMER_DAYS} days</h2>
            <div>
              <p className="d-lead">
                A node that has just joined has nobody who knows it yet, so the demo on this site goes to it first. Of the new nodes that serve the model a visitor picks and answer the network&apos;s health checks, each gets its turn, and one that begins to answer sooner gets more of them. Each answer is paid into a channel to that node, and once a day the demo sends what has built up there to the node&apos;s wallet and pays the fee. When a node does not answer, the rest of the network does.
              </p>
              <p className="runp__note">
                The models new nodes serve are added to the list on <Link href="/try">the demo</Link>, so a small model on a Mac is asked too, by whoever picks it and by the demo itself every six hours. A question for no model in particular goes to one with seven billion parameters or more, as its makers left it: one whose name says that its refusals were taken out answers whoever picks it. The demo asks for chat models at up to ${usd(BigInt(ANSWER_CAP_UNITS), 3)} an answer, which any price under $0.75 per million tokens stays within. Its own question to each new node is shorter, so there any price under ${OWN_PRICE_UNDER} will do.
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
            </div>
          </div>
          <div className="runp__check">
            <div>
              <h3 id="asknow">Just listed? Have it asked now</h3>
              <p>Left alone, the demo finds a new node within the hour. Put your wallet or listing here and it asks your node a question right away: the first proof that it works, and its first paid answer.</p>
            </div>
            <div>
              <FirstAsk />
            </div>
          </div>
        </section>

        <section className="runp__last" aria-label="Start">
          <h2><span className="lead">Private inference needs more machines.</span> Bring yours.</h2>
          <div className="runp__close">
            <div className="installbar">
              {oneLine ? <OneLine /> : (
                <>
                  <code className="num">
                    <span>$</span> {INIT}{free > 0 && <> <em>{PAID_BY}</em></>}
                  </code>
                  <CopyButton text={init} />
                </>
              )}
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
