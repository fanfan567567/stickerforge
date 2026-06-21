import { defineConfig } from 'vite';
import { resolve } from 'path';
import { builtinModules } from 'module';

export default defineConfig({
  resolve: {
    alias: {
      '@shared': resolve(__dirname, 'src/shared'),
    },
    conditions: ['node'],
  },
  build: {
    outDir: 'dist/preload',
    ssr: true,
    target: 'node18',
    rollupOptions: {
      input: resolve(__dirname, 'src/preload/index.ts'),
      output: {
        format: 'cjs',
        entryFileNames: 'index.js',
      },
      external: ['electron', ...builtinModules, ...builtinModules.map(m => `node:${m}`)],
    },
    minify: false,
    sourcemap: true,
    emptyDirOnBuild: true,
  },
});
