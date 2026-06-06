import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwind from '@tailwindcss/vite';
import path from 'node:path';

// Renderer-only Vite config used by `npm run dev:web` and Playwright E2E.
export default defineConfig({
  root: 'src/renderer',
  server: { port: 5173, strictPort: true, host: '127.0.0.1', open: false },
  resolve: {
    alias: {
      '@shared': path.resolve(__dirname, 'src/shared'),
      '@orchestration': path.resolve(__dirname, 'src/orchestration'),
      '@visualization': path.resolve(__dirname, 'src/visualization'),
      '@configuration': path.resolve(__dirname, 'src/configuration'),
      '@message-bus': path.resolve(__dirname, 'src/message-bus'),
      '@adapters': path.resolve(__dirname, 'src/adapters'),
      '@skills': path.resolve(__dirname, 'src/skills'),
    },
  },
  plugins: [react(), tailwind()],
  optimizeDeps: {
    exclude: ['electron'],
  },
});
