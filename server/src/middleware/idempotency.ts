import { Request, Response, NextFunction } from 'express';

const idempotencyResponseCache = new Map<string, { status: number; body: any; expiresAt: number }>();

/**
 * Stores JSON responses for idempotency keys within the configured TTL window.
 */
export function idempotencyMiddleware(ttlSeconds: number = 300) {
  return (req: Request, res: Response, next: NextFunction) => {
    const key = (req.headers['idempotency-key'] || req.headers['x-idempotency-key']) as string | undefined;
    if (!key) {
      return next();
    }
    const now = Date.now();
    const cached = idempotencyResponseCache.get(key);
    if (cached && cached.expiresAt > now) {
      return res.status(cached.status).json({ ...cached.body, _isIdempotentReplay: true });
    }

    const originalJson = res.json.bind(res);
    res.json = (body: any) => {
      idempotencyResponseCache.set(key, {
        status: res.statusCode || 200,
        body,
        expiresAt: now + ttlSeconds * 1000,
      });
      return originalJson(body);
    };
    next();
  };
}
