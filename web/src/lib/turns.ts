/** Places for the questions a site carries at once. One node takes one question at a time, so the others for that node
 * wait without a place: a slow computer at home holds one of them, and never all. */
export class Turns {
  private readonly at = new Map<string, Promise<void>>();
  private readonly waiting: (() => void)[] = [];
  private taken = 0;

  constructor(private readonly places: number) {}

  /** Waits for a place, behind whoever asks the same `node`, and hands back what gives it up. */
  async take(node?: string): Promise<() => void> {
    const next = node === undefined ? null : await this.behind(node);
    if (this.taken >= this.places) await new Promise<void>((go) => this.waiting.push(go));
    else this.taken += 1;
    return () => {
      next?.();
      const go = this.waiting.shift();
      if (go) go();
      else this.taken -= 1;
    };
  }

  private async behind(node: string): Promise<() => void> {
    let done!: () => void;
    const over = new Promise<void>((r) => (done = r)), before = this.at.get(node), mine = (before ?? Promise.resolve()).then(() => over);
    this.at.set(node, mine);
    await before;
    return () => {
      done();
      if (this.at.get(node) === mine) this.at.delete(node);
    };
  }
}
