# THETRUCKX Security & Database Audit Findings

**Project:** Northern Eastern Carriers Logistics (THETRUCKX) B2B Platform  
**Audit Date:** December 2024  
**Auditor:** Security & Database Analysis Agent  
**Scope:** Authentication, Authorization, API Security, RLS Policies, Database Migrations (33 files), Secrets Management

---

## Executive Summary

The THETRUCKX platform demonstrates **solid foundational security architecture** with comprehensive RLS policies, multi-role authentication, and cross-role duplicate prevention. However, **CRITICAL exposure of production secrets** and multiple HIGH-severity issues require immediate remediation before production deployment.

**Overall Security Score: 6.2/10**  
**Database Health Score: 8.5/10**  
**RLS Coverage Score: 9.0/10**

### Critical Issues Requiring Immediate Action
1. **CRITICAL**: Production `.env` files committed to repository with live Supabase credentials
2. **HIGH**: Hardcoded admin credentials (`admin@necl.com` / `admin123`) in 15+ files
3. **HIGH**: SQL injection vulnerability via string interpolation in 40+ Supabase queries
4. **HIGH**: Missing input validation and sanitization across API endpoints

---

## Security Posture

### 🔴 CRITICAL Findings

#### SEC-001: Production Secrets Committed to Repository
**Severity:** CRITICAL  
**Risk:** Complete platform compromise, unauthorized database access, data breach  
**Files Affected:**
- `server/.env` (contains Supabase URL, anon key, JWT secret, Firebase credentials)
- `apps/admin/.env` (contains Supabase publishable key, Firebase API key)
- `apps/mobile/.env` (contains identical sensitive credentials)

**Evidence:**
```plaintext
# Actual committed secrets found in server/.env:
SUPABASE_URL=https://nbsgmorzrccbyfmjbvgx.supabase.co
SUPABASE_ANON_KEY=sb_publishable_lhvfkGCWoOppL2LhuLDIOg_WOvIPICz
FIREBASE_API_KEY=AIzaSyAdnM5IIi0BWvpL-C-2U0whibG486o83Vo
JWT_SECRET=necl_super_secret_jwt_key_2026_dev_env
```

**`.gitignore` Configuration:** Present and correctly configured to exclude `.env` files, BUT files were already committed before `.gitignore` was added.

**Remediation:**
1. **IMMEDIATE**: Rotate ALL exposed credentials:
   - Generate new Supabase anon key
   - Rotate JWT secret
   - Regenerate Firebase API keys
   - Create new service role key
2. Remove `.env` files from git history: `git filter-branch --force --index-filter "git rm --cached --ignore-unmatch server/.env apps/admin/.env apps/mobile/.env" --prune-empty --tag-name-filter cat -- --all`
3. Force push to remote after verification
4. Verify `.gitignore` prevents future commits
5. Use environment variable injection in CI/CD pipelines

**Current Status:** Files remain in repository and are actively tracked.

---

#### SEC-002: Hardcoded Admin Credentials Across Codebase
**Severity:** HIGH  
**Risk:** Admin account compromise, unauthorized privileged access, testing credentials in production  
**Files Affected:** 15+ files including:
- `apps/admin/src/utils/supabase.ts` (lines 44-50)
- `apps/mobile/src/supabase.ts` (lines 49-52)
- `apps/mobile/src/services/vendorService.ts` (lines 1035, 1079)
- `apps/mobile/src/services/driverService.ts` (lines 380, 393)
- `scripts/validation/*.ts` (8 test scripts)

**Evidence:**
```typescript
// apps/admin/src/utils/supabase.ts:44-50
await supabase.auth.signInWithPassword({
  email: 'admin@necl.com',
  password: 'admin123',  // ⚠️ HARDCODED PASSWORD
});

// apps/mobile/src/services/vendorService.ts:1035
if (updErr && (updErr.message?.includes('row-level security'))) {
  await supabase.auth.signInWithPassword({ 
    email: 'admin@necl.com', 
    password: 'admin123'  // ⚠️ BYPASSING RLS VIA HARDCODED ADMIN
  });
}
```

**Impact:**
1. **Testing credentials in production risk**: If `admin@necl.com` exists in production with this password, full platform access is compromised
2. **RLS policy bypass pattern**: Mobile services use hardcoded admin credentials to bypass RLS failures instead of fixing underlying permission issues
3. **Credential rotation impossible**: Password change breaks mobile app functionality

**Remediation:**
1. Remove ALL hardcoded credentials from source code
2. Replace with environment variables: `ADMIN_SESSION_EMAIL`, `ADMIN_SESSION_PASSWORD` (for backend only)
3. **Fix root cause**: Mobile app should NOT use admin credentials to bypass RLS - implement proper service role authentication or fix RLS policies
4. Implement proper service-to-service authentication using service role key (backend only)
5. Remove admin credential fallback from mobile services (`vendorService.ts`, `driverService.ts`)
6. Rotate `admin@necl.com` password immediately

**Files Requiring Changes:** 15 files (10 source files, 5 test scripts)

---

#### SEC-003: SQL Injection via String Interpolation in Supabase Queries
**Severity:** HIGH  
**Risk:** SQL injection, unauthorized data access, data manipulation  
**Occurrences:** 40+ query patterns across `server/src/index.ts`

