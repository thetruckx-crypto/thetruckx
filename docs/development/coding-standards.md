# Coding Standards

1. **Component Naming**: PascalCase for React/React Native components (`VendorDocumentApprovals.tsx`, `ClientDashboardScreen.tsx`).
2. **Services & Utilities**: camelCase with clear domain suffix (`vehicleService.ts`, `vendorDocHelpers.ts`, `idGenerator.ts`).
3. **Types**: Defined in `types.ts` (mobile) or co-located interfaces in domain modules.
4. **Styling (Admin)**: Use CSS classes and CSS variables in `apps/admin/src/styles/theme.css` and `apps/admin/src/styles/index.css`. Do not use Tailwind utility classes unless Tailwind is explicitly installed.
5. **Lazy Loading**: Route-level admin modules in `apps/admin/src/App.tsx` should use `React.lazy()`.
6. **No Mock Data in Production**: All KPIs, tables, and workflows must source from Supabase or `server` APIs.
7. **Test Isolation**: Keep tests co-located with their domain module (`*.test.ts` / `*.test.tsx`), and ensure `_cleanup_review/` stays excluded from `vitest.config.ts` and `.gitignore`.
