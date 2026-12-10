// An answer card: one answer someone chose to share, carried whole in its own link and signed by the wallet that paid
// for it, so the page and its preview need no database and anyone can check who vouches for it. The signed bytes start
// with orrery/card/1, which no Solana transaction does.
import { createPrivateKey, createPublicKey, sign as edSign, verify as edVerify } from 'node:crypto';
import { PublicKey } from '@solana/web3.js';

export const CARD_PREFIX = 'orrery/card/1\n';
export const CARD_Q_MAX = 200;
export const CARD_A_MAX = 480;
export const CARD_TOKEN_MAX = 4_000;

export type AnswerCard = {
  q: string;
  a: string;
  model: string;
  gpu: string;
  paid: string;
  off: number;
  at: number;
  payer: string;
  node?: string;
  ch?: string;
};

export type ReadCard = { card: AnswerCard; signed: boolean };

const b64u = (b: Buffer) => b.toString('base64url');

export function clip(s: string, max: number): string {
  const t = s.replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max - 1);
  const space = cut.lastIndexOf(' ');
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s.,;:!?-]+$/, '')}…`;
}

export function makeCard(c: AnswerCard): AnswerCard {
  return {
    q: clip(c.q, CARD_Q_MAX),
    a: clip(c.a, CARD_A_MAX),
    model: c.model.slice(0, 80),
    gpu: c.gpu.slice(0, 80),
    paid: /^\d+\.\d{1,6}$/.test(c.paid) ? c.paid : '0.000000',
    off: Math.max(0, Math.min(10_000, Math.floor(c.off) || 0)),
    at: Math.floor(c.at),
    payer: c.payer,
    ...(c.node ? { node: c.node } : {}),
    ...(c.ch ? { ch: c.ch } : {}),
  };
}

const message = (payload: string) => Buffer.from(CARD_PREFIX + payload, 'utf8');

export function signCard(c: AnswerCard, secretKey: Uint8Array): string {
  const card = makeCard(c);
  const pub = Buffer.from(secretKey.slice(32, 64));
  if (new PublicKey(pub).toBase58() !== card.payer) throw new Error('a card is signed by the wallet that paid for it');
  const key = createPrivateKey({ key: { kty: 'OKP', crv: 'Ed25519', d: b64u(Buffer.from(secretKey.slice(0, 32))), x: b64u(pub) }, format: 'jwk' });
  const payload = b64u(Buffer.from(JSON.stringify(card), 'utf8'));
  return `${payload}.${b64u(edSign(null, message(payload), key))}`;
}

function isCard(x: unknown): x is AnswerCard {
  const c = x as AnswerCard;
  return !!c && typeof c.q === 'string' && typeof c.a === 'string' && typeof c.model === 'string' && typeof c.gpu === 'string'
    && typeof c.paid === 'string' && typeof c.off === 'number' && typeof c.at === 'number' && typeof c.payer === 'string' && (c.node === undefined || typeof c.node === 'string') && (c.ch === undefined || typeof c.ch === 'string');
}

export function readCard(token: string): ReadCard | null {
  if (!token || token.length > CARD_TOKEN_MAX) return null;
  const [payload, sig, extra] = token.split('.');
  if (!payload || !sig || extra !== undefined || !/^[\w-]+$/.test(payload) || !/^[\w-]+$/.test(sig)) return null;
  let card: unknown;
  try {
    card = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
  if (!isCard(card)) return null;
  let pub: Buffer;
  try {
    pub = Buffer.from(new PublicKey(card.payer).toBytes());
  } catch {
    return null;
  }
  const signature = Buffer.from(sig, 'base64url');
  let signed = false;
  if (signature.length === 64) {
    try {
      signed = edVerify(null, message(payload), createPublicKey({ key: { kty: 'OKP', crv: 'Ed25519', x: b64u(pub) }, format: 'jwk' }), signature);
    } catch {
      signed = false;
    }
  }
  return { card: makeCard(card), signed };
}

export function cardMoney(paid: string): string {
  const [w, f = ''] = paid.split('.');
  const t = f.replace(/0+$/, '');
  return `$${w}.${t.length < 2 ? t.padEnd(2, '0') : t}`;
}

export function cardHolder(off: number, ticker: string): string | null {
  return off > 0 ? `Asked by a $${ticker} holder, at ${off / 100}% off` : null;
}

export function cardPaidLine(c: AnswerCard): string {
  return `${cardMoney(c.paid)} USDC paid to ${c.gpu} on Solana`;
}

export function cardSignedLine(r: ReadCard): string {
  return r.signed
    ? `Signed by the wallet that paid for this answer, ${r.card.payer.slice(0, 4)}…${r.card.payer.slice(-4)}.`
    : 'The signature on this card does not match the wallet it names; nothing on it is vouched for.';
}

export function cardWhen(at: number): string {
  return `${new Date(at * 1000).toISOString().slice(0, 16).replace('T', ' ')} UTC`;
}
