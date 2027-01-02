import type { NextConfig } from 'next';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { onlyHere } from './src/lib/onlyhere.ts';

const dev = process.env.NODE_ENV === 'development';

const config: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  devIndicators: false,
  agentRules: false,
  turbopack: { root: dirname(fileURLToPath(import.meta.url)) },
  serverExternalPackages: ['orrery-node', '@solana/web3.js'],
  // A browser may load a page of ours from here and send from it to here, and to no other address.
  // Only the question box is made to stand on somebody else's page. No other page of this site may be put in a frame there.
  // An app on another website imports /app.js, which imports /ask.js.
  // The files a person runs are shown when they are opened, not saved, so they can be read first.
  headers: async () => [{ source: '/((?!embed/box$).*)', headers: [{ key: 'Content-Security-Policy', value: onlyHere({ dev }) }] }, { source: '/embed/box', headers: [{ key: 'Content-Security-Policy', value: onlyHere({ dev, framed: true }) }] }, ...['/join.sh', '/join.ps1', '/ask.py'].map((source) => ({ source, headers: [{ key: 'Content-Type', value: 'text/plain; charset=utf-8' }, { key: 'Cache-Control', value: 'no-cache' }] })), ...['/app.js', '/ask.js'].map((source) => ({ source, headers: [{ key: 'Access-Control-Allow-Origin', value: '*' }, { key: 'Cache-Control', value: 'no-cache' }] }))],
};

export default config;
