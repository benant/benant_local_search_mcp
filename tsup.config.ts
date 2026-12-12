import { defineConfig } from 'tsup';

export default defineConfig({
  entry: { app: 'src/index.ts' },
  format: ['cjs'],
  outDir: 'dist',
  bundle: true,
  target: 'node20',
  splitting: false,
  shims: true,
  noExternal: [
    '@modelcontextprotocol/sdk',
    '@mozilla/readability',
    'express',
    'open',
    'turndown',
    'zod',
  ],
  external: ['playwright-core', 'xhr-sync-worker.js'],
  outExtension: () => ({ js: '.cjs' }),
  clean: true,
  sourcemap: false,
  // inline dashboard html? handled in code via fs read; build-release copies
});
