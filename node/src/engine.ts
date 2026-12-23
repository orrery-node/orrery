// npx starts this program on any Node.js, and that it needs a newer one is a warning that scrolls away above whatever
// breaks later. The command line imports this before the rest, so on an older one it stops at once and says what to do.
export const NEEDS = 22;

/** What to say on a Node.js that is too old, or null on one that will do. */
export function tooOld(version: string | undefined, nvm: boolean): string | null {
  const major = Number.parseInt(version ?? '', 10);
  if (Number.isNaN(major) || major >= NEEDS) return null;
  const get = nvm ? `Type "nvm install ${NEEDS}"` : 'Install it from nodejs.org, open a new terminal';
  return `orrery-node needs Node.js ${NEEDS} or newer, and this terminal runs ${version}. ${get}, then type the same command again. Nothing was started or written.`;
}

const said = tooOld(process.versions.node, Boolean(process.env.NVM_DIR));
if (said) {
  console.error(said);
  process.exit(1);
}
