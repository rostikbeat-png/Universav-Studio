import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  configFile: false,
  logLevel: 'warn',
  plugins: [react()],
  define: { 'process.env.NODE_ENV': '"production"' },
  build: {
    outDir: 'node_modules/.vite-proof',
    emptyOutDir: true,
    lib: {
      entry: 'web/main.tsx',
      formats: ['iife'],
      name: 'studioWeb',
    },
  },
});