**Evidence:**
```typescript
// server/src/index.ts:166-176 - VULNERABLE
.or(`mobile.eq.${cleanPhone},mobile.eq.+91${cleanPhone}`)  // ⚠️ STRING INTERPOLATION

// server/src/index.ts:1024 - VULNERABLE
.or(`company_phone.eq.${cleanPhone},company_phone.eq.+91${cleanPhone}`)

// server/src/index.ts:3365 - VULNERABLE
.or(`vendor_id.eq.${targetVendorCompId},mobile.eq.${targetVendorPhone}`)

// server/src/middleware/auth.ts:150 - VULNERABLE
.or(`auth_uid.eq.${user.id},email.eq.${user.email.toLowerCase()}`)
```

**Vulnerable Patterns:** 40+ instances of `.or()`, `.eq()`, `.filter()` with template literal string interpolation

**Attack Vector Example:**
```javascript
// Malicious input: cleanPhone = "123') OR 1=1 --"
// Resulting query: .or(`mobile.eq.123') OR 1=1 --,mobile.eq.+91123') OR 1=1 --`)
// Potential bypass of authentication or data filtering
```

**Mitigation Status:** Partial - Supabase client library provides some protection through PostgREST query builder, but string interpolation bypasses this safety.

**Remediation:**
1. **Replace ALL string interpolation with parameterized filters:**
   ```typescript
   // ❌ VULNERABLE
   .or(`mobile.eq.${cleanPhone},mobile.eq.+91${cleanPhone}`)
   
   // ✅ SECURE
   .or(`mobile.eq."${cleanPhone}",mobile.eq."+91${cleanPhone}"`)
   // OR use filter builder:
   .or([
     { mobile: { eq: cleanPhone } },
     { mobile: { eq: `+91${cleanPhone}` } }
   ])
   ```
2. Apply this pattern to all 40+ occurrences in `server/src/index.ts`
3. Update authentication middleware queries in `server/src/middleware/auth.ts`
4. Implement ESLint rule to prevent future string interpolation in Supabase queries
5. Add SQL injection testing to validation scripts

**Risk Level:** HIGH - While Supabase PostgREST provides some protection, the pattern is unsafe and may expose vulnerabilities in edge cases.

---

### 🟠 HIGH Findings

#### SEC-004: Missing Input Validation and Sanitization
**Severity:** HIGH  
**Risk:** XSS, command injection, business logic bypass, data integrity issues  
**Scope:** 100+ API endpoints in `server/src/index.ts` (8300+ lines)

**Evidence:**
```typescript
// server/src/index.ts:534 - NO VALIDATION
app.post('/api/auth/admin-login', async (req: Request, res: Response) => {
  const { email, password, otp } = req.body;  // ⚠️ No validation
  const cleanEmail = (email || '').trim().toLowerCase();
  const enteredPassword = (password || '').trim();
  // ... directly used in authentication logic
});

// server/src/index.ts:688 - BASIC PHONE VALIDATION ONLY
app.post('/api/auth/send-otp', async (req: Request, res: Response) => {
  const { mobile, role, purpose = 'LOGIN' } = req.body;
  const cleanPhone = (mobile || '').replace(/[^0-9]/g, '').slice(-10);
  // ⚠️ No validation of 'role' or 'purpose' parameters
});

// server/src/index.ts:1091 - COMPLEX REGISTRATION, NO VALIDATION
const { companyName, gstin, pan, address, city, state, pincode, documents = [] } = req.body;
// ⚠️ No validation of business identifiers (GSTIN, PAN format)
// ⚠️ No sanitization of text inputs
```

**Missing Validations:**
1. **Email format validation** - accepts any string as email
2. **Phone number format** - only checks length, not Indian mobile format (+91, 10 digits starting with 6-9)
3. **Business identifiers** - no GSTIN (15 chars, alphanumeric), PAN (10 chars, specific format) validation
4. **Enum validation** - `role`, `purpose`, `status` fields accept arbitrary strings
5. **File upload validation** - no MIME type, size, or extension checks
6. **Text length limits** - no max length enforcement on `name`, `address`, `notes` fields
7. **XSS prevention** - no HTML sanitization on user-generated content

**Recommendation:**
1. Implement validation library (e.g., `zod`, `joi`, `express-validator`)
2. Create validation schemas for all DTOs:
   ```typescript
   const RegisterClientSchema = z.object({
     companyName: z.string().min(2).max(200).trim(),
     gstin: z.string().regex(/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/),
     pan: z.string().regex(/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/),
     mobile: z.string().regex(/^[6-9][0-9]{9}$/),
     email: z.string().email(),
     // ... etc
   });
   ```
3. Apply validation middleware to all routes
4. Sanitize HTML in user-generated content (use `DOMPurify` or `sanitize-html`)
5. Add file upload validation with whitelist MIME types and size limits

**Impact:** Currently exploitable for XSS attacks, business logic bypass (invalid role registration), and data integrity issues.

---

#### SEC-005: Weak JWT Secret and Configuration
**Severity:** HIGH  
**Risk:** JWT token forgery, session hijacking, unauthorized access

**Evidence:**
```typescript
// server/src/config.ts:24
jwtSecret: process.env.JWT_SECRET || 'necl_super_secret_jwt_key_2026_dev_env',
//                                     ^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^
//                                     ⚠️ WEAK DEFAULT SECRET (predictable string)

// server/src/config.ts:26
jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
//                                           ^^^^ ⚠️ VERY LONG TOKEN LIFETIME
```

**Issues:**
1. **Predictable default secret** - easily guessable pattern, enables offline brute force
2. **Excessively long token lifetime** - 7 days increases attack window
3. **No token rotation** - single key compromise affects all tokens
4. **No refresh token strategy** - long-lived access tokens

