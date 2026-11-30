# Project Audit Report

## Scope Audited
- `apps/admin/src/` & `apps/admin/public/`
- `apps/mobile/src/`, `apps/mobile/assets/`, & `apps/mobile/App.tsx`
- `server/src/` & `server/prisma/`
- `database/migrations/` & `scripts/`
- `package.json` & `tsconfig.json` / `vite.config.ts` / `vitest.config.ts` across all workspaces

## Key Findings

1. **Unused Components**:
   - `apps/admin/src/components/common/HubNavigationHeader.tsx` — orphaned after admin sidebar simplification.
   - `apps/mobile/src/components/VehicleThumbnail.tsx` — never imported anywhere in `apps/mobile`.
2. **Unused & Duplicate Assets (~3.3 MB)**:
   - Duplicate copies of `dashboard-hero-truck.jpg` (755.8 KB) and `login-highway-truck.jpg` (525.5 KB) in both `apps/admin/public/` and `apps/admin/src/assets/images/`, all unreferenced.
   - `apps/admin/src/assets/images/trucks-logo-transparent.png` (215.5 KB) — unreferenced.
   - 5 unused assets in `apps/mobile/assets/` (`necl-splash-bg-clean.jpg`, `favicon.png`, `trucks-logo-header.png`, `trucks-logo-mark.png`, `trucks-logo.png`).
3. **Stale Mobile Snapshot Tests (4 files)**:
   - 4 test files in `apps/admin/src/components/` asserted pre-redesign mobile UI strings and failed 56 assertions.
4. **Unused Dependency**:
   - `@vitejs/plugin-react-swc` in `apps/admin/package.json` (both `vite.config.ts` and `vitest.config.ts` use `@vitejs/plugin-react`).
5. **Root Structural Clutter**:
   - Loose root-level components (`LoginScreen.tsx`, `TwoFactorScreen.tsx`, `DashboardScreen.tsx`, `BrandLogo.tsx`, `DateRangePicker.tsx`, `GlobalSearchModal.tsx`, `NotificationsDrawer.tsx`) sat directly in `apps/admin/src/components/`, and `index.css` / `theme.css` sat at `apps/admin/src/`.
6. **Monolithic Files & Modularization**:
   - Extracted `server/src/utils/fileStorage.ts`, `server/src/middleware/idempotency.ts`, and `server/src/middleware/auth.ts` from `server/src/index.ts`.
   - Fixed all 7 TypeScript errors across `scripts/` (`create-test-requirement.ts`, `test-admin-sync.ts`, `verify-delete-user-and-registration-flow.ts`, `verify-direct-mobile-fallback.ts`, `test-client-instant-approval.ts`, `verify-client-vendor-driver-auth.ts`, `test-welcome-notification.ts`) via relative path fixes and root `tsconfig.json` `paths` mapping.
   - `server/src/index.ts` routes and `apps/mobile/App.tsx` remain preserved to maintain 100% compatibility with existing `fs.readFileSync`-based integration tests.
