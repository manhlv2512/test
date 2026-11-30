import { build } from 'esbuild';

await build({
  entryPoints: ['src/index.js'],
  outfile: 'dist/server.js',
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node20',
  // Bundle runtime dependencies để container chỉ cần image Node có sẵn.
  // Hai package native này là optional accelerator của ws.
  external: ['bufferutil', 'utf-8-validate'],
  sourcemap: true,
  sourcesContent: false,
  minify: false,
  legalComments: 'none',
  logLevel: 'info',
});
