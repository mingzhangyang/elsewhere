import { ensureTemporal } from '@orangely/sky-engine/internal/domain/temporal';
import { readFile } from 'node:fs/promises';
import { loadStarCatalog } from '@orangely/sky-engine/internal/domain/stars';
import { decodeStarColumns } from '@orangely/sky-engine/internal/domain/starCatalogEncoding';
import { loadNamespace, setLanguage } from '../src/i18n';

// The app loads core language at startup and feature namespaces on demand. Tests preload the
// namespaces after startup so isolated component suites can render synchronously; dedicated
// namespace tests and the build budget check verify true on-demand production loading.
await Promise.all([
  ensureTemporal(),
  loadStarCatalog(async () => decodeStarColumns(JSON.parse(await readFile('src/data/stars.json', 'utf8')))),
  setLanguage('en'),
]);
await Promise.all([loadNamespace('creator'), loadNamespace('moment')]);
