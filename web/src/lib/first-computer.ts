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

/** Ollama and Node.js in one line, with an installer of the system. Each line was run on a fresh computer of its kind,
 * and Ollama answered afterwards with nothing opened by hand. A Mac has Homebrew only when its owner put it there, so the
 * download pages stay next to the line. */
export const INSTALL: { os: string; line: string; then: string }[] = [
  { os: 'Windows', line: 'winget install Ollama.Ollama OpenJS.NodeJS.LTS', then: 'In a terminal, which Windows already has. Open a new one afterwards, so it finds npx.' },
  { os: 'Mac', line: 'brew install node ollama && brew services start ollama', then: 'With Homebrew. Ollama then runs by itself, also after a restart.' },
  { os: 'Linux', line: 'curl -fsSL https://ollama.com/install.sh | sh', then: 'That is Ollama\u2019s own installer. Many Linux systems have an older Node.js, so check it with node -v.' },
];

/** All of it in one line: web/public/join.sh and join.ps1 install what is missing and start `orrery join`. The same order
 * of systems as INSTALL. */
export const ONE_LINE: { os: string; line: string; file: string; where: string }[] = [
  { os: 'Windows', line: 'irm https://orrerynode.com/join.ps1 | iex', file: '/join.ps1', where: 'In PowerShell, which Windows already has.' },
  { os: 'Mac', line: 'curl -fsSL https://orrerynode.com/join.sh | sh', file: '/join.sh', where: 'In Terminal, which every Mac has. Homebrew is not needed.' },
  { os: 'Linux', line: 'curl -fsSL https://orrerynode.com/join.sh | sh', file: '/join.sh', where: 'In a terminal.' },
];

/** Which of them a browser is on. A phone is none: what it reads is typed somewhere else. */
export const osOf = (userAgent: string): number =>
  /Windows/.test(userAgent) ? 0 : /Macintosh/.test(userAgent) ? 1 : /Linux/.test(userAgent) && !/Android/.test(userAgent) ? 2 : 0;

/** What someone reading on a phone sends to their own computer: the command, or the one line for each system when there is
 * no command to be typed, and the page that explains it. */
export const toComputer = (command: string | null): { title: string; text: string; url: string } => ({
  title: 'Run an Orrery node',
  text: command
    ? `Type this on your computer to run an Orrery node: ${command}`
    : `Paste one line on your computer to run an Orrery node.\nMac or Linux, in Terminal: ${ONE_LINE[1]!.line}\nWindows, in PowerShell: ${ONE_LINE[0]!.line}`,
  url: 'https://orrerynode.com/run#start',
});
