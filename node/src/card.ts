// An answer card: one answer someone chose to share, carried whole in its own link and signed by the wallet that paid
// for it. The same format as the site's web/src/lib/card.ts (the site reads what a router signs); a test pins the two.
// The router only writes the card's link into text for whoever asked; it never calls the site.
// The signed bytes start with orrery/card/1, which no Solana transaction does.
import { createPrivateKey, createPublicKey, sign as edSign, verify as edVerify } from 'node:crypto';
import { PublicKey } from '@solana/web3.js';
import { PACKAGE_HOMEPAGE } from './version.ts';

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

/** Why a request that asked for a card came back without one (its x-orrery-card-none). */
export type CardNone = 'no-wallet' | 'no-text' | 'streamed';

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

/** The question a card shows: the last thing the user asked, as text. */
export function askedText(messages: unknown): string {
  if (!Array.isArray(messages)) return '';
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i] as { role?: unknown; content?: unknown };
    if (m?.role !== 'user') continue;
    if (typeof m.content === 'string') return m.content;
    if (Array.isArray(m.content)) return m.content.map((p) => (p && typeof p === 'object' && typeof (p as { text?: unknown }).text === 'string' ? (p as { text: string }).text : '')).filter(Boolean).join(' ');
    return '';
  }
  return '';
}

/** Where the card opens: /a/<card> on the website this package names as its homepage. */
export function cardUrl(token: string): string {
  return `${PACKAGE_HOMEPAGE ?? ''}/a/${token}`;
}

/** The line the ask tool of `orrery mcp` adds when it was asked for a card. */
export function cardLine(token: string | null, none: string | null): string {
  if (token) return `\n— this answer as a card, signed by the wallet that paid for it: ${cardUrl(token)}`;
  const why = none === 'no-wallet' ? 'this router has no wallet of its own to sign one'
    : none === 'streamed' ? 'the answer was streamed, and a card comes with an answer sent whole'
    : none === 'no-text' ? 'a card holds a written question and answer'
    : 'the router did not make one (an older router?)';
  return `\n— no card: ${why}`;
}
