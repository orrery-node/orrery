// What this site gives away, in numbers: how often one address may ask, how long a question and its answer may be, and
// what it pays in a day. The route keeps to them, GET /api/try says them to programs, and the docs and llms.txt print them.
import type { Purse } from './holderday.ts';
import { DAY_CAP, LONGEST } from './passon.ts';

/** How often one address may ask. */
export const ASKS = { questions: 5, minutes: 10, /** How many of them may be said out loud, for a computer to write down. That is no question yet and not one of the five. */ said: 10 } as const;
/** Of what the site pays in a day, the most that goes to questions from programs. An app that many people run could use
 * up the day before noon, and whoever opens the page should still get an answer. */
export const PROGRAMS_CAP = 300_000n;
/** Of that part, the most that goes to the boxes on other people's websites (lib/onpage), however many of them there are. */
export const BOXES_CAP = 150_000n;
/** And the most that goes to the largest models, whose answers cost several times those of the others: a few people asking
 * them all morning leave the page as it is for everybody else. */
export const LARGEST_CAP = 250_000n;
/** And to writing down what people say, which costs a small part of a cent. What is in a sealed box can't be checked, so
 * somebody could ask a model that listens for something else. */
export const SPOKEN_CAP = 100_000n;
/** And to pictures. One costs as much as forty typed questions, so they have a part of their own, and each address a few. */
export const PICTURES_CAP = 300_000n;
export const PICTURES_EACH = 3;

const usd = (units: bigint) => `${units / 1_000_000n}.${(units % 1_000_000n).toString().padStart(6, '0')}`;
/** When a day's dollars start again: the next midnight, UTC. */
export const nextDay = (nowMs: number): number => (Math.floor(nowMs / 86_400_000) + 1) * 86_400_000;

/** A part of the day's money that some questions may use up, and no more. Kept in memory: after a restart the day's own
 * limit still holds. */
class Share {
  private day = 0;
  private units = 0n;
  private readonly most: bigint;
  private readonly over: string;
  protected readonly now: () => number;
  constructor(most: bigint, over: string, now: () => number) {
    this.most = most;
    this.over = over;
    this.now = now;
  }

  spent(): bigint {
    const day = nextDay(this.now());
    if (day !== this.day) { this.day = day; this.units = 0n; }
    return this.units;
  }

  /** `all` with this part's own limit in front of it, whichever is reached first. */
  purse(all: Purse): Purse {
    const own = () => this.spent() + all.cap - this.most, first = () => own() > all.spent(), over = this.over;
    return {
      spent: () => (first() ? own() : all.spent()),
      cap: all.cap,
      get over() { return first() ? over : all.over; },
      paid: (cost) => { this.spent(); this.units += cost; all.paid(cost); },
    };
  }
}
/** What programs have used up today. */
export class Programs extends Share {
  constructor(now: () => number = Date.now) {
    super(PROGRAMS_CAP, 'Programs have used up what this site pays for them today. It starts again at 00:00 UTC. Your own router has no such limit: npx -y orrery-node router.', now);
  }
}
/** What the boxes on other websites have used up today. Whichever limit is reached, whoever reads it is on a page that has
 * never heard of the others. */
export class OnPages extends Share {
  static readonly over = 'orrerynode.com has paid for as many answers on other websites as it does in a day. It starts again at 00:00 UTC. Until then you can ask at orrerynode.com/try.';
  constructor(now: () => number = Date.now) {
    super(BOXES_CAP, OnPages.over, now);
  }
  override purse(all: Purse): Purse {
    const { spent, cap, paid } = super.purse(all);
    return { spent, cap, paid, over: OnPages.over };
  }
}
/** What the largest models have used up today. */
export class Largest extends Share {
  constructor(now: () => number = Date.now) {
    super(LARGEST_CAP, 'The largest models have used up what this site pays for them today. The others still answer. It starts again at 00:00 UTC.', now);
  }
}

