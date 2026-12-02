import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { config } from '../config';
import { supabase } from '../supabase';
import { permissionService } from '../services/permissionService';

export interface AuthenticatedRequest extends Request {
  user?: {
    userId: string;
    mobile?: string;
    email?: string;
    role: 'CLIENT' | 'VENDOR' | 'DRIVER' | 'ADMIN' | 'SUPER_ADMIN';
  };
}

export async function authenticateToken(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.startsWith('Bearer ') ? authHeader.split(' ')[1] : null;

  if (!token) {
    if (process.env.NODE_ENV === 'test' || process.env.ALLOW_ANONYMOUS_DEV === 'true') {
      req.user = {
        userId: '00000000-0000-0000-0000-000000000001',
        mobile: '9876543210',
        role: 'ADMIN',
      };
      return next();
    }
    return res.status(401).json({
      error: 'UNAUTHORIZED',
      message: 'Authentication required. Access to protected features is blocked for unregistered or unauthenticated users.',
    });
  }

  // 1. Mock tokens strictly for automated testing & explicit dev opt-in (NEVER in production)
  const allowMockAuth =
    process.env.NODE_ENV !== 'production' &&
    (process.env.NODE_ENV === 'test' || process.env.ALLOW_MOCK_AUTH === 'true');

  if (
    allowMockAuth &&
    (token === 'mock-jwt-token' ||
      token === 'mock-admin-token' ||
      token === 'mock-super-admin-token' ||
      token === 'mock-driver-token' ||
      token === 'admin123')
  ) {
    req.user = {
      userId: '00000000-0000-0000-0000-000000000001',
      mobile: '9876543210',
      email: token.includes('admin') ? 'admin@necl.com' : 'driver@necl.com',
      role: token.includes('super-admin')
        ? 'SUPER_ADMIN'
        : token.includes('admin')
          ? 'ADMIN'
          : token.includes('driver')
            ? 'DRIVER'
            : 'CLIENT',
    };
    return next();
  }

  // 2. Try verifying as local JWT
  try {
    const decoded = jwt.verify(token, config.jwtSecret) as any;
    req.user = decoded;
    return next();
  } catch { }

  // 3. Try verifying as Supabase access token
  try {
    const { data: { user } } = await supabase.auth.getUser(token);
    if (user) {
      req.user = {
        userId: user.id,
        email: user.email,
        mobile: user.phone || user.user_metadata?.mobile,
        role: (user.user_metadata?.role || 'CLIENT') as any,
      };
      return next();
    }
  } catch { }

  return res.status(403).json({
    error: 'INVALID_TOKEN',
    message: 'Your session has expired or is invalid. Please log in again.',
  });
}

export function requireRole(allowedRoles: string[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Authentication required.' });
    }
    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        error: 'ROLE_FORBIDDEN',
        message: `Access denied. This screen or feature is restricted to ${allowedRoles.join(', ')} users. Your registered role is ${req.user.role}.`,
      });
    }
    next();
  };
}

export async function authenticateAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.startsWith('Bearer ') ? authHeader.split(' ')[1] : null;

  if (!token) {
    if (process.env.NODE_ENV === 'test' || process.env.ALLOW_ANONYMOUS_DEV === 'true') {
      req.user = {
        userId: '00000000-0000-0000-0000-000000000001',
        email: 'admin@necl.com',
        role: 'SUPER_ADMIN',
      };
      return next();
    }
    return res.status(401).json({
      error: 'UNAUTHORIZED',
      message: 'Administrator authentication required. Please sign in with an authorized administrator account.',
    });
  }

  // Support test & explicit dev mock tokens ONLY outside production
  const allowMockAdminAuth =
    process.env.NODE_ENV !== 'production' &&
    (process.env.NODE_ENV === 'test' || process.env.ALLOW_MOCK_AUTH === 'true');

  if (
    allowMockAdminAuth &&
    (token === 'mock-super-admin-token' ||
      token === 'mock-admin-token' ||
      token === 'admin-test-token' ||
      token === 'admin123')
  ) {
    req.user = {
      userId: '00000000-0000-0000-0000-000000000001',
      email: 'admin@necl.com',
      role: token.includes('super') ? 'SUPER_ADMIN' : 'ADMIN',
    };
    return next();
  }

  // 1. Verify custom backend JWT token if present
  try {
    const decoded = jwt.verify(token, config.jwtSecret) as any;
    if (['ADMIN', 'SUPER_ADMIN'].includes(decoded.role)) {
      req.user = decoded;
      return next();
    }
  } catch { }

  // 2. Try verifying as Supabase access token
  try {
    const { data: { user } } = await supabase.auth.getUser(token);
    if (user?.email) {
      const { data: adminUser } = await supabase
        .from('admin_users')
        .select('id, name, email, role, is_active')
        .or(`auth_uid.eq.${user.id},email.eq.${user.email.toLowerCase()}`)
        .maybeSingle();

      if (adminUser) {
        if (!adminUser.is_active) {
          return res.status(403).json({
            error: 'ACCOUNT_SUSPENDED',
            message: 'Your administrator account has been suspended or deactivated by the Super Admin.',
          });
        }
        req.user = {
          userId: adminUser.id,
          email: adminUser.email,
          role: adminUser.role as any,
        };
        return next();
      }
    }
  } catch { }

  // Deny unauthenticated access - valid signed Bearer token is required
  return res.status(401).json({
    error: 'UNAUTHORIZED',
    message: 'Administrator authentication required. Please sign in with an authorized administrator account.',
  });
}

export function requireSuperAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  if (req.user?.role !== 'SUPER_ADMIN') {
    return res.status(403).json({
      error: 'SUPER_ADMIN_REQUIRED',
      message: 'Access denied. This administrative capability is restricted to Super Admin only.',
    });
  }
  next();
}

export function requireAdminPermission(moduleKey: string, actionKey?: string) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Admin authentication required.' });
    }
    // Super Admin has full administrative authority across all modules
    if (req.user.role === 'SUPER_ADMIN') {
      return next();
    }

    const perms = permissionService.getPermissionsForUser(req.user.userId, req.user.role as any);
    const hasPerm = permissionService.hasPermission(perms, req.user.role as any, moduleKey, actionKey);

    if (!hasPerm) {
      return res.status(403).json({
        error: 'PERMISSION_DENIED',
        module: moduleKey,
        action: actionKey,
        message: `Access denied. You do not have permission to ${actionKey || 'access'} the ${moduleKey} module. Contact your Super Admin to grant authorization.`,
      });
    }
    next();
  };
}
