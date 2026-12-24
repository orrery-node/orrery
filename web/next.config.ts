import type { NextConfig } from 'next';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const config: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  devIndicators: false,
  agentRules: false,
  turbopack: { root: dirname(fileURLToPath(import.meta.url)) },
  serverExternalPackages: ['orrery-node', '@solana/web3.js'],
  // The files a person runs are shown when they are opened, not saved, so they can be read first.
  headers: async () => ['/join.sh', '/join.ps1', '/ask.py'].map((source) => ({ source, headers: [{ key: 'Content-Type', value: 'text/plain; charset=utf-8' }, { key: 'Cache-Control', value: 'no-cache' }] })),
};

export default config;
