import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { sharedHeaders } from '../scripts/preview-headers';

it('lets the app reach exactly the hosts its services use', () => {
  const services = readdirSync('src/services').map((file) =>
    readFileSync(join('src/services', file), 'utf8'),
  );
  const hosts = new Set(services.flatMap((text) => text.match(/https:\/\/[\w.-]+/g) ?? []));
  expect(hosts.size).toBeGreaterThan(0);
  const policy = sharedHeaders()['Content-Security-Policy'].split('; ');
  const connect = policy
    .find((directive) => directive.startsWith('connect-src '))!
    .split(' ')
    .slice(1);
  expect(connect.sort()).toEqual(["'self'", ...hosts].sort());
});

it('runs no script from elsewhere but the visit statistics of Cloudflare', () => {
  const policy = sharedHeaders()['Content-Security-Policy'].split('; ');
  const scripts = policy.find((directive) => directive.startsWith('script-src '));
  expect(scripts).toBe("script-src 'self' 'unsafe-inline' https://static.cloudflareinsights.com");
});

it('stays within the limits of a Cloudflare header file', () => {
  const lines = readFileSync('public/_headers', 'utf8').split(/\r?\n/);
  expect(Math.max(...lines.map((line) => line.length))).toBeLessThanOrEqual(2000);
  // Two matching rules that set one header are joined with a comma, which breaks these.
  for (const name of Object.keys(sharedHeaders())) {
    expect(lines.filter((line) => line.trim().startsWith(`${name}:`))).toHaveLength(1);
  }
});
