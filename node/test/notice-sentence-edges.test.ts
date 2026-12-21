import { test } from 'node:test';
import assert from 'node:assert/strict';
import { noticeSentence } from '../src/provider/payouts.ts';

const NOW = Date.parse('2026-12-21T06:00:00Z');
const H = 3_600_000;

test('a notice two days old or more is counted in days, and up to then in hours', () => {
  assert.equal(noticeSentence('hooks.slack.com', { at: NOW - 47 * H, what: 'payout', status: 200 }, NOW), 'to hooks.slack.com; the last, a payout 47 h ago, got through (HTTP 200)');
  assert.equal(noticeSentence('hooks.slack.com', { at: NOW - 48 * H, what: 'payout', status: 200 }, NOW), 'to hooks.slack.com; the last, a payout 2 days ago, got through (HTTP 200)');
  assert.equal(noticeSentence('hooks.slack.com', { at: NOW - 9 * 24 * H, what: 'books', status: 200 }, NOW), 'to hooks.slack.com; the last, the day’s books 9 days ago, got through (HTTP 200)');
});

test('any 2xx got through, anything else was refused, and a clock behind the notice says 0 s rather than a negative time', () => {
  const said = (status: number | null, at = NOW - 60_000) => noticeSentence('discord.com', { at, what: 'payout', status }, NOW);
  assert.equal(said(204), 'to discord.com; the last, a payout 1 min ago, got through (HTTP 204)');
  assert.equal(said(299), 'to discord.com; the last, a payout 1 min ago, got through (HTTP 299)');
  assert.equal(said(300), 'to discord.com; the last, a payout 1 min ago, was refused (HTTP 300); check the webhook address');
  assert.equal(said(302), 'to discord.com; the last, a payout 1 min ago, was refused (HTTP 302); check the webhook address');
  assert.equal(said(199), 'to discord.com; the last, a payout 1 min ago, was refused (HTTP 199); check the webhook address');
  assert.equal(said(200, NOW + 5_000), 'to discord.com; the last, a payout 0 s ago, got through (HTTP 200)');
});
