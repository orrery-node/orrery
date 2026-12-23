// How many answers a node streams from its model server at once (provider.json "slots"), and who waits for the next
// free one. A request from a wallet that gets this node's holder price goes ahead of requests that do not, the larger
// discount first; among equals it is first come, first served. A request that waits longer than `waitMs` is turned
// away as busy before anything is signed or owed, so its router asks the next node.
// Holder lanes ("holderSlots"): that many of the slots only ever answer holders. Requests without a holder price use
// the rest, so a node that is full for everyone else still has room for a holder.

export type SlotState = { size: number; busy: number; waiting: number; holdersWaiting: number; holdersAhead: number; holderSlots: number; holdersKept?: number; placesHeld?: number; placesResumed?: number; turnedAwayKeptFree?: number; placesBooked?: number; bookingsUsed?: number; bookingsLapsed?: number };

/** A slot: `give` hands it back (calling it twice hands it back once). `passed` is how many requests without a holder
 * price that had arrived earlier this one went ahead of; `waitedMs` how long it waited; `kept` whether it is a holder
 * answered in a slot kept for holders while every slot open to everyone else was answering; `booked` whether it went
 * into a slot its wallet booked before the job (then `heldMs` is how long the booking stood). */
export type Taken = { give: () => void; passed: number; waitedMs: number; kept: boolean; resumed: boolean; booked: boolean; heldMs: number; keep: (who: string, ms: number) => void };

/** The longest a node may keep a holder's place between steps (provider.json "keepPlaceSecs"): well under the 30 s
 * anyone else waits before being turned away as busy. */
export const MAX_KEEP_PLACE_SECS = 20;

type Waiter = { off: number; seq: number; go: () => void; away: () => void; timer: ReturnType<typeof setTimeout> };
/** A slot held for a holder between the steps of a long job, or booked by one before the job: still counted busy,
 * given back when the time runs out. */
type Held = { off: number; since: number; until: number; booked?: boolean; timer: ReturnType<typeof setTimeout> };

/** A booking: held until `until` (ms since the epoch); `already` when the slot was held for that channel before. */
export type Booked = { until: number; already: boolean };

/** The most slots a node may set: past this the model server is the limit, not the node. */
export const MAX_SLOTS = 1_024;

/** A node's "slots" from provider.json: a whole number from 1 to MAX_SLOTS, or nothing (no limit). */
export function checkSlots(n: unknown): number | undefined {
  if (n === undefined) return undefined;
  if (typeof n !== 'number' || !Number.isInteger(n) || n < 1 || n > MAX_SLOTS) throw new Error(`"slots" must be a whole number from 1 to ${MAX_SLOTS} (how many answers the node streams from its model server at once), not ${JSON.stringify(n)}`);
  return n;
}

/** A node's "holderSlots" from provider.json: how many of its slots only answer holders. It needs "slots" to take them
 * from, holder prices to know who a holder is, and at least one slot left for everyone else. */
export function checkHolderSlots(n: unknown, slots: number | undefined, holderPrices: boolean): number {
  if (n === undefined) return 0;
  if (!slots) throw new Error('"holderSlots" keeps some of the node\'s slots for holders: set "slots" too');
  if (!holderPrices) throw new Error('"holderSlots" keeps slots for wallets that get your holder price: set "holder" tiers too');
  if (typeof n !== 'number' || !Number.isInteger(n) || n < 1 || n >= slots) throw new Error(`"holderSlots" must be a whole number from 1 to ${slots - 1} (one less than "slots", so everyone else keeps a slot), not ${JSON.stringify(n)}`);
  return n;
}

/** A node's "keepPlaceSecs" from provider.json: how long a holder keeps its slot between the steps of a long job. It
 * needs "slots" to keep and holder prices to know who a holder is. */
