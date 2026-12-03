import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { build } from 'vite';
import react from '@vitejs/plugin-react';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const outDir = path.resolve(rootDir, 'dist');
const cryptoDir = path.resolve(rootDir, '../../frontend/src/lib/crypto');
const typesDir = path.resolve(rootDir, '../../frontend/src/types');

async function buildExtension() {
  fs.rmSync(outDir, { recursive: true, force: true });

  // Build 1: Popup, Options, and ES-module Service Worker (background.js) + public/ assets
  await build({
    configFile: false,
    root: rootDir,
    publicDir: path.resolve(rootDir, 'public'),
    plugins: [react()],
    resolve: {
      alias: {
        '@crypto': cryptoDir,
        '@vaultify-types': typesDir,
      },
    },
    build: {
      outDir,
      emptyOutDir: true,
      sourcemap: false,
      minify: 'esbuild',
      rollupOptions: {
        input: {
          popup: path.resolve(rootDir, 'src/popup/index.html'),
          options: path.resolve(rootDir, 'src/options/index.html'),
          background: path.resolve(rootDir, 'src/background/index.ts'),
        },
        output: {
          entryFileNames: (chunkInfo) =>
            chunkInfo.name === 'background' ? 'background.js' : 'assets/[name]-[hash].js',
          chunkFileNames: 'assets/[name]-[hash].js',
          assetFileNames: 'assets/[name]-[hash].[ext]',
        },
      },
    },
  });

  // Build 2: Isolated-world Content Script bundled cleanly as a standalone IIFE (no ES imports)
  await build({
    configFile: false,
    root: rootDir,
    publicDir: false,
    resolve: {
      alias: {
        '@crypto': cryptoDir,
        '@vaultify-types': typesDir,
      },
    },
    build: {
      outDir,
      emptyOutDir: false,
      sourcemap: false,
      minify: 'esbuild',
      lib: {
        entry: path.resolve(rootDir, 'src/content/index.ts'),
        name: 'VaultifyContentScript',
        formats: ['iife'],
        fileName: () => 'content.js',
      },
    },
  });

  console.log('✓ Vaultify MV3 extension bundle built at:', outDir);
}

buildExtension().catch((err) => {
  console.error('Extension build failed:', err);
  process.exit(1);
});

