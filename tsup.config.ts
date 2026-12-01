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
    'jsdom',
    'open',
    'turndown',
    'zod',
  ],
  external: ['playwright-core'],
  outExtension: () => ({ js: '.cjs' }),
  clean: true,
  sourcemap: false,
  // inline dashboard html? handled in code via fs read; build-release copies
});
