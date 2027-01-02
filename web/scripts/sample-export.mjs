// Turns sample-export.txt into the file ChatGPT would hand its owner, for whoever wants to see /history work before asking for
// their own. Nobody in it exists. Run: node scripts/sample-export.mjs
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
const here = (p) => new URL(p, import.meta.url), id = (s) => createHash('sha256').update(s).digest('hex').replace(/^(.{8})(.{4})(.{4})(.{4})(.{12}).*$/, '$1-$2-$3-$4-$5');
const talks = readFileSync(here('sample-export.txt'), 'utf8').trim().split(/\n(?=\d{4}-\d\d-\d\d )/).map((t) => {
  const [head, ...said] = t.split('\n'), [, day, time, title] = head.match(/^(\S+) (\S+) \| (.*)$/), start = Date.parse(`${day}T${time}:00Z`) / 1000;
  const me = id(head), mapping = { [me]: { id: me, message: null, parent: null, children: [] } };
  let at = start, last = me;
  said.forEach((line, i) => {
    const mine = line.startsWith('> '), text = line.slice(2), now = id(`${head} ${i}`);
    at += i ? (mine ? 40 + text.length * 0.5 : 6) : 2;
    mapping[last].children.push(now);
    mapping[now] = { id: now, parent: last, children: [], message: { id: now, author: { role: mine ? 'user' : 'assistant', name: null, metadata: {} }, create_time: Math.round(at * 10) / 10, content: { content_type: 'text', parts: [text] }, recipient: 'all', metadata: {} } };
    last = now;
  });
  return { title, create_time: start, update_time: Math.round(at), mapping, current_node: last, conversation_id: me };
}).reverse();
writeFileSync(here('../public/samples/chatgpt-export.json'), JSON.stringify(talks));
console.log(talks.length, 'talks');
