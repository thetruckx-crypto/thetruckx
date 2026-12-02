import test from 'node:test';
import assert from 'node:assert/strict';
import { createRateLimiter } from './rateLimit';

function createMockRes() {
  const headers: Record<string, string> = {};
  const res: any = {
    statusCode: 200,
    body: null,
    setHeader(name: string, val: string) {
      headers[name] = val;
    },
    getHeader(name: string) {
      return headers[name];
    },
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(payload: any) {
      this.body = payload;
      return this;
    },
  };
  return res;
}

test('createRateLimiter allows requests up to max and blocks the next with 429', () => {
  const limiter = createRateLimiter({
    windowMs: 60_000,
    max: 3,
    keyPrefix: 'test-auth',
    keyGenerator: () => '127.0.0.1',
  });

  for (let i = 0; i < 3; i++) {
    const req: any = { headers: {}, ip: '127.0.0.1' };
    const res = createMockRes();
    let called = false;
    limiter(req, res, () => {
      called = true;
    });
    assert.equal(called, true);
    assert.equal(res.statusCode, 200);
  }

  const blockedReq: any = { headers: {}, ip: '127.0.0.1' };
  const blockedRes = createMockRes();
  let blockedNext = false;
  limiter(blockedReq, blockedRes, () => {
    blockedNext = true;
  });

  assert.equal(blockedNext, false);
  assert.equal(blockedRes.statusCode, 429);
  assert.equal(blockedRes.body?.error, 'RATE_LIMITED');
  assert.ok(blockedRes.getHeader('Retry-After'));
});
