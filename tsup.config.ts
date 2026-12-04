import { defineConfig } from 'tsup'

// Each entry is built on its own: with a shared chunk, `Register` would be re-exported under an
// alias, and module augmentation (`declare module 'lang.js-next'`) cannot reach it
export default defineConfig([
  {
    entry: ['src/index.ts'],
    format: ['esm', 'cjs'],
    dts: true,
    sourcemap: true,
    clean: true,
  },
  {
    entry: ['src/node.ts'],
    format: ['esm', 'cjs'],
    dts: true,
    sourcemap: true,
  },
  {
    entry: { cli: 'src/bin.ts' },
    format: ['cjs'],
    sourcemap: true,
    banner: { js: '#!/usr/bin/env node' },
  },
])
