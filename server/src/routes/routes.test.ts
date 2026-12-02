import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import http from 'node:http';
import { hubsRouter } from './hubsRoutes';
import { createDatabaseRouter } from './databaseRoutes';

function startTestApp() {
  const app = express();
  app.use(express.json());
  app.use(hubsRouter);
  app.use(createDatabaseRouter(async () => {}));
  return new Promise<{ server: http.Server; baseUrl: string }>((resolve) => {
    const server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address() as any;
      resolve({ server, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });
}

test('hubsRouter rejects unauthenticated POST /api/regional-hubs in production', async () => {
  const prevEnv = process.env.NODE_ENV;
  const prevAllow = process.env.ALLOW_MOCK_AUTH;
  process.env.NODE_ENV = 'production';
  delete process.env.ALLOW_MOCK_AUTH;

  const { server, baseUrl } = await startTestApp();
  try {
    const res = await fetch(`${baseUrl}/api/regional-hubs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Test Hub', city: 'Guwahati', state: 'Assam' }),
    });
    assert.equal(res.status, 401);
  } finally {
    server.close();
    process.env.NODE_ENV = prevEnv;
    if (prevAllow !== undefined) process.env.ALLOW_MOCK_AUTH = prevAllow;
  }
});

test('databaseRouter rejects unauthenticated GET /api/database/clients in production', async () => {
  const prevEnv = process.env.NODE_ENV;
  const prevAllow = process.env.ALLOW_MOCK_AUTH;
  process.env.NODE_ENV = 'production';
  delete process.env.ALLOW_MOCK_AUTH;

  const { server, baseUrl } = await startTestApp();
  try {
    const res = await fetch(`${baseUrl}/api/database/clients`);
    assert.equal(res.status, 401);
  } finally {
    server.close();
    process.env.NODE_ENV = prevEnv;
    if (prevAllow !== undefined) process.env.ALLOW_MOCK_AUTH = prevAllow;
  }
});
