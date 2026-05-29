import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'url';

// __dirname is undefined in ESM context — derive the path from import.meta.url
export default defineConfig({
  test: {
    environment: 'node',
  },
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
});
