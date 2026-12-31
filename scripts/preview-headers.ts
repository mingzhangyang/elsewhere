import { readFileSync } from 'node:fs';

/** The headers `public/_headers` gives every path: its `/*` block. */
export function sharedHeaders(): Record<string, string> {
  const lines = readFileSync(new URL('../public/_headers', import.meta.url), 'utf8').split(/\r?\n/);
  const start = lines.indexOf('/*') + 1;
  const end = lines.findIndex((line, i) => i >= start && !/^\s+\S/.test(line));
  const headers = lines.slice(start, end).map((line) => {
    const [name, ...value] = line.trim().split(': ');
    return [name, value.join(': ')];
  });
  if (!start || !headers.length) throw new Error('public/_headers has no /* block');
  return Object.fromEntries(headers);
}
