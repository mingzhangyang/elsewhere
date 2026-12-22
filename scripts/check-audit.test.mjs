import assert from 'node:assert/strict';
import test from 'node:test';
import { checkAuditReport } from './check-audit.mjs';

const finding = (name, severity = 'high') => ({
  name,
  severity,
  via: [{ name, severity }],
  nodes: [`node_modules/${name}`],
});

test('passes a clean audit with no high or critical findings', () => {
  const clean = {
    metadata: { vulnerabilities: { low: 0, moderate: 0, high: 0, critical: 0 } },
    vulnerabilities: {},
  };
  assert.deepEqual(checkAuditReport(clean), {
    ok: true,
    reason: 'No high or critical findings',
  });
});

test('allows low or moderate findings when high and critical counts are zero', () => {
  const report = {
    metadata: { vulnerabilities: { low: 1, moderate: 1, high: 0, critical: 0 } },
    vulnerabilities: {
      example: finding('example', 'moderate'),
      other: finding('other', 'low'),
    },
  };
  assert.equal(checkAuditReport(report).ok, true);
});

test('rejects any high-severity finding', () => {
  const report = {
    metadata: { vulnerabilities: { low: 0, moderate: 0, high: 2, critical: 0 } },
    vulnerabilities: {
      parse5: finding('parse5', 'high'),
      jsdom: finding('jsdom', 'high'),
    },
  };
  const result = checkAuditReport(report);
  assert.equal(result.ok, false);
  assert.match(result.reason, /jsdom, parse5/);
});

test('rejects any critical-severity finding', () => {
  const report = {
    metadata: { vulnerabilities: { low: 0, moderate: 0, high: 0, critical: 1 } },
    vulnerabilities: {
      example: finding('example', 'critical'),
    },
  };
  assert.equal(checkAuditReport(report).ok, false);
});

test('rejects mismatched vulnerability counts', () => {
  const report = {
    metadata: { vulnerabilities: { low: 0, moderate: 0, high: 1, critical: 0 } },
    vulnerabilities: {},
  };
  assert.equal(checkAuditReport(report).ok, false);
});

test('rejects incomplete, negative, or failed audit reports', () => {
  assert.equal(checkAuditReport({ error: 'offline' }).ok, false);
  assert.equal(checkAuditReport(null).ok, false);
  assert.equal(checkAuditReport({ metadata: {}, vulnerabilities: {} }).ok, false);
  assert.equal(
    checkAuditReport({
      metadata: { vulnerabilities: { high: -1, critical: 0 } },
      vulnerabilities: {},
    }).ok,
    false,
  );
});