export function checkKeepPlaceSecs(n: unknown, slots: number | undefined, holderPrices: boolean): number | undefined {
  if (n === undefined) return undefined;
  if (typeof n !== 'number' || !Number.isInteger(n) || n < 1 || n > MAX_KEEP_PLACE_SECS) throw new Error(`"keepPlaceSecs" is a whole number of seconds from 1 to ${MAX_KEEP_PLACE_SECS}, not ${JSON.stringify(n)}`);
  if (!slots || !holderPrices) throw new Error('"keepPlaceSecs" keeps a holder\'s slot between the steps of a long job: set "slots" and "holder" tiers too');
  return n;
}

/** "4 of 4 answering (1 kept for holders), 2 waiting (1 a holder); 1 place held for a holder's next step; holders went
 * ahead 3 times since start; holders came back to a place kept for them twice between the steps of a job".
 * `provider status` and the node's console both say it; the console carries this function's own source, so it refers
 * to nothing outside itself. */
export function slotsSentence(s: SlotState): string {
  const lanes = s.holderSlots ? ` (${s.holderSlots} kept for holders)` : '';
  const waiting = s.waiting ? `, ${s.waiting} waiting${s.holdersWaiting ? ` (${s.holdersWaiting} ${s.holdersWaiting === 1 ? 'a holder' : 'holders'})` : ''}` : ', none waiting';
  const ahead = s.holdersAhead ? `; holders went ahead ${s.holdersAhead === 1 ? 'once' : `${s.holdersAhead} times`} since start` : '';
  const kept = s.holdersKept ? `; the kept slots answered holders ${s.holdersKept === 1 ? 'once' : `${s.holdersKept} times`} while full for everyone else` : '';
  const held = s.placesHeld ? `; ${s.placesHeld} ${s.placesHeld === 1 ? 'place' : 'places'} held for a holder's next step` : '';
  const back = s.placesResumed ? `; holders came back to a place kept for them ${s.placesResumed === 1 ? 'once' : `${s.placesResumed} times`} between the steps of a job` : '';
  const away = s.turnedAwayKeptFree ? `; ${s.turnedAwayKeptFree === 1 ? 'one request' : `${s.turnedAwayKeptFree} requests`} without a holder price turned away as busy while a slot kept for holders stood free` : '';
  const booked = s.placesBooked ? `; ${s.placesBooked} ${s.placesBooked === 1 ? 'slot' : 'slots'} booked by a holder ahead of a job` : '';
  const used = s.bookingsUsed ? `; holders started ${s.bookingsUsed === 1 ? 'a job' : `${s.bookingsUsed} jobs`} in a slot they booked` : '';
  const lapsed = s.bookingsLapsed ? `; ${s.bookingsLapsed === 1 ? 'one booking' : `${s.bookingsLapsed} bookings`} let go unused` : '';
  return `${s.busy} of ${s.size} answering${lanes}${waiting}${held}${booked}${ahead}${kept}${back}${used}${lapsed}${away}`;
}

/** What a node says when it turns a request away as busy after `waitSecs`. When only the slots open to every wallet
 * were full and `keptFree` slots kept for holders stood free, it says that rather than that every slot was answering. */
export function busyMessage(size: number, holderSlots: number, keptFree: number, waitSecs: number): string {
  if (!keptFree) return `every one of this node's ${size} slots was answering for ${waitSecs} s; ask another node`;
  const open = size - holderSlots;
  const full = open === 1 ? "this node's one slot open to every wallet was" : `all ${open} of this node's slots open to every wallet were`;
  return `${full} answering for ${waitSecs} s, while ${keptFree === 1 ? 'a slot' : `${keptFree} slots`} kept for $OREY holders stood free; ask another node`;
}

/** `orrery provider status`: "  slots                 4 of 4 answering, 2 waiting (1 a holder); holders went ahead 3 times since start". */
export function slotsLine(s: SlotState): string {
  return `  slots                 ${slotsSentence(s)}`;
}

