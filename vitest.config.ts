import { defineConfig } from 'vitest/config';

// Unit tests for pure logic. Firestore rules tests live in tests/rules and run
// against the emulator via `npm run test:rules` (see vitest.rules.config.ts).
export default defineConfig({
  test: {
    include: ['src/**/*.test.ts', 'supabase/functions/**/*.test.ts'],
    environment: 'node',
  },
});
