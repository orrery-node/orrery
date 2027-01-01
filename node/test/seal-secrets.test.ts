import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { test } from 'node:test';
import { credentialIn, refusedForLine, sealedForLine, PATTERNS, READ_AT_MOST } from '../src/router/secrets.ts';

// Each sample is put together here, so the file itself holds no string a secret scanner takes for a real key.
const join = (...parts: string[]) => parts.join('');
const SAMPLES: Record<string, string> = {
  'private-key': join('-----BEGIN ', 'OPENSSH PRIVATE KEY-----\nb3BlbnNzaC1rZXktdjEAAAAA\n-----END OPENSSH PRIVATE KEY-----'),
  'anthropic-key': join('sk-', 'ant-api03-', 'Zq8x'.repeat(10)),
  'openai-key': join('sk-', 'proj-', 'a1B2c3D4'.repeat(6)),
  'aws-key': join('AK', 'IA', 'Q7X2M4N8P0R5T6W3'),
  'github-token': join('gh', 'p_', 'aB3'.repeat(13)),
  'slack-token': join('xo', 'xb-', '2901-4471-', 'kQ8s'.repeat(5)),
  'stripe-key': join('sk', '_live_', 'Tz7'.repeat(9)),
  'google-key': join('AI', 'za', 'Sy', 'B'.repeat(10), 'x9_-'.repeat(5), 'q3m'),
  'huggingface-token': join('hf', '_', 'Pw4'.repeat(12)),
  'solana-keypair': `[${Array.from({ length: 64 }, (_, i) => (i * 37) % 256).join(',')}]`,  // The example the standard prints for a phrase, and a key made here that was never on any chain.
  'wallet-phrase': 'legal winner thank year wave sausage worth useful legal winner thank yellow',
  'wallet-key': (() => {
    const { privateKey, publicKey } = generateKeyPairSync('ed25519'), b58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
    const whole = Buffer.concat([privateKey.export({ format: 'der', type: 'pkcs8' }).subarray(-32), publicKey.export({ format: 'der', type: 'spki' }).subarray(-32)]);
    let s = '';
    for (let n = BigInt(`0x${whole.toString('hex')}`); n; n /= 58n) s = b58[Number(n % 58n)] + s;
    return '1'.repeat(whole.findIndex((x) => x > 0)) + s;
  })(),
};

test('each kind of credential is found in a message, and named by kind', () => {
  assert.deepEqual(Object.keys(SAMPLES).sort(), PATTERNS.map((p) => p.id).sort());
  for (const [id, value] of Object.entries(SAMPLES)) {
    const body = { model: 'llama-3.3-70b', messages: [{ role: 'user', content: `here is the config, can you check it?\n${value}\nthanks` }] };
    const c = credentialIn(body);
    assert.equal(c?.id, id, `${id} was taken for ${c?.id ?? 'nothing'}`);
    assert.ok(c!.name.length > 0);
  }
});

test('a credential is found wherever the request carries text: a system prompt, a text part, a tool call, a tool result, embedding input', () => {
  const key = SAMPLES['anthropic-key'];
  const bodies: unknown[] = [
    { system: `You may use ${key} to call the API.`, messages: [{ role: 'user', content: 'go' }] },
    { messages: [{ role: 'user', content: [{ type: 'text', text: 'read this' }, { type: 'text', text: key }] }] },
    { messages: [{ role: 'assistant', tool_calls: [{ id: 't1', type: 'function', function: { name: 'set_env', arguments: JSON.stringify({ ANTHROPIC_API_KEY: key }) } }] }] },
    { messages: [{ role: 'tool', tool_call_id: 't1', content: `cat .env\nANTHROPIC_API_KEY=${key}` }] },
    { model: 'bge-m3', input: ['a note', `key ${key}`] },
  ];
  for (const b of bodies) assert.equal(credentialIn(b)?.id, 'anthropic-key');
});

test('Anthropic keys are named as Anthropic keys, not taken for OpenAI ones that start the same way', () => {
  assert.equal(credentialIn({ messages: [{ role: 'user', content: SAMPLES['anthropic-key'] }] })?.id, 'anthropic-key');
});

test('text that only looks a little like a key is left alone', () => {
  const plain = [
    'Say hello.',
    'Use sk-learn, I mean scikit-learn, for the regression, and the task-runner-for-long-hyphenated-names-only.',
    'the sk-this-is-a-long-placeholder-without-any-digits-at-all value goes here',
    'AKIA is a prefix for AWS keys; akiaq7x2m4n8p0r5t6w3 in lower case is not one.',
    'ghp_ is how GitHub personal tokens start.',
    'xoxb-tokens are for Slack bots.',
    'a list of small numbers: [1, 2, 3, 4, 5]',
    `${Array.from({ length: 64 }, (_, i) => i * 10).join(', ')} is a list of 64 numbers, some above 255, not in brackets`,
    `[${Array.from({ length: 64 }, (_, i) => i * 10).join(',')}]`,
    '-----BEGIN PUBLIC KEY-----\nMFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAE\n-----END PUBLIC KEY-----',
  ];
  for (const t of plain) assert.equal(credentialIn({ messages: [{ role: 'user', content: t }] }), null, t);
  assert.equal(credentialIn({ model: 'x', max_tokens: 32, temperature: 0.2, stream: true }), null);
  assert.equal(credentialIn(null), null);
  assert.equal(credentialIn('just a string body'), null);
});

test('image and audio data is skipped, so long base64 cannot look like a key by chance', () => {
  const b64 = Buffer.from(SAMPLES['aws-key'].repeat(50)).toString('base64');
  const lookalike = ` ${SAMPLES['google-key']} `;
  const bodies: unknown[] = [
    { messages: [{ role: 'user', content: [{ type: 'image_url', image_url: { url: `data:image/png;base64,${lookalike}${b64}` } }] }] },
    { messages: [{ role: 'user', content: [{ type: 'image', source: { type: 'base64', media_type: 'image/png', data: lookalike } }] }] },
    { messages: [{ role: 'user', content: [{ type: 'input_audio', input_audio: { data: lookalike, format: 'wav' } }] }] },
  ];
  for (const b of bodies) assert.equal(credentialIn(b), null);
  assert.equal(credentialIn({ messages: [{ role: 'user', content: [{ type: 'text', text: lookalike }, { type: 'image', source: { type: 'base64', data: b64 } }] }] })?.id, 'google-key');
});

test('a request is read up to READ_AT_MOST characters of text, and no further', () => {
  const pad = 'x '.repeat(READ_AT_MOST / 2);
  assert.equal(credentialIn({ messages: [{ role: 'user', content: pad }, { role: 'user', content: SAMPLES['aws-key'] }] }), null);
  assert.equal(credentialIn({ messages: [{ role: 'user', content: SAMPLES['aws-key'] }, { role: 'user', content: pad }] })?.id, 'aws-key');
});

test('the log line and the refusal name the kind and never the value', () => {
  for (const [id, value] of Object.entries(SAMPLES)) {
    const c = credentialIn({ messages: [{ role: 'user', content: value }] })!;
    assert.equal(c.id, id);
    for (const line of [sealedForLine(c, 'llama-3.3-70b'), refusedForLine(c, 'deepseek-v3')]) {
      assert.ok(line.includes(c.name), line);
      assert.ok(!line.includes(value) && !line.includes(value.slice(4, 20)), `${id}: ${line}`);
    }
  }
  assert.match(refusedForLine({ id: 'aws-key', name: 'an AWS access key' }, 'deepseek-v3'), /^no provider with a verified enclave serves deepseek-v3, and the request carries what looks like an AWS access key: .* so nothing was sent$/);
});