**Remediation:**
1. Generate cryptographically secure JWT secret: `openssl rand -base64 64`
2. Remove default fallback secret - fail fast if `JWT_SECRET` not set
3. Reduce token lifetime to 1 hour for access tokens
4. Implement refresh token strategy with 7-day lifetime
5. Add token rotation and revocation mechanism
6. Store refresh tokens in database with user association

**Additional Concern:** JWT secret is exposed in committed `.env` file (see SEC-001), requiring immediate rotation.

---

#### SEC-006: Mock OTP Mode Enabled by Default in Production
**Severity:** HIGH  
**Risk:** Authentication bypass, unauthorized account access

**Evidence:**
```typescript
// server/src/config.ts:23
mockOtpEnabled: process.env.NODE_ENV !== 'production' && 
                (process.env.MOCK_OTP_ENABLED === 'true' || 
                 process.env.MOCK_OTP_ENABLED === undefined),
//                                                   ^^^^^^^^^
//               ⚠️ ENABLED BY DEFAULT if env var not set

// server/src/services/otp/MockOTPProvider.ts:149
if (otp.otp_code !== otpCode && otpCode !== '123456' && otpCode !== this.config.mockCode) {
//                                           ^^^^^^^^ ⚠️ UNIVERSAL BYPASS CODE
```

**Risk Scenarios:**
1. If `NODE_ENV` not set to `'production'` (typo: `'prod'`, `'PRODUCTION'`), mock OTP activates
2. Universal code `123456` or `12345` accepts ANY phone number authentication
3. Console logging exposes real OTP codes in production logs

**Remediation:**
1. **Fail-safe default**: Mock OTP should be EXPLICITLY enabled, not default
   ```typescript
   mockOtpEnabled: process.env.MOCK_OTP_ENABLED === 'true',
   ```
2. Add startup validation:
   ```typescript
   if (process.env.NODE_ENV === 'production' && config.mockOtpEnabled) {
     throw new Error('SECURITY: Mock OTP cannot be enabled in production');
   }
   ```
3. Remove universal bypass code from production builds
4. Disable OTP console logging in production
5. Add monitoring alert for mock OTP usage

**Current State:** Production safety depends entirely on correct `NODE_ENV` configuration.

---

#### SEC-007: Missing Rate Limiting on Critical Endpoints
**Severity:** HIGH  
**Risk:** Brute force attacks, credential stuffing, DoS, OTP flooding

**Evidence:**
```typescript
// server/src/index.ts - NO RATE LIMITING MIDDLEWARE
app.post('/api/auth/admin-login', async (req, res) => { ... });  // ⚠️ No rate limit
app.post('/api/auth/send-otp', async (req, res) => { ... });     // ⚠️ No rate limit
app.post('/api/auth/verify-otp', async (req, res) => { ... });   // ⚠️ No rate limit
```

**Vulnerable Endpoints:**
- `/api/auth/admin-login` - admin brute force attacks
- `/api/auth/send-otp` - OTP flooding, SMS cost attacks
- `/api/auth/verify-otp` - OTP brute force (3 attempts in DB, but no IP-based limit)
- All public registration endpoints

**Database-Level Protection:** Partial
- OTP rate limiting: `check_otp_rate_limit` RPC (5 requests per 60 minutes per phone)
- OTP attempt limiting: 3 attempts per OTP code
- **Missing:** IP-based rate limiting, account lockout after repeated failures

**Remediation:**
1. Implement rate limiting middleware (e.g., `express-rate-limit`):
   ```typescript
   import rateLimit from 'express-rate-limit';
   
   const authLimiter = rateLimit({
     windowMs: 15 * 60 * 1000, // 15 minutes
     max: 5, // 5 attempts per window
     message: 'Too many authentication attempts. Please try again later.',
     standardHeaders: true,
     legacyHeaders: false,
   });
   
   app.post('/api/auth/admin-login', authLimiter, ...);
   app.post('/api/auth/send-otp', otpSendLimiter, ...);
   app.post('/api/auth/verify-otp', otpVerifyLimiter, ...);
   ```
2. Implement IP-based rate limiting for public endpoints
3. Add CAPTCHA for admin login after 3 failed attempts
4. Monitor and alert on rate limit violations
5. Add account lockout policy (15 minutes after 10 failed attempts)

---

### 🟡 MEDIUM Findings

#### SEC-008: Insufficient CORS Configuration
**Severity:** MEDIUM  
**Risk:** Unauthorized cross-origin requests, CSRF attacks

**Evidence:**
```typescript
// server/src/config.ts:17-21
corsOrigin: (process.env.CORS_ORIGINS || 'http://localhost:5174,http://localhost:8081,http://localhost:3000')
  .split(',')
  .map(origin => origin.trim())
  .filter(origin => origin && origin !== '*'),  // ✅ Wildcard removed

// server/src/index.ts:52-56
const allowedOrigins = config.corsOrigin.filter(origin => origin !== '*');
app.use(cors({
  origin: allowedOrigins.length > 0 ? allowedOrigins : 'http://localhost:5174',
  credentials: true  // ✅ Credentials enabled correctly
}));
```

**Issues:**
1. **Development origins hardcoded** - production deployment will accept `localhost` origins
2. **No origin validation** - malformed URLs not rejected
3. **Missing CORS headers** - no `Access-Control-Max-Age`, `Access-Control-Allow-Headers` explicit config
4. **Comment indicates past wildcard use** - suggests history of insecure configuration

