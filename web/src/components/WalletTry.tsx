'use client';

import { useEffect, useMemo, useState } from 'react';
import { connectWallet, discoverWallets, newSessionKey, signAndSend, type StandardWallet, type WalletAccount } from '@/lib/walletpay';
import { askAndPay, DEPOSITS, fromOpen, holderWords, keepSaved, keyStore, loadSaved, usd, type Post, type Saved } from '@/lib/walletflow';

const MODELS = ['gpt-oss-120b', 'llama-3.3-70b', 'deepseek-v3', 'qwen3-235b'];
const MAX_PROMPT = 2_000;

const short = (s: string, a = 4, b = 4) => `${s.slice(0, a)}…${s.slice(-b)}`;
const solscan = (kind: 'account' | 'tx', id: string) => `https://solscan.io/${kind}/${id}`;
const fromB64 = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
const local = () => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
};
const said = (e: unknown) => (e instanceof Error && e.message ? e.message : String(e)).slice(0, 160);

const post: Post = async (path, body) => {
  const r = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const j = (await r.json().catch(() => ({}))) as Record<string, unknown>;
  return { status: r.status, body: j };
};

type Answer = { answer: string; cost: string; off: number; node: string; paid: string };

export default function WalletTry() {
  const [wallets, setWallets] = useState<StandardWallet[]>([]);
  const [looked, setLooked] = useState(false);
  const [wallet, setWallet] = useState<{ w: StandardWallet; account: WalletAccount } | null>(null);
  const [saved, setSaved] = useState<Saved | null>(null);
  const [key, setKey] = useState<CryptoKey | null>(null);
  const [keyLost, setKeyLost] = useState(false);
  const [keyKept, setKeyKept] = useState(true);
  const [model, setModel] = useState(MODELS[0]);
  const [deposit, setDeposit] = useState<bigint>(DEPOSITS[0]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [prompt, setPrompt] = useState('');
  const [last, setLast] = useState<Answer | null>(null);
  const keys = useMemo(() => keyStore(typeof indexedDB === 'undefined' ? null : indexedDB), []);

  useEffect(() => {
    const stop = discoverWallets(window, setWallets);
    const t = setTimeout(() => setLooked(true), 900);
    return () => {
      stop();
      clearTimeout(t);
    };
  }, []);

  useEffect(() => {
    const s = loadSaved(local());
    if (!s) return;
    setSaved(s);
    keys.get(s.channel).then((k) => (k ? setKey(k) : setKeyLost(true)));
  }, [keys]);

  async function connect(w: StandardWallet) {
    setError(null);
    setBusy(`Waiting for ${w.name}…`);
    try {
      const account = await connectWallet(w);
      if (account) setWallet({ w, account });
      else setError(`${w.name} did not share an account.`);
    } catch (e) {
      setError(`${w.name} did not connect: ${said(e)}`);
    } finally {
      setBusy(null);
    }
  }

  async function open() {
    if (!wallet || busy) return;
    setError(null);
    let channel: string | null = null;
    try {
      setBusy('Making a key for this page…');
      const session = await newSessionKey();
      setBusy('Asking the site for the transaction…');
      const r = await post('/api/wallet/open', { wallet: wallet.account.address, session: session.address, model, deposit: deposit.toString() });
      if (r.status !== 200) {
        setError(typeof r.body.error === 'string' ? r.body.error : `Something went wrong (${r.status}).`);
        return;
      }
      channel = typeof r.body.channel === 'string' ? r.body.channel : null;
      const opened = fromOpen(r.body, wallet.account.address, null);
      if (!channel || !opened || typeof r.body.transaction !== 'string') {
        setError('The site answered in a way this page does not read.');
        return;
      }
      const kept = await keys.put(channel, session.privateKey);
      setBusy(`Waiting for ${wallet.w.name} to sign…`);
      const tx = await signAndSend(wallet.w, wallet.account, fromB64(r.body.transaction));
      const s = { ...opened, tx };
      keepSaved(local(), s);
      setSaved(s);
      setKey(session.privateKey);
      setKeyKept(kept);
      setKeyLost(false);
      setLast(null);
    } catch (e) {
      if (channel) await keys.drop(channel);
      setError(`${wallet.w.name} did not send the transaction: ${said(e)}`);
    } finally {
      setBusy(null);
    }
  }

  async function ask(e?: React.FormEvent) {
    e?.preventDefault();
    const q = prompt.trim();
    if (!saved || !key || !q || busy) return;
    setError(null);
    setBusy('Asking, paid from this page…');
    try {
      const r = await askAndPay(post, saved, key, q);
      keepSaved(local(), r.saved);
      setSaved(r.saved);
      if (r.ok) setLast({ answer: r.answer, cost: r.cost, off: r.off, node: r.node, paid: r.saved.paid });
      else setError(r.message);
    } catch (err) {
      setError(`The page could not pay for that answer: ${said(err)}`);
    } finally {
      setBusy(null);
    }
  }

  const holder = saved ? holderWords(saved.holderTiers) : null;

  return (
    <section className="tryp__wallet" aria-label="Ask from your own wallet">
      <h2>
        <span className="lead">Or ask from your own wallet.</span> One transaction, then the page pays.
      </h2>
      <p className="d-lead">
        Your wallet opens a payment channel to the cheapest node serving the model, with a deposit you choose. Every answer after that is paid from this page, with a key made in your browser that never leaves it. A wallet holding $OREY gets that node&apos;s holder price.
      </p>

      <div className="try wal">
        {!saved && (
          <div className="try__form">
            {!wallet ? (
              wallets.length ? (
                <div className="wal__group">
                  <span className="cap">Pick a wallet</span>
                  <div className="wal__wallets">
                    {wallets.map((w) => (
                      <button key={w.name} type="button" className="wal__wallet" disabled={!!busy} onClick={() => connect(w)}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={w.icon} alt="" width={20} height={20} />
                        {w.name}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <p className="wal__fine">
                  {looked ? 'No Solana wallet in this browser. Any wallet that follows the Wallet Standard works here, such as Phantom, Solflare or Backpack.' : 'Looking for wallets in this browser…'}
                </p>
              )
            ) : (
              <>
                <p className="wal__who num">
                  {wallet.w.name} · {short(wallet.account.address)}
                </p>
                <div className="wal__group">
                  <span className="cap">Model</span>
                  <div className="try__models" role="radiogroup" aria-label="Model">
                    {MODELS.map((m) => (
                      <button key={m} type="button" role="radio" aria-checked={model === m} className={`try__model num${model === m ? ' is-on' : ''}`} onClick={() => setModel(m)}>
                        {m}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="wal__group">
                  <span className="cap">Deposit in USDC</span>
                  <div className="try__models" role="radiogroup" aria-label="Deposit">
                    {DEPOSITS.map((d) => (
                      <button key={d.toString()} type="button" role="radio" aria-checked={deposit === d} className={`try__model num${deposit === d ? ' is-on' : ''}`} onClick={() => setDeposit(d)}>
                        {usd(d)}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="try__row">
                  <span className="wal__fine">What the answers do not use stays yours in the channel.</span>
                  <button className="pill try__go" type="button" disabled={!!busy} onClick={open}>
                    {busy ?? 'Open a channel'}
                  </button>
                </div>
              </>
            )}
          </div>
        )}

        {saved && (
          <>
            <dl className="try__receipt wal__channel">
              <div>
                <dt>paying</dt>
                <dd>
                  <a href={solscan('account', saved.node.address)} target="_blank" rel="noopener noreferrer">{saved.node.name}</a>
                </dd>
              </div>
              <div>
                <dt>model</dt>
                <dd className="num">{saved.model}</dd>
              </div>
              <div>
                <dt>paid from this page</dt>
                <dd className="num green">
                  {usd(saved.paid)} of {usd(saved.deposit)}
                </dd>
              </div>
              <div className="wide">
                <dt>channel</dt>
                <dd className="num">
                  <a href={solscan('account', saved.channel)} target="_blank" rel="noopener noreferrer">{short(saved.channel, 6, 6)}</a>
                  {saved.tx && (
                    <>
                      {' '}· opened in{' '}
                      <a href={solscan('tx', saved.tx)} target="_blank" rel="noopener noreferrer">{short(saved.tx, 6, 6)}</a>
                    </>
                  )}
                </dd>
              </div>
            </dl>
            {holder && <p className="try__note">{holder}</p>}
            {keyLost ? (
              <p className="try__error">This browser no longer has the key that pays from this channel, so the page cannot pay from it. The deposit is still yours in the channel.</p>
            ) : (
              <form className="try__form wal__ask" onSubmit={ask}>
                <label className="cap" htmlFor="wal-prompt">Your question</label>
                <textarea
                  id="wal-prompt"
                  value={prompt}
                  maxLength={MAX_PROMPT}
                  rows={3}
                  placeholder={`Ask anything. Your channel pays ${saved.node.name} for this one answer.`}
                  onChange={(e) => setPrompt(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) ask();
                  }}
                />
                <div className="try__row">
                  <span className="wal__fine">{keyKept ? 'The key stays in this browser between visits.' : 'This browser would not keep the key, so keep this tab open while you ask.'}</span>
                  <button className="pill try__go" type="submit" disabled={!!busy || !prompt.trim() || !key}>
                    {busy ?? 'Ask, paid from this page'}
                  </button>
                </div>
              </form>
            )}
          </>
        )}

        {error && <p className="try__error">{error}</p>}

        {last && (
          <article className="try__out" aria-live="polite">
            <p className="try__answer">{last.answer}</p>
            <dl className="try__receipt">
              <div>
                <dt>answered by</dt>
                <dd>{last.node}</dd>
              </div>
              <div>
                <dt>this answer cost</dt>
                <dd className="num green">
                  {usd(last.cost)}
                  {last.off ? ` · holder −${last.off / 100}%` : ''}
                </dd>
              </div>
              <div>
                <dt>signed by</dt>
                <dd>a key in this browser</dd>
              </div>
            </dl>
            <p className="try__note">
              The page signed a running total of {usd(last.paid)} and handed it to {last.node}, which redeems it on Solana when it likes. No more than that total can leave the channel.
            </p>
          </article>
        )}
      </div>
    </section>
  );
}
