// What $OREY does in a wallet, next to the two other tokens that get their holders private AI (/holders). Every cell about
// another project was read in its own documentation on HOLD_READ and carries the page it came from, as on /compare.
import { TIERS } from './holderday.ts';

export const HOLD_READ = '1 January 2027';

export const TOKENS = [
  { name: 'VVV', of: 'Venice, on Base' },
  { name: 'ANTS', of: 'AntSeed, on Base' },
] as const;

export type HoldRow = { asks: string; ours: string; theirs: [{ says: string; from: string }, { says: string; from: string }] };

const VENICE = 'https://docs.venice.ai/overview/vvv-diem', ANTS = 'https://antseed.com/ants/';
const asks = [...TIERS].reverse().map((t) => t.asks);

/** `daily`: this site pays for holders' questions. `half`: it sells answers, and half of that is set aside for holders. */
export function holdRows(daily: boolean, half: boolean): HoldRow[] {
  return [
    {
      asks: 'What you do with it',
      ours: 'Keep it in your wallet',
      theirs: [{ says: 'Stake it, mint DIEM with that, then stake the DIEM', from: VENICE }, { says: 'Stake it behind a provider, for a term', from: ANTS }],
    },
    {
      asks: 'The AI it gets you',
      ours: daily ? `${asks.slice(0, -1).join(', ')} or ${asks.at(-1)} private questions a day, and up to 35% off the rest` : 'Up to 35% off every answer',
      theirs: [{ says: '$1 of API credit a day for each DIEM', from: VENICE }, { says: 'Free requests, within limits each provider sets', from: ANTS }],
    },
    {
      asks: 'When you want out',
      ours: 'It never left your wallet',
      theirs: [{ says: '1 day for the DIEM, then 7 for the VVV behind it', from: VENICE }, { says: 'Leaving early burns 5 to 50% of the stake', from: ANTS }],
    },
    ...(half ? [{
      asks: 'Where income goes',
      ours: 'Half of what our own desk is paid is set aside for holders, in USDC',
      theirs: [{ says: 'Part of it buys VVV and burns that', from: 'https://venice.ai/lp/vvv' }, { says: 'Fees go to the protocol’s reserve', from: 'https://antseed.com/docs/recognized-usage/' }],
    } satisfies HoldRow] : []),
  ];
}