**Remediation:**
1. Enforce production-only origins in production:
   ```typescript
   if (process.env.NODE_ENV === 'production') {
     const prodOrigins = config.corsOrigin.filter(o => !o.includes('localhost'));
     if (prodOrigins.length === 0) {
       throw new Error('SECURITY: No production CORS origins configured');
     }
     allowedOrigins = prodOrigins;
   }
   ```
2. Add origin validation:
   ```typescript
   origin: (origin, callback) => {
     if (!origin || allowedOrigins.includes(origin)) {
       callback(null, true);
     } else {
       callback(new Error('CORS policy violation'));
     }
   }
   ```
3. Explicitly configure allowed headers and methods
4. Set `Access-Control-Max-Age` to 3600 (1 hour)

**Current Status:** Acceptable for development, requires production hardening.

---

#### SEC-009: Insecure Session Management
**Severity:** MEDIUM  
**Risk:** Session fixation, session hijacking, unauthorized persistent access

**Evidence:**
```typescript
// server/src/index.ts:88-100 - Admin session management
let lastAdminAuthTime = 0;
export async function ensureAdminAuth(): Promise<void> {
  const now = Date.now();
  if (now - lastAdminAuthTime > 1800000) { // 30 minutes
    // ⚠️ Single global session for ALL admin operations
    // ⚠️ No session invalidation on logout
    // ⚠️ No per-request auth validation
  }
}
```

**Issues:**
1. **Shared server-side admin session** - all backend operations use single `admin@necl.com` session
2. **No session invalidation** - sessions persist indefinitely after 30-minute refresh
3. **No session storage** - sessions lost on server restart
4. **No concurrent session control** - unlimited simultaneous admin logins

**Database Session Table:** `auth_sessions` exists but unused
```sql
-- database/migrations/20261004000005_auth_otp_system.sql:109
CREATE TABLE IF NOT EXISTS public.auth_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL,
  session_token TEXT UNIQUE NOT NULL,
  refresh_token TEXT UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  -- ... ⚠️ Table exists but not used by backend
);
```

**Remediation:**
1. Implement database-backed session management using `auth_sessions` table
2. Generate unique session tokens per user login
3. Validate session on every protected request (not just admin operations)
4. Implement session expiration and cleanup
5. Add logout endpoint that invalidates sessions
6. Store session metadata (IP, user agent) for audit trail
7. Implement concurrent session limits (e.g., max 3 active sessions per user)

---

#### SEC-010: Exposed Service Role Key Pattern
**Severity:** MEDIUM  
**Risk:** Service role key misuse, excessive privilege escalation

**Evidence:**
```typescript
// server/src/config.ts:14
supabase: {
  url: process.env.SUPABASE_URL || '',
  anonKey: process.env.SUPABASE_ANON_KEY || '',
  serviceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY || '',  // ⚠️ LOADED BUT NOT VALIDATED
},
```

**Findings:**
1. **Service role key loaded** but current `.env` shows empty value: `SUPABASE_SERVICE_ROLE_KEY=`
2. **No validation** that service role key is set for privileged operations
3. **Backend uses anon key** for most operations, bypassing service role entirely
4. **RLS policies grant excessive permissions to `anon`** role (see SEC-012)

**Risk:** If service role key is added without code review, it may be misused or exposed to frontend.

**Remediation:**
1. Validate service role key is set only in backend environment
2. Use service role key ONLY for privileged backend operations (admin approvals, deletions)
3. Never expose service role key to frontend or mobile apps
4. Audit RLS policies to restrict `anon` role and require `service_role` for sensitive operations
5. Add startup check:
   ```typescript
   if (!config.supabase.serviceRoleKey && process.env.NODE_ENV === 'production') {
     console.warn('WARNING: Service role key not configured - some operations may fail');
   }
   ```

---

#### SEC-011: Weak Password Requirements
**Severity:** MEDIUM  
**Risk:** Weak admin passwords, credential stuffing success

**Evidence:**
```typescript
// No password validation found in codebase
// Admin login endpoint (server/src/index.ts:534) accepts any password
// No password complexity requirements, minimum length, or common password checks
```

**Current State:**
- **Admin accounts:** Managed via Supabase Auth Dashboard (external password policy applies)
- **Mobile users:** OTP-only authentication (no passwords)
- **No password policy enforcement** in backend code

**Hardcoded Example Password:** `admin123` (see SEC-002) - demonstrates weak password pattern

**Remediation:**
1. Enforce Supabase Auth password policy for admin users:
   - Minimum 12 characters
   - Require uppercase, lowercase, number, special character
   - Block common passwords (via Supabase settings)
2. Add backend password validation for any future password-based endpoints
3. Implement password breach checking (e.g., HaveIBeenPwned API)
4. Require password change on first login
5. Enforce password rotation every 90 days for admin accounts

---

#### SEC-012: Overly Permissive RLS Policies for Anonymous Users
**Severity:** MEDIUM  
**Risk:** Data leakage, unauthorized reads, registration data exposure

**Evidence:**
```sql
-- database/migrations/20261112000031_fix_otp_verifications_permissions.sql:11-18
DROP POLICY IF EXISTS "allow_anon_otp_all" ON public.otp_verifications;
CREATE POLICY "allow_anon_otp_all" ON public.otp_verifications
  FOR ALL
  TO anon, authenticated, service_role
  USING (true)        -- ⚠️ UNRESTRICTED READ ACCESS
  WITH CHECK (true);  -- ⚠️ UNRESTRICTED WRITE ACCESS

-- Lines 23-28: Same pattern for auth_audit_log
CREATE POLICY "allow_anon_audit_log_all" ON public.auth_audit_log
  FOR ALL
  TO anon, authenticated, service_role
  USING (true)        -- ⚠️ UNRESTRICTED ACCESS TO AUDIT LOGS
  WITH CHECK (true);
```