/** As much of it as one address gets, a hundred recordings or so. Nobody can see what is in a box, so nobody gets all of it. */
export const SPOKEN_EACH = SPOKEN_CAP / 5n;
/** What has gone to writing down today. */
export class Spoken extends Share {
  private readonly each = new Map<string, bigint>();
  private today = 0;
  constructor(now: () => number = Date.now) {
    super(SPOKEN_CAP, 'This site has paid for as much writing down as it does in a day. It starts again at 00:00 UTC. You can still type.', now);
  }
  /** Yesterday's addresses go at midnight, UTC. */
  sweep(): void { this.of(''); }
  /** What one address has had of it. */
  of(address: string): bigint {
    const day = nextDay(this.now());
    if (day !== this.today) { this.today = day; this.each.clear(); }
    return this.each.get(address) ?? 0n;
  }
  override purse(all: Purse, address = ''): Purse {
    const p = super.purse(all);
    return { spent: p.spent, cap: p.cap, get over() { return p.over; }, paid: (cost) => { this.each.set(address, this.of(address) + cost); p.paid(cost); } };
  }
}

/** What has gone to pictures today, and how many each address has had. */
export class Pictures extends Share {
  private readonly each = new Map<string, number>();
  private today = 0;
  constructor(now: () => number = Date.now) {
    super(PICTURES_CAP, 'Today\u2019s free pictures are all drawn. It starts again at 00:00 UTC. Your own router draws whenever you like: npx -y orrery-node router.', now);
  }
  private same(): Map<string, number> {
    const day = nextDay(this.now());
    if (day !== this.today) { this.today = day; this.each.clear(); }
    return this.each;
  }
  /** Yesterday's addresses go at midnight, UTC. */
  sweep(): void { this.same(); }
  /** Counts one for this address before it is drawn, or says that it has had its share. */
  take(address: string): boolean {
    const had = this.same().get(address) ?? 0;
    if (had >= PICTURES_EACH) return false;
    this.each.set(address, had + 1);
    return true;
  }
  /** One that was not drawn after all. */
  back(address: string) {
    this.each.set(address, Math.max(0, (this.same().get(address) ?? 0) - 1));
  }
  /** How many more the site pays for today, at this price for one. */
  left(price: bigint, all: Purse): number {
    const room = [PICTURES_CAP - this.spent(), all.cap - all.spent()].reduce((a, b) => (b < a ? b : a));
    return price > 0n && room > 0n ? Number(room / price) : 0;
  }
}

/** Seconds until an address that has asked at `times` may ask again. */
export const waitSeconds = (times: readonly number[], nowMs: number): number => Math.max(1, Math.ceil((Math.min(...times, nowMs) + ASKS.minutes * 60_000 - nowMs) / 1000));

/** What an answer costs a program past the free ones: the --charge of the desk behind this site (docs/DEPLOY.md). */
export const PAID_USD = '$0.02';

/** The same numbers for a program that wants to know before it asks. */
export const limitsAt = (nowMs: number, programs: bigint) => ({
  questions: ASKS.questions, minutes: ASKS.minutes, per: 'address',
  questionBytes: LONGEST.question, answerTokens: LONGEST.answer,
  programs: { cap: usd(PROGRAMS_CAP), spentToday: usd(programs) },
  dayStartsAgain: new Date(nextDay(nowMs)).toISOString(),
  says: 'https://orrerynode.com/docs#free',
});
/** What it pays in a day for everybody, and the programs' part of it, for a sentence. */
export const DAY_USD = `$${(Number(DAY_CAP) / 1e6).toFixed(2)}`, PROGRAMS_USD = `$${(Number(PROGRAMS_CAP) / 1e6).toFixed(2)}`, LARGEST_USD = `$${(Number(LARGEST_CAP) / 1e6).toFixed(2)}`, PICTURES_USD = `$${(Number(PICTURES_CAP) / 1e6).toFixed(2)}`, SPOKEN_USD = `$${(Number(SPOKEN_CAP) / 1e6).toFixed(2)}`, BOXES_USD = `$${(Number(BOXES_CAP) / 1e6).toFixed(2)}`;