export class Slots {
  private busy = 0;
  /** Slots answering requests without a holder price: never more than size − holderSlots. */
  private plain = 0;
  private seq = 0;
  private waiting: Waiter[] = [];
  /** Holder requests that took a slot ahead of a request without a holder price that had arrived before them. */
  private ahead = 0;
  /** Holder requests answered in a slot kept for holders while every slot open to everyone else was answering. */
  private kept = 0;
  /** Places held for holders between steps, by who holds them (their channel). */
  private held = new Map<string, Held>();
  /** Holder requests that went straight back into the place kept for them since their last step. */
  private resumedCount = 0;
  /** Requests without a holder price turned away as busy while a slot kept for holders stood free. */
  private awayKeptFree = 0;
  /** Holder requests that went into a slot their wallet booked before the job, and bookings let go unused. */
  private bookedUsed = 0;
  private bookedLapsed = 0;

  constructor(readonly size: number, readonly waitMs = 30_000, readonly holderSlots = 0) {}

  /** Whether a request at this discount could start now: a free slot, and for one without a holder price, a free slot
   * outside the holder lanes. */
  private fits(off: number) {
    return this.busy < this.size && (off > 0 || this.plain < this.size - this.holderSlots);
  }

  /** A slot for a request at this holder discount (basis points, 0 for none) once one is free; null when none came
   * free within `waitMs`. */
  take(off: number, who?: string): Promise<Taken | null> {
    const t0 = Date.now();
    // Back for the next step of a long job: the place kept for it is still counted busy, so it goes straight in,
    // ahead of anyone who arrived meanwhile.
    const h = off > 0 && who !== undefined ? this.held.get(who) : undefined;
    if (h && h.off === off) {
      clearTimeout(h.timer);
      this.held.delete(who!);
      if (h.booked) this.bookedUsed += 1;
      else this.resumedCount += 1;
      const passed = this.waiting.filter((w) => w.off === 0).length;
      if (passed) this.ahead += 1;
      return Promise.resolve({ ...this.closer(off), passed, waitedMs: 0, kept: false, resumed: !h.booked, booked: !!h.booked, heldMs: t0 - h.since });
    }
    // Straight in when it fits and nobody waiting would be let in before it.
    if (this.fits(off) && !this.waiting.some((w) => w.off >= off && this.fits(w.off))) {
      const passed = off > 0 ? this.waiting.filter((w) => w.off === 0).length : 0;
      if (passed) this.ahead += 1;
      const kept = this.keptFor(off);
      return Promise.resolve({ ...this.start(off), passed, waitedMs: 0, kept, resumed: false, booked: false, heldMs: 0 });
    }
    return new Promise((resolve) => {
      const w: Waiter = {
        off,
        seq: this.seq++,
        go: () => {
          clearTimeout(w.timer);
          const passed = off > 0 ? this.waiting.filter((x) => x.off === 0 && x.seq < w.seq).length : 0;
          if (passed) this.ahead += 1;
          const kept = this.keptFor(off);
          resolve({ ...this.start(off), passed, waitedMs: Date.now() - t0, kept, resumed: false, booked: false, heldMs: 0 });
        },
        away: () => resolve(null),
        timer: setTimeout(() => {
          this.waiting = this.waiting.filter((x) => x !== w);
          if (off === 0 && this.keptFree) this.awayKeptFree += 1;
          resolve(null);
        }, this.waitMs),
      };
      const at = this.waiting.findIndex((x) => x.off < off);
      if (at === -1) this.waiting.push(w);
      else this.waiting.splice(at, 0, w);
    });
  }

  /** The node is stopping: every request still waiting for a slot gets none, now rather than when its wait runs out. */
  turnAway(): void {
    for (const w of this.waiting.splice(0)) {
      clearTimeout(w.timer);
      w.away();
    }
  }

