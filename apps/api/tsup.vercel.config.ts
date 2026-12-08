import { defineConfig } from 'tsup';

// Bundles the app into one ESM file for Vercel. Vercel's per-file TypeScript compile keeps the
// extensionless imports and the TypeScript-only @copilot/shared package, which Node cannot load.
export default defineConfig({
  entry: { handler: 'src/handler.ts' },
  format: ['esm'],
  target: 'node22',
  platform: 'node',
  outDir: 'dist-vercel',
  clean: true,
  noExternal: ['@copilot/shared'],
});
