import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';

const imports = (dir: string) =>
  readdirSync(join('src', dir)).flatMap((file) =>
    [...readFileSync(join('src', dir, file), 'utf8').matchAll(/from '([^']+)'/g)].map((m) => ({
      file: `${dir}/${file}`,
      spec: m[1],
    })),
  );

// The domain must run anywhere (tests in plain Node, a future worker or native shell): it may use
// its own modules, shared types, data and pure libraries, never the app, network or renderer.
it('keeps domain calculations free of app, network and renderer code', () => {
  const outward = imports('domain').filter(({ spec }) =>
    /^\.\.\/(lib|services|renderer|components|hooks|dev)\b/.test(spec),
  );
  expect(outward).toEqual([]);
});

// The app names the Sky Engine as a package. `/internal/` marks each use of a module the package does
// not promise to keep, and a file that only forwards one would hide it again.
it('reaches the Sky Engine by package name, without forwarding files', () => {
  const files = readdirSync('src', { recursive: true, encoding: 'utf8' }).filter((f) => /\.tsx?$/.test(f));
  const sources = files.map((file) => ({ file, text: readFileSync(join('src', file), 'utf8') }));
  expect(sources.some(({ text }) => text.includes("'@orangely/sky-engine/internal/"))).toBe(true);
  expect(sources.filter(({ text }) => text.includes('packages/sky-engine')).map(({ file }) => file)).toEqual(
    [],
  );
  const forwards = /^export \* from '@orangely\/sky-engine[^']*';$/;
  expect(sources.filter(({ text }) => forwards.test(text.trim())).map(({ file }) => file)).toEqual([]);
});

it('keeps network clients out of the renderer and domain', () => {
  for (const dir of ['domain', 'renderer'])
    expect(imports(dir).filter(({ spec }) => spec.includes('services/'))).toEqual([]);
});