  /** Book a free slot for a holder's channel (`who`, at this discount, above 0) before its job starts, held `ms`: its
   * first request then goes straight in. 'full' when no slot is free now or someone is waiting for one; 'capped' when
   * `cap` bookings already stand. A channel that already has a slot held (booked, or kept from its last step) gets
   * that one back, not a longer hold. */
  book(who: string, off: number, ms: number, cap: number): Booked | 'full' | 'capped' {
    const have = this.held.get(who);
    if (have) return { until: have.until, already: true };
    if (off <= 0) return 'full';
    if ([...this.held.values()].filter((x) => x.booked).length >= cap) return 'capped';
    if (!this.fits(off) || this.waiting.length) return 'full';
    this.start(off);
    const now = Date.now();
    const h: Held = { off, since: now, until: now + ms, booked: true, timer: setTimeout(() => {
      if (this.held.get(who) !== h) return;
      this.held.delete(who);
      this.bookedLapsed += 1;
      this.free(off);
    }, ms) };
    h.timer.unref?.();
    this.held.set(who, h);
    return { until: h.until, already: false };
  }

  /** Holder answers given in a slot kept for holders while the node was full for everyone else, since start. */
  get holdersKept(): number {
    return this.kept;
  }

  /** Holder requests that went straight back into the place kept for them since their last step, since start. */
  get placesResumed(): number {
    return this.resumedCount;
  }

  /** Slots kept for holders standing free while every slot open to everyone else is answering: room a request
   * without a holder price cannot take. Zero when a slot open to everyone is free, or when every slot is answering. */
  get keptFree(): number {
    return this.fits(0) ? 0 : this.size - this.busy;
  }

  /** Requests without a holder price turned away as busy while a slot kept for holders stood free, since start. */
  get turnedAwayKeptFree(): number {
    return this.awayKeptFree;
  }

  /** Whether a request at this discount starting now takes a slot kept for holders: a holder, and no slot open to
   * everyone else is free. Counts it when so. */
  private keptFor(off: number): boolean {
    const kept = off > 0 && this.holderSlots > 0 && !this.fits(0);
    if (kept) this.kept += 1;
    return kept;
  }

  get state(): SlotState {
    const booked = [...this.held.values()].filter((h) => h.booked).length;
    const kept = this.held.size - booked;
    return { size: this.size, busy: this.busy, waiting: this.waiting.length, holdersWaiting: this.waiting.filter((w) => w.off > 0).length, holdersAhead: this.ahead, holderSlots: this.holderSlots, ...(kept ? { placesHeld: kept } : {}), ...(booked ? { placesBooked: booked } : {}), ...(this.bookedUsed ? { bookingsUsed: this.bookedUsed } : {}), ...(this.bookedLapsed ? { bookingsLapsed: this.bookedLapsed } : {}) };
  }

  private start(off: number) {
    this.busy += 1;
    if (off === 0) this.plain += 1;
    return this.closer(off);
  }

  /** Hands a running slot back once; `keep` first makes it stay held for that holder for `ms` after, still busy. */
  private closer(off: number) {
    let given = false;
    let hold: { who: string; ms: number } | null = null;
    return {
      keep: (who: string, ms: number) => {
        if (off > 0 && ms > 0) hold = { who, ms };
      },
      give: () => {
        if (given) return;
        given = true;
        if (!hold) return this.free(off);
        const { who, ms } = hold;
        const before = this.held.get(who);
        if (before) {
          clearTimeout(before.timer);
          this.held.delete(who);
          this.free(before.off);
        }
        const h: Held = { off, since: Date.now(), until: Date.now() + ms, timer: setTimeout(() => {
          if (this.held.get(who) !== h) return;
          this.held.delete(who);
          this.free(off);
        }, ms) };
        h.timer.unref?.();
        this.held.set(who, h);
      },
    };
  }

  private free(off: number) {
    this.busy -= 1;
    if (off === 0) this.plain -= 1;
    this.admit();
  }

  /** Lets in waiting requests, in their order, as long as each one fits. */
  private admit() {
    for (;;) {
      const i = this.waiting.findIndex((w) => this.fits(w.off));
      if (i === -1) return;
      this.waiting.splice(i, 1)[0].go();
    }
  }
}
