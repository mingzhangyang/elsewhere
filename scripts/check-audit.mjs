import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const reject = (reason) => ({ ok: false, reason });

export function checkAuditReport(report) {
  if (!isObject(report) || report.error || !isObject(report.vulnerabilities)) {
    return reject('npm audit returned an error or an invalid vulnerability report');
  }
  const counts = report.metadata?.vulnerabilities;
  if (
    !isObject(counts) ||
    !Number.isInteger(counts.high) ||
    !Number.isInteger(counts.critical) ||
    counts.high < 0 ||
    counts.critical < 0
  ) {
    return reject('npm audit vulnerability counts are missing or invalid');
  }
  const severe = Object.entries(report.vulnerabilities).filter(
    ([, finding]) => finding?.severity === 'high' || finding?.severity === 'critical',
  );
  if (counts.high + counts.critical !== severe.length) {
    return reject('npm audit vulnerability counts do not match the reported findings');
  }
  if (severe.length === 0) return { ok: true, reason: 'No high or critical findings' };

  const names = severe
    .map(([name]) => name)
    .sort()
    .join(', ');
  return reject(`Found ${severe.length} high or critical vulnerability findings: ${names}`);
}

function main() {
  const command = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const audit = spawnSync(command, ['audit', '--json', '--audit-level=high'], {
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
    shell: process.platform === 'win32',
  });
  if (audit.error) throw audit.error;
  if (audit.signal || (audit.status !== 0 && audit.status !== 1)) {
    console.error('npm audit terminated unexpectedly:', audit.stderr || audit.signal);
    process.exitCode = 1;
    return;
  }
  let report;
  try {
    report = JSON.parse(audit.stdout);
  } catch {
    console.error('npm audit did not return valid JSON:', audit.stderr || audit.stdout);
    process.exitCode = 1;
    return;
  }
  const result = checkAuditReport(report);
  if (!result.ok || audit.status !== 0) {
    console.error(`Security audit blocked: ${result.reason}`);
    if (audit.stderr) console.error(audit.stderr);
    process.exitCode = 1;
    return;
  }
  console.log('Security audit passed:', result.reason);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