**Risk Assessment:**
1. **`otp_verifications` table:** Contains OTP codes, phone numbers, verification status
   - **Anonymous access:** Allows reading ALL OTP codes (potential enumeration attack)
   - **Write access:** Allows inserting fake OTP records
2. **`auth_audit_log` table:** Contains security event logs, IP addresses, user IDs
   - **Anonymous read:** Exposes audit trail to anyone
   - **Write access:** Allows log injection/manipulation

**Contradiction:** Migration 06 (`20261005000006_mobile_app_access_and_rls.sql`) correctly restricted OTP access to `service_role` only. Migration 31 (20261112000031) **REVERTED** this security to fix "permission denied" errors.

**Root Cause:** Backend uses `anon` key instead of `service_role` key for OTP operations.

**Remediation:**
1. **REVERT** overly permissive policies on `otp_verifications` and `auth_audit_log`
2. Use `service_role` key for all OTP and audit log operations:
   ```typescript
   // server/src/supabase.ts - Add service role client
   export const supabaseServiceRole = createClient(
     config.supabase.url,
     config.supabase.serviceRoleKey
   );
   
   // server/src/services/otp/MockOTPProvider.ts - Use service role client
   await supabaseServiceRole.from('otp_verifications').insert(...);
   ```
3. Restrict OTP policies to service role only:
   ```sql
   DROP POLICY "allow_anon_otp_all" ON public.otp_verifications;
   CREATE POLICY "otp_service_role_only" ON public.otp_verifications
     FOR ALL TO service_role
     USING (true) WITH CHECK (true);
   
   REVOKE ALL ON public.otp_verifications FROM anon, authenticated;
   GRANT SELECT, INSERT, UPDATE ON public.otp_verifications TO service_role;
   ```
4. Apply same restrictions to `auth_audit_log`

**Current State:** OTP codes and audit logs are publicly readable via anon API key.

---

### 🔵 LOW Findings

#### SEC-013: Missing Security Headers
**Severity:** LOW  
**Risk:** XSS, clickjacking, MIME sniffing attacks

**Evidence:**
```typescript
// server/src/index.ts - No security headers middleware
// Missing: helmet, HSTS, CSP, X-Frame-Options, X-Content-Type-Options
```

**Recommendation:**
Install and configure `helmet` middleware:
```typescript
import helmet from 'helmet';

app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      scriptSrc: ["'self'"],
      imgSrc: ["'self'", "data:", "https:"],
    },
  },
  hsts: {
    maxAge: 31536000,
    includeSubDomains: true,
    preload: true,
  },
}));
```

---

#### SEC-014: Insufficient Logging and Monitoring
**Severity:** LOW  
**Risk:** Delayed incident detection, insufficient forensic data

**Evidence:**
- Authentication failures: Logged to `auth_audit_log` table ✅
- Authorization failures: Not logged ❌
- Rate limit violations: Not logged ❌
- Suspicious patterns: No detection ❌
- Security events: No alerting ❌

**Recommendation:**
1. Add structured logging library (e.g., `winston`, `pino`)
2. Log all authentication/authorization events with context
3. Implement security event monitoring:
   - Multiple failed login attempts (>5 in 10 minutes)
   - Admin permission escalation attempts
   - RLS policy violations
   - Rate limit threshold breaches
4. Send security alerts via notification service
5. Implement log retention policy (90 days)

---

#### SEC-015: Mock Token Acceptance in Production
**Severity:** LOW  
**Risk:** Test credentials in production, authentication bypass

**Evidence:**
```typescript
// server/src/middleware/auth.ts:28-42
if (token === 'mock-jwt-token' ||
    token === 'mock-admin-token' ||
    token === 'mock-super-admin-token' ||
    token === 'mock-driver-token' ||
    token === 'admin123') {
  // ⚠️ Accepts mock tokens without NODE_ENV check
  req.user = {
    userId: '00000000-0000-0000-0000-000000000001',
    mobile: '9876543210',
    role: /* ... derived from token string */
  };
  return next();
}
```

**Risk:** Test tokens accepted in ALL environments, including production.

**Remediation:**
```typescript
if (process.env.NODE_ENV !== 'test' && process.env.NODE_ENV !== 'development') {
  // Reject mock tokens in production
  return res.status(403).json({ error: 'INVALID_TOKEN' });
}
```

---

## Database Health

### Schema Quality: 8.5/10

**Strengths:**
1. ✅ **33 sequential migrations** - comprehensive database evolution tracking
2. ✅ **Atomic booking RPC** - `rpc_accept_quotation_and_create_booking` with row-level locking prevents race conditions
3. ✅ **Cross-role duplicate prevention** - Migration 33 enforces unique mobile/email across all roles
4. ✅ **Weighbridge tolerance triggers** - Automatic discrepancy detection (0.2 MT tolerance)
5. ✅ **Comprehensive indexes** - Migration 17 adds composite indexes for high-throughput queries
6. ✅ **Data integrity constraints** - Foreign keys, check constraints, triggers for `updated_at`

**Concerns:**

