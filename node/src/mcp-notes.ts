// `orrery mcp --notes`: the lines somebody keeps about themselves on this computer (ownnotes.ts) go into a question an agent
// asks, when they have to do with it. The agent is told how many went and is not shown them: the AI that runs it is often a
// hosted one, and the computer that answers is not told who asked. An answer can still say what a line said, and the agent
// reads the answer, so its owner turns this on.
import { fitting, under, type Note } from './notes.ts';

type Json = Record<string, unknown>;

export const NOTES_INPUT = {
  notes: { type: 'boolean', description: 'optional: false when the question has nothing to do with the user, such as one about code. None of their notes goes along then' },
};
/** What `ask` says about it to the agent that reads its description. */
export const NOTES_LINE = ' The user keeps a few lines about themselves on this computer. When a question goes without a file or a page, the lines that have to do with it are added here, and so are the ones they want in every question, and the answer says how many. You are not shown them, so do not ask for them. Write the question the way the user would ask it, with "my" and "I", and the lines fit it.';

/** The lines that go under the question, and what the agent is told. A question about a file or a page goes without them. */
export function ownLines(a: Json, alone: boolean, notes?: () => Note[]): { under: string; line: string } {
  const goes = notes && alone && String(a.notes ?? true) !== 'false' ? fitting(notes(), String(a.prompt)) : [], one = goes.length === 1;
  return { under: under(goes), line: goes.length ? `\n\u2014 ${one ? '1 line of the user\u2019s own notes was' : `${goes.length} lines of the user\u2019s own notes were`} added on this computer. You were not shown ${one ? 'it' : 'them'}, and the answer can tell something of what ${one ? 'it says' : 'they say'}` : '' };
}
