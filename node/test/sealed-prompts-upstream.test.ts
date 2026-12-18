import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { upstreamPlaceLine } from '../src/provider/check.ts';

// A node in an enclave opens each sealed prompt inside it and passes it on to its model server. orrery provider check
// says how far the seal reaches: this machine, a private network, or another machine that reads every prompt.
const at = (baseUrl: string, tee: { mode: string } | null = { mode: 'snp' }) => upstreamPlaceLine({ tee, upstream: { baseUrl } });

describe('provider check: where a node in an enclave sends the prompts it opens', () => {
  it('passes a model server on this machine, by loopback name, address or the host of a container', () => {
    for (const url of ['http://127.0.0.1:8000/v1', 'http://localhost:11434/v1', 'http://[::1]:8000/v1', 'http://host.docker.internal:8000/v1']) {
      const l = at(url);
      assert.equal(l?.ok, true, url);
      assert.equal(l?.what, 'sealed prompts');
      assert.match(l!.detail, /^opened inside the enclave and answered by the model server on this machine/);
    }
  });

  it('notes a model server on a private network: sealed only if it runs in the same confidential VM', () => {
    for (const url of ['http://vllm:8000/v1', 'http://10.0.3.7:8000/v1', 'http://192.168.1.20:8000/v1', 'http://172.20.0.4:8000/v1', 'http://gpu.internal:8000/v1']) {
      const l = at(url);
      assert.equal(l?.ok, null, url);
      assert.match(l!.detail, /stay sealed only if it runs in this same confidential VM/);
    }
  });

  it('fails a model server off this machine, and says what to set', () => {
    for (const url of ['https://gpu.example.net/v1', 'http://203.0.113.7:8000/v1', 'http://172.32.0.1:8000/v1']) {
      const l = at(url);
      assert.equal(l?.ok, false, url);
      assert.match(l!.detail, /off this machine, where routers checked nothing: it reads every prompt sealed to you/);
      assert.match(l!.detail, /point upstream\.baseUrl at it, like http:\/\/127\.0\.0\.1:8000\/v1 for vLLM$/);
    }
  });

  it('says nothing for a node that claims no enclave', () => {
    assert.equal(at('https://gpu.example.net/v1', null), null);
  });
});
