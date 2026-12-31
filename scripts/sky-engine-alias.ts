import { fileURLToPath } from 'node:url';

const source = fileURLToPath(new URL('../packages/sky-engine/src', import.meta.url)).replaceAll('\\', '/');

/**
 * The Sky Engine by its package name, for Vite and Vitest; tsconfig.json `paths` says the same to
 * TypeScript and Playwright. The bare name is the public API, as a host sees it. `/internal/` reaches
 * single source modules: only this repository can, and the package makes no promise about them.
 */
export const skyEngineAlias = [
  { find: /^@orangely\/sky-engine$/, replacement: `${source}/index.ts` },
  { find: /^@orangely\/sky-engine\/internal\//, replacement: `${source}/` },
];
