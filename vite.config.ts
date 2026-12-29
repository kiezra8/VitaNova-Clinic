import { defineConfig, Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

// Offline first: write the list of every built file into dist/sw.js, so the
// service worker saves the whole app on the phone the first time it opens.
const offlinePrecache = (): Plugin => {
  let files: string[] = [];
  return {
    name: 'wonahealth-offline-precache',
    apply: 'build',
    generateBundle(_options, bundle) {
      files = Object.keys(bundle).filter((f) => !f.endsWith('.map') && f !== 'index.html');
    },
    closeBundle() {
      const swPath = resolve(__dirname, 'dist/sw.js');
      if (!existsSync(swPath)) return;
      const urls = files.map((f) => '/' + f).sort();
      const buildId = createHash('sha256')
        .update(urls.join('\n') + readFileSync(resolve(__dirname, 'dist/index.html'), 'utf8'))
        .digest('hex')
        .slice(0, 12);
      const sw = readFileSync(swPath, 'utf8')
        .replace("'__BUILD_ID__'", JSON.stringify(buildId))
        .replace('/*__PRECACHE__*/', urls.map((u) => JSON.stringify(u)).join(','));
      writeFileSync(swPath, sw);
    }
  };
};

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react(), offlinePrecache()],
  server: {
    port: 5173,
    host: true,
    proxy: {
      '/api': {
        target: 'http://localhost:3001',
        changeOrigin: true,
      },
    },
  },
  build: {
    target: 'esnext',
    outDir: 'dist',
  }
});
