// What a computer needs before its first answer, by its memory. The rule and the models are the ones `orrery join` goes
// by when it finds nothing to serve (node/src/provider/init.ts, firstModel), so the page and the command say the same.

/** Memory as it is sold, the model that leaves half of it free, and about how many GB that model is to download. */
export const COMPUTERS: { memoryGb: number; label: string; model: string; gb: number }[] = [
  { memoryGb: 8, label: '8 GB', model: 'llama3.2:3b', gb: 2 },
  { memoryGb: 16, label: '16 GB', model: 'llama3.1:8b', gb: 4.9 },
  { memoryGb: 32, label: '32 GB', model: 'gpt-oss:20b', gb: 14 },
  { memoryGb: 64, label: '64 GB', model: 'gpt-oss:20b', gb: 14 },
  { memoryGb: 128, label: '128 GB+', model: 'gpt-oss:120b', gb: 65 },
];

/** What someone reading on a phone sends to their own computer: the command, and the page that explains it. */
export const toComputer = (command: string): { title: string; text: string; url: string } => ({
  title: 'Run an Orrery node',
  text: `Type this on your computer to run an Orrery node: ${command}`,
  url: 'https://orrerynode.com/run#start',
});
