import { defineConfig } from 'vitest/config';
import path from 'node:path';

export default defineConfig({
  test: {
    globals: true,
    environment: 'jsdom',
    include: ['src/**/*.{test,spec}.{ts,tsx}'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html']
    }
  },
  resolve: {
    alias: {
      '@shared': path.resolve(__dirname, 'src/shared'),
      '@orchestration': path.resolve(__dirname, 'src/orchestration'),
      '@visualization': path.resolve(__dirname, 'src/visualization'),
      '@configuration': path.resolve(__dirname, 'src/configuration'),
      '@message-bus': path.resolve(__dirname, 'src/message-bus'),
      '@adapters': path.resolve(__dirname, 'src/adapters'),
      '@skills': path.resolve(__dirname, 'src/skills')
    }
  }
});