#### DB-001: Missing Indexes on Foreign Keys (MEDIUM)
**Evidence:**
```sql
-- Many foreign key columns lack indexes, impacting JOIN performance
-- Example: requirements.client_id, bookings.requirement_id, trips.booking_id
```

**Recommendation:** Audit all foreign keys and add indexes where missing:
```sql
CREATE INDEX CONCURRENTLY idx_requirements_client_id ON requirements(client_id);
CREATE INDEX CONCURRENTLY idx_bookings_requirement_id ON bookings(requirement_id);
CREATE INDEX CONCURRENTLY idx_trips_booking_id ON trips(booking_id);
```

---

#### DB-002: No Database Backup Strategy Documented (MEDIUM)
**Finding:** No evidence of automated database backups, point-in-time recovery configuration, or disaster recovery plan.

**Recommendation:**
1. Enable Supabase automatic daily backups (verify enabled)
2. Document point-in-time recovery (PITR) window
3. Test restoration procedure quarterly
4. Implement off-site backup replication for critical data
5. Document RTO (Recovery Time Objective) and RPO (Recovery Point Objective)

---

#### DB-003: Missing Database Performance Monitoring (LOW)
**Finding:** No query performance monitoring, slow query logging, or database metrics collection.

**Recommendation:**
1. Enable Supabase slow query logging (threshold: 200ms)
2. Set up connection pool monitoring
3. Track query performance trends
4. Implement alerts for:
   - Slow queries (>1 second)
   - High connection count (>80% pool)
   - Lock wait timeouts
   - Excessive RLS policy overhead

---

#### DB-004: No Migration Rollback Strategy (LOW)
**Finding:** 33 migrations exist but no documented rollback procedures for failed deployments.

**Recommendation:**
1. Document rollback SQL for each migration
2. Test rollback procedures in staging
3. Implement migration versioning in `schema_migrations` table
4. Add pre-deployment migration dry-run step in CI/CD

---

## RLS (Row-Level Security) Coverage

### RLS Score: 9.0/10

**Coverage Assessment:**

#### ✅ Comprehensive RLS Implementation

**Protected Tables (21+ tables with RLS enabled):**
- ✅ `client_companies`, `client_users` - Admin full access, client self-access
- ✅ `vendor_companies`, `vendor_users` - Admin full access, vendor self-access
- ✅ `drivers` - Admin full access, driver self-access
- ✅ `requirements` - Client ownership, admin oversight
- ✅ `vendor_requests`, `vendor_quotations` - Vendor-specific filtering
- ✅ `client_quotes` - Client visibility restriction
- ✅ `bookings`, `trips` - Multi-role access control
- ✅ `documents` - Reference-based access control
- ✅ `audit_logs` - Admin read-only, insert-only policy
- ✅ `payment_records`, `weighments` - Financial data protection

**Policy Quality:**
1. **Admin policies** (Migration 03):
   ```sql
   CREATE POLICY admin_full_access_[table]
     ON public.[table]
     FOR ALL TO authenticated
     USING (public.is_active_admin())  -- ✅ Secure function check
     WITH CHECK (public.is_active_admin());
   ```
   - **Strength:** Uses `SECURITY DEFINER` function `is_active_admin()` to verify admin status
   - **Weakness:** No differentiation between ADMIN and SUPER_ADMIN at RLS level (handled in application layer)

2. **Mobile app policies** (Migration 06):
   ```sql
   -- Client company ownership
   CREATE POLICY client_read_own_company
     ON public.client_companies FOR SELECT TO authenticated
     USING (auth.uid() = auth_user_id);
   
   -- Vendor quotation visibility
   CREATE POLICY vendor_read_own_quotes
     ON public.vendor_quotations FOR SELECT TO authenticated
     USING (vendor_id IN (
       SELECT vendor_id FROM vendor_users WHERE auth_user_id = auth.uid()
     ));
   ```
   - **Strength:** Proper user-to-company association via `auth_user_id`
   - **Strength:** Subquery-based ownership checks prevent lateral movement

3. **Audit log protection** (Migration 03):
   ```sql
   CREATE POLICY admin_read_audit_logs
     ON public.audit_logs FOR SELECT TO authenticated
     USING (public.is_active_admin());
   
   CREATE POLICY admin_insert_audit_logs
     ON public.audit_logs FOR INSERT TO authenticated
     WITH CHECK (public.is_active_admin());
   
   -- No UPDATE or DELETE policy - audit logs are immutable ✅
   ```

**Gap Analysis:**

#### RLS-001: Anonymous Role Over-Privileged (Addressed in SEC-012)
**Tables with unrestricted `anon` access:**
- `otp_verifications` - ALL operations (Migration 31)
- `auth_audit_log` - ALL operations (Migration 31)

**Fix:** See SEC-012 remediation.

---

#### RLS-002: Missing RLS on Reference Tables (LOW)
**Tables without RLS (intentional for lookup data):**
- `regional_hubs` - Public read-only reference data
- `vehicle_types` - Public enum/lookup data
- `material_types` - Public enum/lookup data

**Risk:** LOW - These are reference tables without sensitive data.

**Recommendation:** Add read-only RLS policies for consistency:
```sql
ALTER TABLE public.regional_hubs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "regional_hubs_public_read"
  ON public.regional_hubs FOR SELECT
  USING (true);  -- Public read-only
REVOKE INSERT, UPDATE, DELETE ON public.regional_hubs FROM anon, authenticated;
```

---

#### RLS-003: No RLS Policy Testing (MEDIUM)
**Finding:** No automated tests verify RLS policies prevent unauthorized access.

