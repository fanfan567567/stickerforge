import { defineConfig } from 'vite';
import { resolve } from 'path';
import { builtinModules } from 'module';

export default defineConfig(({ mode }) => ({
  resolve: {
    alias: {
      '@shared': resolve(__dirname, 'src/shared'),
    },
    conditions: ['node'],
  },
  build: {
    outDir: 'dist/main',
    ssr: true,
    target: 'node18',
    rollupOptions: {
      input: resolve(__dirname, 'src/main/index.ts'),
      output: {
        format: 'cjs',
        entryFileNames: 'index.js',
        inlineDynamicImports: true,
      },
      external: ['electron', 'sql.js', 'sharp', 'xxhash-wasm', ...builtinModules, ...builtinModules.map(m => `node:${m}`)],
    },
    minify: false,
    sourcemap: true,
    emptyDirOnBuild: true,
  },
}));
