import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    projects: [
      { test: { name: 'public', include: ['tests/**/*.test.ts'] } },
      // Uses the owner's real export. The files exist only on the owner's computer.
      { test: { name: 'private', include: ['private/**/*.test.ts'] } },
    ],
  },
});