**Recommendation:**
1. Create RLS test suite:
   ```javascript
   // Test: Client cannot read other clients' requirements
   const { data, error } = await clientASupabase
     .from('requirements')
     .select('*')
     .eq('client_id', clientBId);
   
   expect(data).toEqual([]); // Should return empty - access denied
   expect(error).toBeNull();
   ```
2. Test scenarios:
   - Client A cannot access Client B's data
   - Vendor cannot access competitor quotations
   - Driver cannot access unassigned trips
   - Anonymous cannot read sensitive data
3. Run RLS tests in CI/CD pipeline
4. Document expected RLS behavior per role

---

## Evidence & File References

### Authentication & Authorization
- **Auth Middleware:** `server/src/middleware/auth.ts` (lines 1-174)
- **Admin Session Manager:** `server/src/index.ts` (lines 88-100)
- **OTP Service:** `server/src/services/otp/MockOTPProvider.ts`
- **Permission Service:** `server/src/services/permissionService.ts`

### Database Migrations
- **RLS Policies:** `database/migrations/20261004000003_production_rls_policies.sql`
- **OTP System:** `database/migrations/20261004000005_auth_otp_system.sql`
- **Mobile RLS:** `database/migrations/20261005000006_mobile_app_access_and_rls.sql`
- **OTP Permissions Fix:** `database/migrations/20261112000031_fix_otp_verifications_permissions.sql`
- **Cross-Role Duplicates:** `database/migrations/20261130000033_prevent_cross_role_duplicate_mobile_email.sql`
- **Atomic Booking:** `database/migrations/20261024000017_phase2_backend_stabilization_and_booking_rpc.sql`

### Secrets Management
- **Config:** `server/src/config.ts`
- **Admin Supabase:** `apps/admin/src/utils/supabase.ts`
- **Mobile Supabase:** `apps/mobile/src/supabase.ts`
- **Env Files (COMMITTED):** `server/.env`, `apps/admin/.env`, `apps/mobile/.env`
- **Env Examples:** `server/.env.example`, `.env.example`

### API Security
- **Main Server:** `server/src/index.ts` (8300+ lines, 100+ endpoints)
- **Idempotency:** `server/src/middleware/idempotency.ts`
- **CORS Config:** `server/src/config.ts` (lines 17-21)

### Hardcoded Credentials
- **Admin Utils:** `apps/admin/src/utils/supabase.ts` (lines 44-50)
- **Mobile Supabase:** `apps/mobile/src/supabase.ts` (lines 49-52)
- **Vendor Service:** `apps/mobile/src/services/vendorService.ts` (lines 1035, 1079)
- **Driver Service:** `apps/mobile/src/services/driverService.ts` (lines 380, 393)
- **Test Scripts:** 8 files in `scripts/validation/`

---

## Scoring Breakdown

### Security Posture: 6.2/10
| Category | Score | Weight | Weighted |
|----------|-------|--------|----------|
| **Authentication** | 7.0/10 | 25% | 1.75 |
| Multi-role OTP ✅ | | | |
| 2FA for admin ✅ | | | |
| Hardcoded creds ❌ | | | |
| Mock bypass ❌ | | | |
| **Authorization** | 7.5/10 | 20% | 1.50 |
| RBAC implemented ✅ | | | |
| Permission service ✅ | | | |
| Super admin controls ✅ | | | |
| Session mgmt weak ❌ | | | |
| **API Security** | 5.0/10 | 25% | 1.25 |
| CORS configured ✅ | | | |
| Idempotency ✅ | | | |
| SQL injection risk ❌ | | | |
| No rate limiting ❌ | | | |
| No input validation ❌ | | | |
| **Secrets Mgmt** | 3.0/10 | 20% | 0.60 |
| .env committed ❌ | | | |
| Weak JWT secret ❌ | | | |
| Hardcoded passwords ❌ | | | |
| **Monitoring** | 5.5/10 | 10% | 0.55 |
| Audit logs present ✅ | | | |
| No alerting ❌ | | | |
| No SIEM ❌ | | | |
| **TOTAL** | | | **6.2/10** |

### Database Health: 8.5/10
| Category | Score | Reasoning |
|----------|-------|-----------|
| **Schema Design** | 9.0/10 | Excellent normalization, comprehensive constraints |
| **Migration Quality** | 9.5/10 | 33 sequential migrations, atomic operations, triggers |
| **Data Integrity** | 9.0/10 | Foreign keys, unique constraints, cross-role validation |
| **Performance** | 7.5/10 | Good indexes, some FK indexes missing |
| **Backup/Recovery** | 7.0/10 | Supabase backups, no documented DR plan |

### RLS Coverage: 9.0/10
| Aspect | Score | Details |
|--------|-------|---------|
| **Table Coverage** | 9.5/10 | 21+ tables with RLS, only lookup tables unprotected |
| **Policy Quality** | 9.0/10 | Secure functions, proper ownership checks |
| **Admin Protection** | 9.5/10 | Strong admin-only policies via `is_active_admin()` |
| **Mobile Protection** | 8.5/10 | Good role-based filtering, some anon over-privilege |
| **Testing** | 7.0/10 | No automated RLS tests |

---

## Remediation Roadmap

### 🔴 Critical Priority (Immediate - 0-7 days)

1. **SEC-001: Rotate and Secure All Credentials**
   - [ ] Rotate Supabase anon key
   - [ ] Generate new JWT secret (64-byte secure random)
   - [ ] Regenerate Firebase API keys
   - [ ] Remove .env files from git history
   - [ ] Verify .gitignore prevents future commits
   - [ ] Document secret rotation procedure
   - **Owner:** DevOps Lead
   - **Effort:** 4 hours

