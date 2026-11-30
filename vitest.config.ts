import { defineConfig } from 'vitest/config';

// Unit tests for pure logic. Database schema, RLS and PostGIS behaviour are
// covered by pgTAP tests in supabase/tests (`npm run db:test`).
export default defineConfig({
  test: {
    include: ['src/**/*.test.ts', 'scripts/**/*.test.ts', 'supabase/functions/**/*.test.ts'],
    environment: 'node',
  },
});
