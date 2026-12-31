// A node can list two models and have a model server that answers with one of them. When it turns a question away, the
// site asks that model a question of its own. Only that decides: a visitor's question is sealed, so what was in it is
// not known here, and nobody can take a model off this page by sending one that no server would take. A model whose
// server turned the site's own question away is not offered until it has answered one.
//   A model server can also have room for a typed question and none for a page of somebody's lease. So a long question that
// is turned away is looked into with a long one, and a model that turns that away too is left out for long ones only. And
// a photo that is turned away is looked into with a picture of the site's own, a recording with a sound of its own.

export type Look = { address: string; model: string; long?: true; photo?: true; sound?: true };
/** What came of the site's own question: `byModel` when the node took it and its model server turned it away. */
export type Came = { ok: boolean; byModel?: boolean };

/** How long after a question of the site's own the same model can be asked again, and the longest it is left alone when
 * its server keeps turning it away. A question turned away costs nobody anything. */
export const LOOK_AGAIN_MS = 10 * 60_000;
export const LEFT_AT_MOST_MS = 60 * 60_000;

/** A model that is left out for every question, and the first of the site's own that was turned away. */
export type Away = { model: string; since: number; /** The node said so itself (lib/seen). */ down?: true };

type State = { off: boolean; wait: number; next: number; since?: number };
type Shown = { address: string; manifest: { models: readonly { id: string }[] } | null };
const keyOf = ({ address, model, long, photo, sound }: Look) => `${sound ? 'sound' : photo ? 'photo' : long ? 'long' : 'any'} ${address} ${model}`;
const lookOf = (key: string): Look => {
  const [size, address] = key.split(' ', 2);
  return { address, model: key.slice(size.length + address.length + 2), ...(size === 'long' ? { long: true as const } : size === 'photo' ? { photo: true as const } : size === 'sound' ? { sound: true as const } : {}) };
};

export class NotNow {
  private m = new Map<string, State>();
  constructor(private ask: (n: Look) => Promise<unknown>, private log: (line: string) => void = () => undefined, private now: () => number = Date.now) {}

  /** Whether a model is left out now, for every question or, with `long`, for one with a file or a long talk in it. */
  off(address: string, model: string, long = false): boolean {
    return !!this.m.get(keyOf({ address, model }))?.off || (long && !!this.m.get(keyOf({ address, model, long }))?.off);
  }

  /** Whether a model is given no photo now. */
  blind(address: string, model: string): boolean {
    return !!this.m.get(keyOf({ address, model, photo: true }))?.off;
  }

  /** And whether it is given no recording. */
  deaf(address: string, model: string): boolean {
    return !!this.m.get(keyOf({ address, model, sound: true }))?.off;
  }

  /** The models a node lists and its model server turns away, for whoever runs it. One that only has no room for a long
   * question answers the others, and is not among them. */
  away(address: string): Away[] {
    return [...this.m].filter(([key, s]) => s.off && key.startsWith(`any ${address} `)).map(([key, s]) => ({ model: lookOf(key).model, since: s.since! })).sort((a, b) => a.since - b.since);
  }

  /** What one of the site's own questions came to, whoever sent it: a round, an operator's press, or this. */
  heard(n: Look, came: Came) {
    const { address, model, long, photo, sound } = n, key = keyOf(n), was = this.m.get(key), of = sound ? 'recordings ' : photo ? 'photos ' : long ? 'long questions ' : '';
    if (came.ok) {
      this.m.set(key, { off: false, wait: LOOK_AGAIN_MS, next: this.now() + LOOK_AGAIN_MS });
      if (was?.off) this.log(`${address.slice(0, 6)} answers ${of}with ${model} again`);
    } else if (came.byModel) {
      const wait = was?.off ? Math.min(LEFT_AT_MOST_MS, was.wait * 2) : LOOK_AGAIN_MS;
      this.m.set(key, { off: true, wait, next: this.now() + wait, since: (was?.off && was.since) || this.now() });
      if (!was?.off) this.log(`${address.slice(0, 6)} has a model server that turns ${sound ? 'a recording for ' : photo ? 'a photo for ' : long ? 'a long question to ' : ''}${model} away: not offered ${of ? 'for one ' : ''}until it answers with it`);
      // It may have been the model and not the length: a typed question tells.
      if (long && !was?.off) this.turnedAway(address, model);
    }
  }

  /** A visitor's question was turned away by the model server. `long`: its box was one for a file or a long talk,
   * `photo`: for a photo, and `sound`: for a recording. */
  turnedAway(address: string, model: string, long = false, photo = false, sound = false) {
    const n: Look = { address, model, ...(sound ? { sound } : photo ? { photo } : long ? { long } : {}) }, key = keyOf(n), was = this.m.get(key);
    if (was && was.next > this.now()) return;
    this.m.set(key, { off: was?.off ?? false, wait: was?.wait ?? LOOK_AGAIN_MS, next: this.now() + (was?.wait ?? LOOK_AGAIN_MS), ...(was?.since ? { since: was.since } : {}) });
    void this.ask(n).catch(() => undefined);
  }

  /** Asks every model that is left out and due another look; one its node no longer lists is forgotten. */
  look(nodes: readonly Shown[]) {
    for (const [key, s] of this.m) {
      const { address, model, long, photo, sound } = lookOf(key), node = nodes.find((n) => n.address === address);
      if (node?.manifest && !node.manifest.models.some((m) => m.id === model)) this.m.delete(key);
      else if (s.off && node && s.next <= this.now()) this.turnedAway(address, model, long, photo, sound);
    }
  }

  /** The nodes with the models they answer with now, a long question when `long`. One with nothing left out is handed back
   * as it came. */
  offered<T extends Shown>(nodes: readonly T[], long = false): T[] {
    return nodes.map((n) => n.manifest?.models.some((m) => this.off(n.address, m.id, long))
      ? { ...n, manifest: { ...n.manifest, models: n.manifest.models.filter((m) => !this.off(n.address, m.id, long)) } } : n);
  }
}
