import test from 'node:test';
import assert from 'node:assert/strict';
import { getIstDateKey, normalizeEntityCode, TRUCKX_ID_REGEX } from './idGenerator';
import { SYSTEM_MODULES } from './permissionService';

test('getIstDateKey formats DDMMYYYY in Asia/Kolkata', () => {
  const key = getIstDateKey('2026-12-01T12:00:00.000Z');
  assert.equal(key, '01122026');
});

test('normalizeEntityCode maps legacy codes to canonical TRUCKX codes', () => {
  assert.equal(normalizeEntityCode('VD'), 'VE');
  assert.equal(normalizeEntityCode('TRP'), 'TR');
  assert.equal(normalizeEntityCode('CLI'), 'CL');
  assert.equal(normalizeEntityCode('BOOKING'), 'BK');
  assert.equal(normalizeEntityCode('QT'), 'QT');
});

test('TRUCKX_ID_REGEX validates canonical TRUCKX IDs', () => {
  assert.equal(TRUCKX_ID_REGEX.test('TRUCKX-BK-01122026-00001'), true);
  assert.equal(TRUCKX_ID_REGEX.test('TRUCKX-REQ-01122026-00123'), true);
  assert.equal(TRUCKX_ID_REGEX.test('INVALID-ID-123'), false);
});

test('SYSTEM_MODULES defines dashboard and clients RBAC modules', () => {
  const keys = SYSTEM_MODULES.map((m) => m.key);
  assert.ok(keys.includes('dashboard'));
  assert.ok(keys.includes('clients'));
});
