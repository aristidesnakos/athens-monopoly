// Runs the rules-engine tests. The root vite.config.ts only includes tests/unit/**, so until
// its `test.include` gains 'tests/game/**/*.test.ts', run:  npx vitest run -c tests/game/vitest.config.ts
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    root: new URL('../..', import.meta.url).pathname,
    include: ['tests/game/**/*.test.ts'],
    environment: 'node',
    testTimeout: 600_000,
  },
});
