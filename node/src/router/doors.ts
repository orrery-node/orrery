// Several questions at one node. A node answers one question at a time on each payment channel, so that the most it is ever
// owed is one answer. A router with more to ask opens another channel beside the first: every channel is a door of its
// own, with its own deposit and its own running total, and each new door is opened only when somebody would have had to
// wait at the others.

/** The most doors one router keeps to one node: every one holds a deposit until it is closed. */
export const MOST_DOORS = 16;

/** The name of a door to a node: the node's own address for the first, `<address>#2` for the one beside it. */
export const doorTo = (node: string, n: number): string => (n > 1 ? `${node}#${n}` : node);
/** The node a door leads to. */
export const nodeOf = (door: string): string => door.split('#')[0];
/** Which door of its node this is, counted from 1. */
export const numberOf = (door: string): number => Number(door.split('#')[1] ?? 1);

/** What a node whose provider.json sets no "slots" says of itself when its model server is one that answers many prompts
 * side by side (vLLM, SGLang). */
export const SIDE_BY_SIDE = 8;

/** A node's room for answers as its /health says it, for a router that would ask it several questions at once: 1 where it
 * says nothing, since a model server at home reads one prompt after another and the second would only wait there. */
export function roomSaid(h: { slots?: unknown; holderSlots?: unknown; atOnce?: unknown }): number {
  const { slots = h.atOnce, holderSlots } = h;
  if (typeof slots !== 'number' || !Number.isInteger(slots) || slots < 1) return 1;
  const kept = typeof holderSlots === 'number' && Number.isInteger(holderSlots) && holderSlots > 0 ? holderSlots : 0;
  return Math.max(1, Math.min(MOST_DOORS, slots - kept));
}

/** `--at-once`: how many questions this router asks of one node at the same time, a whole number from 1 to 16. */
export function atOnceFrom(v: string | number | undefined, what = '--at-once'): number {
  if (v === undefined) return 1;
  const n = Number(v);
  if (!Number.isInteger(n) || n < 1 || n > MOST_DOORS) throw new Error(`${what} is a whole number from 1 to ${MOST_DOORS}: how many questions this router asks of one node at the same time, each on a payment channel of its own`);
  return n;
}

type Node = { taken: Set<number>; waiting: ((door: string) => void)[] };

/** Who is at which door, and who waits. `most`: how many doors a node has for this router now. */
export class Doors {
  private readonly at = new Map<string, Node>();

  constructor(private readonly most: (node: string) => number) {}

  /** Waits for a door to `node` and says which. The lowest free one is given, so a job that asks one question after
   * another stays on one channel. Whoever gets one gives it back with `leave`. */
  take(node: string): Promise<string> {
    const n = this.at.get(node) ?? { taken: new Set(), waiting: [] };
    this.at.set(node, n);
    const mine = new Promise<string>((go) => n.waiting.push(go));
    this.letIn(node, n);
    return mine;
  }

  /** The door is free: whoever has waited longest goes in. */
  leave(door: string): void {
    const node = nodeOf(door), n = this.at.get(node);
    if (!n?.taken.delete(numberOf(door))) return;
    this.letIn(node, n);
    if (!n.taken.size) this.at.delete(node);
  }

  private letIn(node: string, n: Node): void {
    const most = Math.max(1, this.most(node));
    for (let i = 1; i <= most && n.waiting.length; i++) {
      if (n.taken.has(i)) continue;
      n.taken.add(i);
      n.waiting.shift()!(doorTo(node, i));
    }
  }

  /** Whether a question for this node would wait now. */
  full(node: string): boolean {
    return (this.at.get(node)?.taken.size ?? 0) >= Math.max(1, this.most(node));
  }

  /** How many questions are at this node's doors now, and how many wait. */
  count(node: string): { open: number; waiting: number } {
    const n = this.at.get(node);
    return { open: n?.taken.size ?? 0, waiting: n?.waiting.length ?? 0 };
  }
}
