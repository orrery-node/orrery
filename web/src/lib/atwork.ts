// Who gets a copy of a question to an AI, by the account it is asked with and the computer it is typed on (/at-work).
// What an employer can open is what the makers of these plans say themselves, in the words quoted here.
export const SAMPLE = 'How do I quit without my boss finding out?', READ = '2 January 2027';

export type Where = { account: 'work' | 'own' | 'none'; computer: 'company' | 'mine' };
export type Copy = { of: 'Your employer' | 'The AI company' | 'The computer that answers'; why: string };

const ADMIN = 'It runs the account, and its admins can open what you asked.', SCREEN = 'Software on its computer can watch the screen.';
/** The sheets under the one that is written on, the nearest first. */
export function copiesOf({ account, computer }: Where): Copy[] {
  const employer = [account === 'work' && ADMIN, computer === 'company' && SCREEN].filter(Boolean).join(' ');
  return [
    ...(employer ? [{ of: 'Your employer' as const, why: employer }] : []),
    account === 'none' ? { of: 'The computer that answers', why: 'It has to read it, and isn\u2019t told who you are.' } : { of: 'The AI company', why: account === 'work' ? 'With your work email on it.' : 'With your own name on it.' },
  ];
}

export function saidOf({ account, computer }: Where): { lead: string; is: string; why: string } {
  if (account === 'work') return { lead: 'Your employer can open it.', is: 'Every word.', why: 'A work account is run by whoever pays for it. OpenAI, Anthropic and Microsoft each say on their own pages how an employer gets at what was asked.' };
  if (computer === 'company') return { lead: 'Your employer can see the screen.', is: account === 'none' ? 'No website can lock that.' : 'Whose account it is doesn\u2019t matter.', why: 'A company computer may have software on it that records what\u2019s on the screen and what is typed. This site can do nothing about that either. Ask from your own phone.' };
  if (account === 'own') return { lead: 'Your employer gets nothing.', is: 'The AI company gets it with your name.', why: 'It keeps the question with your account until you delete it, and then as long as its rules say.' };
  return { lead: 'Your employer gets nothing.', is: 'Nobody gets your name.', why: 'There\u2019s no account here, so nobody runs it. Your browser locks the question for one computer on the network, which reads it and answers. This site carries it and can\u2019t open it.' };
}

/** What each of these plans gives an employer, in its maker's words. */
export const PLANS: { plan: string; can: string; quote: string; by: string; url: string; of: string }[] = [
  { plan: 'ChatGPT Business', can: 'Admins open, export and delete your chats.', quote: 'can view, access, export, and delete end user conversations in the workspace', by: 'OpenAI', url: 'https://openai.com/enterprise-privacy/', of: '8 January 2026' },
  { plan: 'ChatGPT Enterprise and Edu', can: 'Admins get a log of them through an API. A university is an employer here too.', quote: 'can access an audit log of conversations and GPTs through the Enterprise Compliance API', by: 'OpenAI', url: 'https://openai.com/enterprise-privacy/', of: '8 January 2026' },
  { plan: 'Claude Team and Enterprise', can: 'The customer, which is your employer, exports them.', quote: 'may access and export data (such as conversation history) submitted by its Users', by: 'Anthropic', url: 'https://privacy.claude.com/en/articles/9267385-does-my-team-or-enterprise-owner-have-access-to-my-conversations', of: '30 October 2026' },
  { plan: 'Microsoft 365 Copilot', can: 'Prompts and answers aren\u2019t in the audit log, but an eDiscovery search finds them.', quote: 'For this information, use eDiscovery.', by: 'Microsoft', url: 'https://learn.microsoft.com/en-us/purview/ai-m365-copilot-considerations', of: '8 December 2026' },
];
