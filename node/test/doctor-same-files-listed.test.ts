import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { SAME_FILES_UNLISTED, sameFilesListNote } from '../src/doctor.ts';

const GPT = '1db62946e6b45b09c6a42fc9bdea93b341f07f43ad90fb8eeb348b1e100c3262';
const OTHER = '9f3c00aa0000000000000000000000000000000000000000000000000000e1a2';
const iron = { address: 'Iron1111', name: 'Ironbridge Compute', filesRoots: [{ model: 'gpt-oss-120b', root: GPT }] };
const vault = { address: 'Vault222', name: 'Vault Nine', filesRoots: [{ model: 'gpt-oss-120b', root: GPT }] };
const lone = { address: 'Lone3333', name: 'Lone', filesRoots: [{ model: 'gpt-oss-120b', root: OTHER }] };

describe('orrery doctor on a router whose /v1/models lists no :root- names', () => {
  it('says so under the same files lines, and that --weights-models lists them', () => {
    assert.equal(SAME_FILES_UNLISTED, 'this router lists none of these :root- names in /v1/models; started with --weights-models it lists them for chat models, where agents pick a model');
    assert.equal(sameFilesListNote({ providers: [iron, vault] }), SAME_FILES_UNLISTED);
  });

  it('says nothing on a router started with --weights-models, or where no two nodes state one files root', () => {
    assert.equal(sameFilesListNote({ weightsModels: true, providers: [iron, vault] }), '');
    assert.equal(sameFilesListNote({ providers: [iron, lone] }), '');
    assert.equal(sameFilesListNote(null), '');
  });

  it('puts it after the same files lines, from the router status, which says weightsModels when the flag is on', () => {
    const doc = readFileSync(new URL('../src/doctor.ts', import.meta.url), 'utf8');
    const lines = doc.indexOf("for (const l of sameFilesLines(status?.providers as Parameters<typeof sameFilesLines>[0])) out.push({ ok: null, what: '  same files', detail: l });");
    const note = doc.indexOf("if (listNote) out.push({ ok: null, what: '  same files', detail: listNote });");
    assert.ok(lines > 0 && note > lines);
    const server = readFileSync(new URL('../src/router/server.ts', import.meta.url), 'utf8');
    assert.match(server, /send\(res, 200, \{ version: PACKAGE_VERSION, \.\.\.\(this\.o\.weightsModels \? \{ weightsModels: true \} : \{\}\),/);
  });
});
