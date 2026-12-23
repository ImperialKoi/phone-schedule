import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  // The web app's import alias.
  resolve: { alias: { '@': fileURLToPath(new URL('./apps/web', import.meta.url)) } },
  test: {
    include: ['packages/**/*.test.ts', 'scripts/**/*.test.ts', 'apps/web/lib/**/*.test.ts'],
  },
});