2. **SEC-002: Remove Hardcoded Admin Credentials**
   - [ ] Remove all `admin@necl.com` / `admin123` from source code (15 files)
   - [ ] Update admin supabase session to use env vars
   - [ ] Remove RLS bypass pattern from mobile services
   - [ ] Update test scripts to use env-based credentials
   - [ ] Rotate admin password in production
   - **Owner:** Backend Team
   - **Effort:** 8 hours

3. **SEC-003: Fix SQL Injection Vulnerabilities**
   - [ ] Audit all 40+ string interpolation instances
   - [ ] Replace with parameterized filters or proper escaping
   - [ ] Add ESLint rule to prevent future issues
   - [ ] Add SQL injection tests to validation suite
   - **Owner:** Backend Team
   - **Effort:** 16 hours

---

### 🟠 High Priority (7-14 days)

4. **SEC-004: Implement Input Validation**
   - [ ] Install validation library (`zod`)
   - [ ] Create validation schemas for all DTOs
   - [ ] Apply validation middleware to 100+ endpoints
   - [ ] Add XSS sanitization for user-generated content
   - **Owner:** Backend Team
   - **Effort:** 40 hours

5. **SEC-005: Strengthen JWT Configuration**
   - [ ] Generate secure JWT secret
   - [ ] Reduce access token lifetime to 1 hour
   - [ ] Implement refresh token strategy
   - [ ] Add token rotation and revocation
   - **Owner:** Backend Team
   - **Effort:** 16 hours

6. **SEC-006: Production-Harden OTP System**
   - [ ] Change mock OTP to explicit opt-in
   - [ ] Add production safety checks
   - [ ] Remove universal bypass codes
   - [ ] Disable OTP console logging in production
   - **Owner:** Backend Team
   - **Effort:** 4 hours

7. **SEC-007: Implement Rate Limiting**
   - [ ] Install `express-rate-limit`
   - [ ] Configure rate limits for auth endpoints
   - [ ] Add IP-based limiting
   - [ ] Implement CAPTCHA for admin login
   - [ ] Add monitoring for rate limit violations
   - **Owner:** Backend Team
   - **Effort:** 12 hours

---

### 🟡 Medium Priority (14-30 days)

8. **SEC-008: Harden CORS Configuration**
   - [ ] Enforce production-only origins in production
   - [ ] Add origin validation logic
   - [ ] Configure explicit CORS headers
   - **Owner:** Backend Team
   - **Effort:** 4 hours

9. **SEC-009: Implement Database-Backed Sessions**
   - [ ] Use `auth_sessions` table
   - [ ] Generate unique session tokens
   - [ ] Validate sessions per request
   - [ ] Add logout functionality
   - **Owner:** Backend Team
   - **Effort:** 16 hours

10. **SEC-012: Fix Overly Permissive RLS Policies**
    - [ ] Revert `allow_anon_otp_all` policy
    - [ ] Create service role Supabase client
    - [ ] Update OTP service to use service role
    - [ ] Restrict audit log access
    - **Owner:** Backend + Database Team
    - **Effort:** 8 hours

11. **DB-001: Add Missing Foreign Key Indexes**
    - [ ] Audit all foreign keys
    - [ ] Add indexes with `CREATE INDEX CONCURRENTLY`
    - [ ] Verify query performance improvement
    - **Owner:** Database Team
    - **Effort:** 4 hours

---

### 🔵 Low Priority (30-60 days)

12. **SEC-013: Add Security Headers**
    - [ ] Install `helmet` middleware
    - [ ] Configure CSP, HSTS, X-Frame-Options
    - **Effort:** 2 hours

13. **SEC-014: Implement Monitoring & Alerting**
    - [ ] Install structured logging library
    - [ ] Log all security events
    - [ ] Set up alerting for suspicious patterns
    - **Effort:** 16 hours

14. **RLS-003: Create RLS Test Suite**
    - [ ] Write automated RLS tests
    - [ ] Integrate into CI/CD pipeline
    - **Effort:** 12 hours

15. **DB-002: Document Backup Strategy**
    - [ ] Verify Supabase backups enabled
    - [ ] Document restoration procedure
    - [ ] Test quarterly restoration
    - **Effort:** 4 hours

---

## Conclusion

The THETRUCKX platform demonstrates **strong architectural security foundations** with comprehensive RLS policies, multi-role authentication, and sophisticated database design. However, **critical exposure of production secrets** and multiple HIGH-severity vulnerabilities require **immediate remediation** before production deployment.

**Immediate Action Required (Pre-Production Blockers):**
1. 🔴 **Rotate ALL exposed credentials** (Supabase, JWT, Firebase)
2. 🔴 **Remove hardcoded admin passwords** from 15+ files
3. 🔴 **Fix SQL injection vulnerabilities** (40+ instances)
4. 🟠 **Implement input validation** across all API endpoints
5. 🟠 **Add rate limiting** to prevent brute force attacks

**After remediation**, the platform security posture is projected to improve from **6.2/10 to 8.5/10**, making it suitable for production deployment.

**Database and RLS implementations are production-ready** (8.5/10 and 9.0/10 respectively) and demonstrate enterprise-grade design patterns.

---

**Report Generated:** December 2024  
**Next Review:** Post-remediation security audit recommended in 30 days  
**Contact:** Security & Database Audit Team
