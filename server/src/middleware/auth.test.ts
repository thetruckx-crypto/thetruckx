import test from 'node:test';
import assert from 'node:assert/strict';
import { authenticateToken, authenticateAdmin } from './auth';

function createMockRes() {
  const res: any = {
    statusCode: 200,
    body: null,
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

test('authenticateAdmin rejects mock token admin123 in production', async () => {
  const prevEnv = process.env.NODE_ENV;
  const prevAllow = process.env.ALLOW_MOCK_AUTH;
  process.env.NODE_ENV = 'production';
  delete process.env.ALLOW_MOCK_AUTH;

  try {
    const req: any = { headers: { authorization: 'Bearer admin123' } };
    const res = createMockRes();
    let nextCalled = false;
    await authenticateAdmin(req, res, () => {
      nextCalled = true;
    });
    assert.equal(nextCalled, false);
    assert.equal(res.statusCode, 401);
  } finally {
    process.env.NODE_ENV = prevEnv;
    if (prevAllow !== undefined) process.env.ALLOW_MOCK_AUTH = prevAllow;
  }
});

test('authenticateToken rejects mock-jwt-token in production', async () => {
  const prevEnv = process.env.NODE_ENV;
  const prevAllow = process.env.ALLOW_MOCK_AUTH;
  process.env.NODE_ENV = 'production';
  delete process.env.ALLOW_MOCK_AUTH;

  try {
    const req: any = { headers: { authorization: 'Bearer mock-jwt-token' } };
    const res = createMockRes();
    let nextCalled = false;
    await authenticateToken(req, res, () => {
      nextCalled = true;
    });
    assert.equal(nextCalled, false);
    assert.equal(res.statusCode, 403);
  } finally {
    process.env.NODE_ENV = prevEnv;
    if (prevAllow !== undefined) process.env.ALLOW_MOCK_AUTH = prevAllow;
  }
});

test('authenticateAdmin accepts mock-super-admin-token in test mode', async () => {
  const prevEnv = process.env.NODE_ENV;
  process.env.NODE_ENV = 'test';

  try {
    const req: any = { headers: { authorization: 'Bearer mock-super-admin-token' } };
    const res = createMockRes();
    let nextCalled = false;
    await authenticateAdmin(req, res, () => {
      nextCalled = true;
    });
    assert.equal(nextCalled, true);
    assert.equal(req.user?.role, 'SUPER_ADMIN');
  } finally {
    process.env.NODE_ENV = prevEnv;
  }
});
