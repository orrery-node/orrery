import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { after, describe, it } from 'node:test';
import ts from 'typescript';
import * as embed from '../src/embed.ts';

// The types that go out with the package are written by hand. The compiler holds them against the code here, and a program
// like the ones in the docs is checked against them.
const NODE = fileURLToPath(new URL('..', import.meta.url)), here = mkdtempSync(join(tmpdir(), 'orrery-types-'));
after(() => rmSync(here, { recursive: true, force: true }));
const check = (name: string, code: string) => {
  const at = join(here, name);
  writeFileSync(at, code);
  const o: ts.CompilerOptions = { strict: true, noEmit: true, target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler, allowImportingTsExtensions: true, skipLibCheck: true, esModuleInterop: true, types: ['node'], typeRoots: [join(NODE, 'node_modules/@types')], paths: { 'orrery-node': [join(NODE, 'types/embed.d.ts')] } };
  return ts.getPreEmitDiagnostics(ts.createProgram([at], o)).map((d) => ts.flattenDiagnosticMessageText(d.messageText, '\n'));
};

describe('the types a TypeScript program gets with the package', () => {
  it('are the ones the code has', () => {
    const said = readFileSync(join(NODE, 'types/embed.d.ts'), 'utf8'), named = [...said.matchAll(/^export function (\w+)/gm)].map((m) => m[1]).sort();
    // appHolderOf is the arithmetic behind router.holder(), for this package's own tests.
    assert.deepEqual(named, Object.keys(embed).filter((k) => k !== 'appHolderOf').sort());
    const types = [...said.matchAll(/^export type (\w+)/gm)].map((m) => m[1]);
    const q = JSON.stringify, both = `import * as code from ${q(join(NODE, 'src/embed.ts'))};\nimport * as said from 'orrery-node';\nexport const same: typeof said = code;\n`;
    const each = types.map((t) => `export type ${t}_ = [code.${t} extends said.${t} ? true : ['the code has more in', '${t}'], said.${t} extends ${t === 'EmbeddedRouter' ? "Omit<code.EmbeddedRouter, 'router'>" : `code.${t}`} ? true : ['they say more in', '${t}']];\nexport const ${t}: ${t}_ = [true, true];\n`).join('');
    assert.deepEqual(check('same.ts', both + each), []);
  });

  it('let a program say what the docs say, and stop it where the code would', () => {
    const program = `import { sealed, sealedFetch, startRouter, type SealedFetchOptions } from 'orrery-node';
type Sdk = { apiKey: string; fetch?: (input: string | URL | Request, init?: RequestInit) => Promise<Response> };
const wallet = { publicKey: { toBase58: () => '' }, secretKey: new Uint8Array(64) };
const o: SealedFetchOptions = { model: 'auto', pay: wallet, perDay: 1, holder: 'holds-orb.json', passes: 'passes.json' };
export const sdk: Sdk = { apiKey: 'none', fetch: sealedFetch('desk.example.com', o) };
class Client { constructor(readonly o: Sdk = { apiKey: '' }) {} }
export const clients = [new Client(sealed('desk.example.com')), new Client(sealed('desk.example.com', o)), new Client({ ...sealed('desk.example.com') })];
export const router = startRouter({ wallet, home: 'here', rpc: 'https://rpc.example', route: 'price' }).then((r) => r.url.toUpperCase());
`;
    assert.deepEqual(check('program.ts', program), []);
    const wrong = check('wrong.ts', `${program}sealedFetch('desk.example.com', { modell: 'auto' });\nstartRouter({ wallet, home: 'here' });\n`);
    assert.equal(wrong.length, 2);
    assert.match(wrong.join('\n'), /modell[\s\S]*rpc/);
  });
});
