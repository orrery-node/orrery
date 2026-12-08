import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { countHolderCheck, HOLDER_CHECK_APPS_KEPT, holderCheckApps } from '../src/router/holdercheck.ts';
import { holderChecksSentence } from '../src/router/console.ts';

describe('the holder checks apps ask a router for, by app', () => {
  it('counts each answered check under its app, the busiest app first, then by name', () => {
    const byApp = new Map<string, { answered: number; holders: number }>();
    countHolderCheck(byApp, 'notes-app', true);
    countHolderCheck(byApp, 'chat-app', true);
    countHolderCheck(byApp, 'notes-app', false);
    countHolderCheck(byApp, 'games', false);
    assert.deepEqual(holderCheckApps(byApp), [
      { app: 'notes-app', answered: 2, holders: 1 },
      { app: 'chat-app', answered: 1, holders: 1 },
      { app: 'games', answered: 1, holders: 0 },
    ]);
  });

  it('keeps counting the apps it already knows once it counts as many as it keeps, and no new ones', () => {
    const byApp = new Map<string, { answered: number; holders: number }>();
    for (let i = 0; i < HOLDER_CHECK_APPS_KEPT; i++) countHolderCheck(byApp, `app-${i}`, false);
    countHolderCheck(byApp, 'one-too-many', true);
    countHolderCheck(byApp, 'app-0', true);
    assert.equal(byApp.size, HOLDER_CHECK_APPS_KEPT);
    assert.equal(byApp.has('one-too-many'), false);
    assert.deepEqual(byApp.get('app-0'), { answered: 2, holders: 1 });
  });

  it('says it in the router console, three apps by name and how many more', () => {
    assert.equal(holderChecksSentence({}), '');
    assert.equal(holderChecksSentence({ holderChecks: { answered: 6, holders: 3, apps: [{ app: 'notes-app', answered: 5, holders: 2 }, { app: 'chat-app', answered: 1, holders: 1 }] } }),
      'Holder checks from apps since this router started: notes-app 5 (2 holders), chat-app 1 (1 holder).');
    assert.equal(holderChecksSentence({ holderChecks: { answered: 9, holders: 0, apps: ['a', 'b', 'c', 'd', 'e'].map((app) => ({ app, answered: 1, holders: 0 })) } }),
      'Holder checks from apps since this router started: a 1 (0 holders), b 1 (0 holders), c 1 (0 holders) and 2 more apps.');
    assert.equal(holderChecksSentence({ holderChecks: { answered: 2, holders: 1 } }), 'Holder checks from apps since this router started: 2 (1 holder).');
  });

  it('works inlined in the page, on its own', () => {
    const inlined = new Function('s', `return (${holderChecksSentence.toString()})(s);`) as (s: unknown) => string;
    const s = { holderChecks: { answered: 1, holders: 1, apps: [{ app: 'notes-app', answered: 1, holders: 1 }] } };
    assert.equal(inlined(s), holderChecksSentence(s));
  });
});
