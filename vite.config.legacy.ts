import react from '@vitejs/plugin-react';
import path from 'path';
import { defineConfig } from 'vite';

// Electron 22 embeds Chromium 108, the last Chromium line used by Electron for Windows 7.
export default defineConfig(() => ({
  plugins: [react()],
  build: { target: 'chrome108' },
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, '.'),
    },
  },
  server: {
    hmr: process.env.DISABLE_HMR !== 'true',
    watch: process.env.DISABLE_HMR === 'true' ? null : {},
  },
}));
