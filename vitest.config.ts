import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { skyEngineAlias } from './scripts/sky-engine-alias';

export default defineConfig({
  plugins: [react()],
  resolve: { alias: skyEngineAlias },
  test: {
    restoreMocks: true,
    clearMocks: true,
    projects: [
      {
        // The Sky Engine package's own tests (npm run sdk:test): package sources only.
        test: {
          name: 'sdk',
          environment: 'node',
          include: ['packages/sky-engine/test/**/*.test.ts'],
          setupFiles: ['packages/sky-engine/test/setup.ts'],
        },
      },
      {
        test: {
          name: 'domain',
          environment: 'node',
          include: ['tests/**/*.test.ts'],
          exclude: ['tests/persistence.test.ts'],
          setupFiles: ['tests/setupRuntime.ts'],
        },
      },
      {
        test: {
          name: 'interface',
          environment: 'jsdom',
          include: ['tests/**/*.test.tsx', 'tests/persistence.test.ts'],
          setupFiles: ['tests/setupRuntime.ts', 'tests/setup.ts'],
        },
      },
    ],
  },
});
