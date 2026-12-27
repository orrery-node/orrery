// Server only. The models this site pays for when a visitor asks: its own four, and the ones other people's nodes answer
// with at a price one press may cost.
import { DEMO_MODELS, type Demo } from './demo';
import { TEAM_NODES } from './genesis-rows';
import { newcomerModels } from './newcomers';

/** The nodes with the models they answer with now; with `long`, a question with a file or a long talk in it. */
export const offered = (d: Demo, long = false) => d.notNow.offered(d.registry.usable(), long);
/** The models other people's nodes answer with that the page does not list itself. */
export const theirModels = (d: Demo, now = Date.now()) => newcomerModels(offered(d), DEMO_MODELS, now, undefined, (a) => !TEAM_NODES.includes(a));
export const askableModels = (d: Demo, now = Date.now()): string[] => [...DEMO_MODELS, ...theirModels(d, now)];
