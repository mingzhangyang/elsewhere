import { readFile } from 'node:fs/promises';
import { createServer } from 'vite';
const server = await createServer({
  server: { middlewareMode: true },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true },
});
try {
  await (await server.ssrLoadModule('/packages/sky-engine/src/domain/temporal.ts')).ensureTemporal();
  const { decodeStarColumns } = await server.ssrLoadModule(
    '/packages/sky-engine/src/domain/starCatalogEncoding.ts',
  );
  await (
    await server.ssrLoadModule('/packages/sky-engine/src/domain/stars.ts')
  ).loadStarCatalog(async () => decodeStarColumns(JSON.parse(await readFile('src/data/stars.json', 'utf8'))));
  const { calculateSky, calculateDailyEvents } = await server.ssrLoadModule(
    '/packages/sky-engine/src/domain/astronomy.ts',
  );
  const { PRESETS } = await server.ssrLoadModule('/src/lib/locations.ts');
  const date = new Date('2026-11-24T02:00Z'),
    events = calculateDailyEvents(PRESETS[0], date),
    samples = [];
  for (let i = 0; i < 110; i++) {
    const start = performance.now();
    calculateSky(PRESETS[0], new Date(+date + i * 60000), events);
    if (i >= 10) samples.push(performance.now() - start);
  }
  samples.sort((a, b) => a - b);
  console.log(
    JSON.stringify({
      runtime: process.version,
      stars: 5070,
      samples: samples.length,
      medianMs: samples[50],
      p95Ms: samples[95],
    }),
  );
} finally {
  await server.close();
}
