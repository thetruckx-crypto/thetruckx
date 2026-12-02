import test from 'node:test';
import assert from 'node:assert/strict';
import { parsePaginationParams, sendPaginatedResponse } from './pagination';

test('parsePaginationParams preserves unpaginated defaults when no query params given', () => {
  const p = parsePaginationParams({});
  assert.equal(p.limit, undefined);
  assert.equal(p.offset, 0);
  assert.equal(p.paginatedEnvelope, false);
});

test('parsePaginationParams calculates offset from page and caps limit at 500', () => {
  const p = parsePaginationParams({ page: '3', limit: '9999', paginated: 'true' });
  assert.equal(p.limit, 500);
  assert.equal(p.offset, 1000);
  assert.equal(p.page, 3);
  assert.equal(p.paginatedEnvelope, true);
});

test('sendPaginatedResponse slices rows and sets X-Total-Count header', () => {
  const headers: Record<string, string> = {};
  let jsonBody: any = null;
  const res: any = {
    setHeader(k: string, v: string) {
      headers[k] = v;
    },
    json(body: any) {
      jsonBody = body;
      return this;
    },
  };

  const rows = [1, 2, 3, 4, 5];
  const params = parsePaginationParams({ page: '2', limit: '2' });
  sendPaginatedResponse(res, rows, params);

  assert.equal(headers['X-Total-Count'], '5');
  assert.deepEqual(jsonBody, [3, 4]);
});
