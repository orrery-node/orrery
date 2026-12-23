import assert from 'node:assert/strict';
import { statSync } from 'node:fs';

// What the tests need to know to run on Windows too. Windows has no file modes: who can read a file there is what its
// folder says, and a person's own folder is closed to the others. Enclaves and containers are Linux, and so are their paths.
const WINDOWS = process.platform === 'win32';

/** The file can be read by its owner alone. */
export function ownerOnly(path: string, mode = 0o600, why?: string): void {
  if (!WINDOWS) assert.equal(statSync(path).mode & 0o777, mode, why);
}

/** For a test of something that only ever runs on Linux, with that system's paths in it. */
export const LINUX_PATHS = WINDOWS ? 'enclaves and containers run on Linux' : false;

/** A path inside a regular expression: a Windows one is full of backslashes. */
export const inRegExp = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
