// Next runs this once when a server starts.
export async function register() {
  // Only where the real site runs, from the branch it is served from, and not while it is being built there.
  if (process.env.NEXT_RUNTIME !== 'nodejs' || process.env.RENDER_GIT_BRANCH !== 'main' || process.env.NEXT_PHASE === 'phase-production-build') return;
  const { tellSearch } = await import('./lib/indexnow.ts');
  void tellSearch((url, init) => fetch(url, init), { log: (line) => console.log(line) });
}
