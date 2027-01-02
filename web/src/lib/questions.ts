// The questions the pages offer to ask with one press: ordinary ones a person would rather not type into an account
// with their name on it. The first is also what an empty bar asks.
export const QUESTIONS = ['How do I ask for a raise?', 'Can my landlord keep my deposit?', 'How do I tell my boss I\u2019m leaving?'] as const;
/** The first thing somebody who has never heard of it wants to know. lib/itself has what the answer is made from. */
export const ABOUT_US = 'What is Orrery?';
/** The same for a file the visitor added. */
export const FILE_QUESTIONS = ['What should worry me?', 'What could cost me money?', 'How do I get out of it early?'] as const;
/** A contract that came back with changes. */
export const VERSION_QUESTIONS = ['Which change is worst for me?', 'What did they change, in plain words?', 'What should I ask them to undo?'] as const;
/** A bank or card statement. Each of these takes along what was found on it, and none of its lines. */
export const STATEMENT_QUESTIONS = ['What could I cancel?', 'Which prices went up? Write each firm a short message for me.', 'Where does my money go?'] as const;
export const STATEMENT_ABOUT = ['cancel', 'raised', 'spent'] as const;
/** A lab report. The tests, their numbers and ranges go along with any question about one, and no other line of it. */
export const LAB_QUESTIONS = ['What do these results mean, in plain words?', 'What should I ask my doctor?', 'Which of these belong together?'] as const;
/** An itemized medical bill. Each of these takes along what was found on it, and nothing else of it. */
export const BILL_QUESTIONS = ['What should I ask the billing office about?', 'Write the letter that asks about it.', 'What am I paying the most for?'] as const;
export const BILL_ABOUT = ['ask', 'ask', 'what'] as const;
/** A résumé, before somebody who hires reads it. What its dates say goes along with any question about one. */
export const RESUME_QUESTIONS = ['What will they ask me about first?', 'Which line sounds weakest, and how would you write it?', 'How do I explain the gap?'] as const;
/** The same where every month is accounted for. */
export const RESUME_WHOLE = [RESUME_QUESTIONS[0], RESUME_QUESTIONS[1], 'What does it not say that it should?'] as const;
/** And where a job was put beside it. */
export const JOB_QUESTIONS = ['Where do I fall short of this job?', 'Which line of mine should they read first?', 'Write me a short cover letter'] as const;
/** Messages between people. */
export const CHAT_QUESTIONS = ['Who is in the wrong here?', 'What did we agree on?', 'What should I write back?'] as const;
/** The same where its lines have their times, so that it is known who writes first and who waits. */
export const RHYTHM_QUESTIONS = ['Who is in the wrong here?', 'Who puts more into this?', 'What should I write back?'] as const;
/** A config, a log or a piece of code with keys in it (lib/keysin). */
export const SECRET_QUESTIONS = ['What do I change first?', 'What could somebody do with these?', 'What else is wrong in this file?'] as const;
/** An email somebody got. */
export const MAIL_QUESTIONS = ['Is this a scam?', 'What do they want from me?', 'How do I answer this?'] as const;
/** Every talk that is kept in this browser. */
export const TALK_QUESTIONS = ['What was I told to do next?', 'What was I told about money?', 'What do I keep asking about?'] as const;
/** About a talk somebody had with another AI, and brought along (lib/history). */
export const PAST_QUESTIONS = ['Where did we leave off?', 'What would you have told me?', 'What did I decide in the end?'] as const;
/** The page somebody was reading: a letter, a thread, a result. */
export const PAGE_QUESTIONS = ['What matters most here?', 'What should worry me?', 'How do I answer this?'];
