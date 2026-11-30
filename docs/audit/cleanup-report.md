# Cleanup Report

All 16 confirmed unused, duplicate, or deprecated files were safely moved to `_cleanup_review/` rather than permanently deleted.

See [`_cleanup_review/audit_report.md`](../../_cleanup_review/audit_report.md) for the complete item-by-item inventory.

## Summary by Category
- **Unused Components (2)**: `HubNavigationHeader.tsx` (admin), `VehicleThumbnail.tsx` (mobile)
- **Unused & Duplicate Assets (10, ~3.3 MB)**: 5 admin images (`dashboard-hero-truck.jpg` x2, `login-highway-truck.jpg` x2, `trucks-logo-transparent.png`), 5 mobile images (`necl-splash-bg-clean.jpg`, `favicon.png`, `trucks-logo-header.png`, `trucks-logo-mark.png`, `trucks-logo.png`)
- **Deprecated Stale Tests (4)**: `ClientDashboardScreen.test.ts`, `ShipmentsAndBookingsModules.test.ts`, `VendorDashboardAndMobileRedesign.test.ts`, `TheTruckxMobileAuthModule.test.ts`
- **Unused Dependencies Removed (1)**: `@vitejs/plugin-react-swc` removed from `apps/admin/package.json`
- **Build & Test Isolation**: Added `_cleanup_review/` to `.gitignore` and `apps/admin/vitest.config.ts` `exclude` list.
