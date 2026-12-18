import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { upstreamPlaceLine as fromCheck } from '../src/provider/check.ts';
import { sealedPathOf, sealedPathStartLine, sealedPathStatusSentence, upstreamPlaceLine } from '../src/provider/sealed-path.ts';

// A node in an enclave says where the prompts it opens go when it starts and in provider status, read the same way as
// provider check: this machine, a private network, or another machine that reads every sealed prompt.
const at = (baseUrl: string, tee: { mode: string } | null = { mode: 'snp' }) => sealedPathOf({ tee, upstream: { baseUrl } });

describe('a node in an enclave says where its sealed prompts go', () => {
  it('reads the model server address the same way provider check does', () => {
    assert.deepEqual(at('http://127.0.0.1:8000/v1'), { ok: true, host: '127.0.0.1' });
    assert.deepEqual(at('http://[::1]:8000/v1'), { ok: true, host: '::1' });
    assert.deepEqual(at('http://10.0.3.7:8000/v1'), { ok: null, host: '10.0.3.7' });
    assert.deepEqual(at('https://GPU.example.net/v1'), { ok: false, host: 'gpu.example.net' });
    assert.equal(at('http://127.0.0.1:8000/v1', null), null);
    assert.equal(at('not a url'), null);
    assert.equal(fromCheck, upstreamPlaceLine);
  });

  it('says it once at start: on this machine, on a private network, or off it', () => {
    assert.equal(sealedPathStartLine(at('http://127.0.0.1:19103/v1')), 'sealed prompts: opened in the enclave and answered by the model server on this machine (127.0.0.1), so none leaves what routers checked');
    assert.match(sealedPathStartLine(at('http://vllm:8000/v1'))!, /^sealed prompts: opened in the enclave, then sent to vllm on a private network; they stay sealed only if that model server runs in this same confidential VM$/);
    assert.match(sealedPathStartLine(at('https://gpu.example.net/v1'))!, /^sealed prompts: opened in the enclave, then sent to gpu\.example\.net, off this machine, where routers checked nothing, so that machine reads every prompt sealed to you/);
    assert.equal(sealedPathStartLine(null), null);
  });

  it('gives provider status one sentence for each, and nothing for a node outside an enclave or an older node', () => {
    assert.equal(sealedPathStatusSentence(at('http://localhost:11434/v1')), 'stay on this machine: the model server at localhost answers them inside what routers checked');
    assert.equal(sealedPathStatusSentence(at('http://192.168.1.20:8000/v1')), 'go to 192.168.1.20 on a private network: sealed only if that model server runs in this confidential VM');
    assert.equal(sealedPathStatusSentence(at('http://203.0.113.7:8000/v1')), 'go to 203.0.113.7, off this machine: it reads every prompt sealed to you');
    assert.equal(sealedPathStatusSentence(undefined), null);
    assert.equal(sealedPathStatusSentence(null), null);
  });
});
