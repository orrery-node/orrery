// Solana's token library brings a package with a part that is compiled when it is installed. On a computer without a
// compiler it does the same work in plain JavaScript and says so at every start, in words that read like a fault. The
// command line imports this first, so nobody's first line from Orrery is about that. Every other warning is printed.
const NOT_COMPILED = 'bigint: Failed to load bindings';

export const saidForNothing = (first: unknown): boolean => typeof first === 'string' && first.startsWith(NOT_COMPILED);

const warn = console.warn.bind(console);
console.warn = (...said: unknown[]) => {
  if (!saidForNothing(said[0])) warn(...said);
};
