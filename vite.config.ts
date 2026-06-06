import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import electron from 'vite-plugin-electron';
import renderer from 'vite-plugin-electron-renderer';
import tailwind from '@tailwindcss/vite';
import path from 'node:path';

export default defineConfig({
  root: 'src/renderer',
  build: {
    outDir: '../../dist/renderer',
    emptyOutDir: true
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src/renderer'),
      '@shared': path.resolve(__dirname, 'src/shared'),
      '@orchestration': path.resolve(__dirname, 'src/orchestration'),
      '@visualization': path.resolve(__dirname, 'src/visualization'),
      '@configuration': path.resolve(__dirname, 'src/configuration'),
      '@message-bus': path.resolve(__dirname, 'src/message-bus'),
      '@adapters': path.resolve(__dirname, 'src/adapters'),
      '@skills': path.resolve(__dirname, 'src/skills')
    }
  },
  plugins: [
    react(),
    tailwind(),
    electron([
      {
        entry: path.resolve(__dirname, 'src/main/index.ts'),
        vite: {
          build: {
            outDir: 'dist/main',
            rollupOptions: {
              external: ['electron']
            }
          }
        }
      },
      {
        entry: path.resolve(__dirname, 'src/main/preload.ts'),
        vite: {
          build: {
            outDir: 'dist/main',
            rollupOptions: {
              external: ['electron']
            }
          }
        }
      }
    ]),
    renderer()
  ]
});
