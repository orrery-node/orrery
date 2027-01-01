// One click adds the private model to an editor's agent. Both editors take the command inside the link, show it to whoever
// pressed and add it after a yes: cursor.com/docs/mcp/install-links and code.visualstudio.com/api/extension-guides/ai/mcp.
const SERVER = { command: 'npx', args: ['-y', 'orrery-node', 'mcp', '--paid-by', 'orrerynode.com'] };

/** As base64 with no sign that a link would have to escape: spaces at the end change nothing in JSON and everything here. */
function plainly(json: string): string {
  for (let more = json; ; more += ' ') {
    const b = btoa(more);
    if (/^[A-Za-z0-9]+$/.test(b)) return b;
  }
}

export const IN_CURSOR = `cursor://anysphere.cursor-deeplink/mcp/install?name=orrery&config=${plainly(JSON.stringify(SERVER))}`;
export const IN_VSCODE = `vscode:mcp/install?${encodeURIComponent(JSON.stringify({ name: 'orrery', ...SERVER }))}`;
/** The same command, as the editor shows it. */
export const ADDS = [SERVER.command, ...SERVER.args].join(' ');
