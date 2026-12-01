# Requirements Document

- **Feature / workflow:** `bookings-multi-trip-redesign` (spec type: feature; iteration 2 — revised to resolve design-review findings 1–9)
- **Target:** `apps/admin` (React 18.3 + Vite 6 + TypeScript 5.7, Supabase JS, Vitest, lucide-react)
- **Component under redesign:** `apps/admin/src/components/bookings/BookingsModule.tsx` (~5,059 lines)
- **Status:** Requirements restructured into standard spec format; content of iteration 2 preserved in full.

---

## Introduction

The Bookings & Multi-Trip Operations page (`BookingsModule.tsx`, routed at `/admin/bookings` and `/admin/bookings/:id` in `App.tsx`) is the admin console for confirmed freight bookings. The user goal of this feature is to **redesign the page with a clean, modern, enterprise-grade UI/UX** — layout, spacing, KPI cards, filters, status tabs, booking table, empty states, alignment, and responsive behavior — making **Create Booking the single primary CTA** and organizing all other actions properly, while **preserving all existing functionality, Supabase/API integrations, real data, and workflows**. The redesign is presentation- and interaction-layer only: the data layer and all existing workflows, endpoints, and field mappings are **frozen**. No backend, schema, or `CreateBooking.tsx` page changes are in scope (see Out of Scope).

The component has grown to ~5,059 lines with heavy inline styling, duplicated filter mechanisms (status dropdown + status tabs + clickable KPI cards), a non-functional free-text date-range filter, cosmetic-only bulk actions, inconsistent pagination (page 1 shows 5 of 10 rows), and no reuse of the shared `common/` components (Skeleton, ToastContainer, DateRangePicker). This document enumerates the functional and non-functional requirements, the UI/UX design standards, the enumerated consistency fixes, the test contracts that must keep passing, and the acceptance criteria for the redesign.

The page currently implements: real Supabase-backed data loading (backend API gateway `/database/bookings` first, Supabase direct fallback with enrichment joins), five KPI cards fed by parallel head-count queries (but currently overwritten by list-derived counts in the default ALL view — see Requirement 2), a five-filter toolbar (search, status, client, payment, date-range), status tabs with live counts, a paginated and column-configurable data table with row selection, expandable inline detail rows, per-row action menus, a full-booking-detail drawer with the dual-weighbill document workflow and trip assignment, a 5-step Create Booking wizard, a multi-trip operations modal, and an administrative emergency direct-booking bypass. All of these are preserved and restyled; the enumerated inconsistencies are fixed.

---

## Requirements

Each requirement below carries the original FR identifiers (FR-x.y) so every iteration-2 constraint remains traceable. Acceptance criteria retain their global AC-1..AC-23 numbering; an index in Appendix B maps each AC to its requirement.

### Requirement 1: Page layout & shell (FR-1)

- **FR-1.1** The system shall render the page in the order: hero header (breadcrumb "Operations > Bookings", title "Bookings & Multi-Trip Operations", description, primary CTA), KPI row, filter toolbar, active-filter chips strip, status tab sub-bar, data table, pagination row — preserving the current section sequence (evidence: sections 1–6 at ≈ lines 1419, 1643, 1771, 1918, 2067, 3060).
- **FR-1.2** The system shall render each section with the shared `directory-*` CSS classes already used by `ClientDirectory.tsx`, `RequirementsModule.tsx`, and `QuotationsModule.tsx`, replacing the current mixed inline-style/class approach with class-based styling for all structural layout (spacing, alignment, grid).
- **FR-1.3** The system shall keep the module routable at `/admin/bookings` and `/admin/bookings/:id` with the existing `onNavigateToDetail` prop contract and the `:id` → detail-drawer deep-link behavior (App.tsx ≈ lines 1454–1473; module ≈ lines 640–673).

#### Acceptance Criteria

- **AC-12:** `/admin/bookings/:id` deep link opens the detail drawer for that booking; closing the drawer cleans the URL (current behavior, ≈ lines 674–679).

### Requirement 2: KPI cards — head-count queries as the single authoritative source (FR-2)

- **FR-2.1 (amended, resolves review finding 1)** The system shall display five KPI cards (Total Bookings, Confirmed, In Progress, Completed, Cancelled) bound to `dbKpis`. The five head-count queries in `fetchRealStats` (total, CONFIRMED, IN_PROGRESS, COMPLETED, CANCELLED, all `{ count: "exact", head: true }`, parallel via `Promise.all`) are the **single authoritative KPI source**. The list-derived `setDbKpis` overwrite in `fetchRealBookings` (≈ lines 577–590) is **removed** as part of this redesign — it makes KPI values depend on the active status filter, which is precisely one of the inconsistencies being fixed. No estimated, hardcoded, or percentage-inflated values shall be shown (redesign test bans fake strings). KPI values shall not change when the active status filter, tab, or any other filter changes, nor on refetch.
- **FR-2.2** Each KPI card shall be clickable and filter the table to its status (current behavior, ≈ lines 1649–1765) with a clear selected state (accent border + focus ring); clicking the active card again shall deselect (return to ALL).
- **FR-2.3 (extended, resolves review finding 3)** Exactly one of {KPI card, status tab} shall own the status selection at any time — the redesign consolidates `activeTab` and `statusFilter` into a single status-selection source (see A2) so the controls never disagree. **Fetch/filter rule: `fetchRealBookings` shall always fetch the complete, unfiltered booking list — the `statusFilter` dependency is removed from its callback, the Tier-1 client-side status filter (≈ line 459) and the Tier-2 `.eq("booking_status", statusFilter)` clause (≈ line 478) are removed.** All status filtering — tab, KPI card, and any retained control — is applied client-side in the `filteredBookings` predicate over the full in-memory list. No filter or tab interaction shall trigger a network fetch.
- **FR-2.4** While KPI counts load, each card shall show a skeleton placeholder rather than the literal "…".

#### Acceptance Criteria

- **AC-2:** KPI values equal the exact head-count query results for each status and **remain so with any status tab/filter active — KPI values do not change when the list is refetched or filtered**; no percentage or mock strings render (redesign test bans remain green).
- **AC-22 (finding 1):** Switching tabs, clicking KPI cards, or changing any filter produces no change in the five rendered KPI values; the values remain the head-count query results after a refetch.
- **AC-23 (finding 3):** Switching between tabs does not produce a network request — the table updates from in-memory data (verifiable by network inspection / mocked-fetch call count in tests).

### Requirement 3: Filter toolbar, search, and status tabs — single status control (FR-3)

- **FR-3.1** The system shall provide search matching booking reference, client company name, route summary, vehicle number, and driver name (current predicate, ≈ lines 704–710), debounced ≤ 300 ms, with a clear (X) affordance.
- **FR-3.2** The system shall provide client and payment-status filters as accessible `<select>`s with the existing option sets (Appendix A, §A.2), and changing any filter shall reset pagination to page 1 (current behavior, ≈ lines 1805–1826). The status `<select>` is removed (FR-3.5/A2).
- **FR-3.3 (revised, resolves review finding 4)** **The date-range control shall actually filter bookings by date.** The current free-text input (≈ line 1842) is not applied in the `filteredBookings` predicate; the redesign replaces it with a **styled `<select>` with exactly five options — All Time, Today, Last 7 Days, Last 30 Days, Last 90 Days** — applied in the extracted filter predicate on `created_at` (inclusive; upper bound is end-of-today; lower bound is start-of-today minus N−1 days). The shared `DateRangePicker` from `components/common/` is **not used** — its preset set is `all_time/today/yesterday/this_week/last_week/this_month/last_month/this_year/last_year` (no Last 7/30/90-days options), and extending a component shared with other modules is not warranted for this change. Free-text date entry is removed. Default selection is All Time.
- **FR-3.4** The active-filter chips strip shall list every applied filter (search, status, client, payment, date preset) with per-chip removal and "Clear All" (current behavior preserved, ≈ line 1918), and the date chip shall show the preset label (e.g. "Date: Last 30 Days").
- **FR-3.5 (revised, resolves review findings 2 and 5)** Status tabs shall show live counts `All (N) / Confirmed (N) / In Progress (N) / Completed (N) / Cancelled (N)` (string contract: `All ({dbKpis.total})` etc.) and are the **single status-switching control**; the toolbar status `<select>` is **removed** — no status dropdown exists anywhere in the toolbar (on mobile, the scrollable tab pill row of Requirement 11 is the control). The consolidated status-selection state shall retain the identifier `statusFilter` (string contract, redesign test ≈ line 38). The one authorized test amendment is recorded in Appendix A, §A.6.
- **FR-3.6** Every filter shall compose with every other filter (AND semantics), applied client-side over the complete in-memory booking list (per FR-2.3); no filter can narrow the data another filter operates on.

#### Acceptance Criteria

- **AC-3:** Search across reference/client/route/vehicle/driver matches the current predicate semantics; searching "XYZZY" with no match shows the no-results empty state with Clear-all.
- **AC-4:** Date filter (e.g. "Last 30 Days") reduces the table to bookings with `created_at` within 30 days; removing the chip restores the full list.
- **AC-5:** Each status tab filters correctly and its count matches the corresponding KPI; clicking a KPI card activates the same tab; **no status dropdown exists in the toolbar — tabs are the single status control**.

### Requirement 4: Booking table & pagination (FR-4)

- **FR-4.1** The system shall render the nine configurable columns with the exact current headers (string contract): Booking Reference, Client Company, Route Summary, Total Trips, Assigned Vehicle / Driver, Booking Status, Payment Status, Last Updated, Actions — plus leading expand and select columns; sticky Actions column on horizontal scroll (current, ≈ lines 2297–2360).
- **FR-4.2** The system shall keep the columns-visibility modal ("Table Columns Configuration", ≈ line 5191) with per-column toggles, applied immediately, with Actions always visible (non-hideable) and at least one data column remaining visible.
- **FR-4.3** Row interactions shall be preserved: row click opens detail drawer, expand chevron toggles the inline row, checkbox toggles selection, reference copy button copies to clipboard with toast, trips pill opens the multi-trip modal.
- **FR-4.4** Pagination shall be fixed to a constant page size: page 1 with `itemsPerPage=10` shall show 10 items, not 5 (bug at ≈ line 731: `const limit = (page === 1 && itemsPerPage === 10) ? 5 : itemsPerPage;`). Page size options shall be 10 / 25 / 50; controls include First/Prev/Page indicator/Next/Last and an items-per-page selector; page bounds clamp when filters shrink the result set.
- **FR-4.5** The table shall render skeleton rows (shared `Skeleton` pattern) during loading, replacing the current absent/discontinuous loading presentation.

#### Acceptance Criteria

- **AC-6:** Pagination shows exactly `itemsPerPage` rows on every page including page 1; navigating Next/Prev/Page-size works; filters reset to page 1.

### Requirement 5: Empty, error, and loading states (FR-5)

- **FR-5.1** With zero bookings and no filters: an empty state with icon, "No bookings found", and a direct "Create Booking" CTA (the empty state currently lacks a create affordance, ≈ lines 2259–2263).
- **FR-5.2** With filters applied and no matches: "No bookings match your filters" with the applied filter chips repeated and a "Clear All Filters" action.
- **FR-5.3** On fetch failure: a retry-capable error state ("Failed to load bookings" + Retry button) instead of a silent empty list; the current `error` state exists but must be surfaced (state at ≈ line 150, message surfaced only in some paths).
- **FR-5.4** All sub-loads (trips in drawer, documents, multi-trip modal) shall show inline skeletons/spinners and inline empty texts as today (≈ lines 3470–3476).

#### Acceptance Criteria

- **AC-15:** Loading shows skeletons (KPI cards + table rows); fetch failure shows an error state with Retry that re-invokes the load.

### Requirement 6: Primary & secondary actions (FR-6)

- **FR-6.1** **Create Booking shall be the single visually dominant primary CTA** in the hero (orange `#F05A22`, `id="btn-create-booking"`) and shall remain the only filled/prominent button in the header; it opens the 5-step wizard at step 1 (current, ≈ lines 1586–1611). (String contract constraints, not layout specification — see Appendix A §A.6 preamble.)
- **FR-6.2** Secondary actions (Export CSV, Bulk Actions, Columns) shall be visually subordinate (outline buttons / toolbar icons) and grouped in one consistent toolbar region; tertiary/destructive-adjacent "Emergency Bypass" shall be visually separated and down-styled (warning outline, not filled) and gated behind its confirmation modal with required justification.
- **FR-6.3** The bulk-actions menu shall contain only actions with real effects: "Export Selected (N)" shall remain; **"Assign to Operations Queue" and "Refresh Selected Metadata" shall be removed** (they currently only show toasts, ≈ lines 1551–1583) — or, if the product wants them, they are out of scope of this redesign and must be backlog items with real implementations (see A3).
- **FR-6.4** Per-row action menu items shall remain: View Booking, Assign Vehicle & Driver, View Trips, Update Status, Cancel Booking (string contract), rendered via an accessible dropdown (keyboard focusable, closes on outside click / scroll / Escape — current close-on-click/scroll behavior preserved, ≈ lines 187–196).

#### Acceptance Criteria

- **AC-7:** Selecting rows and "Export Selected (N)" downloads a CSV with the current headers; with 0 selected it toasts "Please select at least one booking row."; the bulk menu contains no non-functional actions.
- **AC-8:** Row actions View Booking / Assign Vehicle & Driver / View Trips / Update Status / Cancel Booking all function as today (drawer opens, assign flow reachable, trips modal opens, status change persists to DB and refreshes, cancel confirms and persists CANCELLED).
- **AC-13:** Create Booking is the only filled/orange button in the header; Export/Bulk/Columns are outline or icon buttons; Emergency Bypass is visually separated and warning-styled.

### Requirement 7: Multi-Trip Operations presentation (FR-7)

- **FR-7.1** Multi-trip bookings shall be represented in the table by the trips pill (`completed/total`, ≈ line 2505) plus a per-booking progress bar in the expanded row (≈ line 2683), both preserved.
- **FR-7.2** The expanded inline row shall retain: Requirement ID, Accepted Quote ID, Confirmed At, Trip Completion bar, full pickup/destination address cards, vehicle/driver summary, and "View Full Details" / "Manage Trips" quick actions (≈ lines 2650–2732), restyled to the shared design system.
- **FR-7.3** The Multi-Trip Operations modal shall retain the trip list (trip code, status, vendor rate, started at, vehicle, driver), "+ Add Multi-Trip Leg", and "Trip Progress:" (string contract), restyled for alignment and density; trip rows shall align into a proper mini-table with consistent column alignment.
- **FR-7.4** When a booking has > 1 total trips, the trips pill and expanded row shall visually indicate "multi-trip" (badge/label); single-trip bookings show a plain single-trip indicator.

#### Acceptance Criteria

- **AC-9:** Expanded row shows Requirement ID, Accepted Quote ID, Confirmed At, trip progress, addresses, vehicle/driver; "View Full Details" opens the drawer; "Manage Trips" opens the modal.

### Requirement 8: Detail drawer, documents, and assignment (preserve + restyle) (FR-8)

- **FR-8.1** All detail-drawer functionality shall be preserved verbatim: trips list, status update (booking), payment status update, quote/vendor metadata, and the `:id` deep-link sync.
- **FR-8.2** The document workflow shall be preserved: five tabs (DUAL_WEIGHBILL, CLIENT, DRIVER, VENDOR, UNLOADING), categorized document lists, preview modal, verify, reject-with-reason (modal, not prompt), and the discrepancy-resolution modal with its four actions (RESOLVE_MATCH / ACCEPT_CLIENT_WEIGHT / ACCEPT_DRIVER_WEIGHT / REJECT_AND_REQUEST_REUPLOAD) and resolved-weight input.
- **FR-8.3** Trip assignment shall be preserved: vendor/vehicle/driver chained selects with the APPROVED + `eligible_for_operations` vehicle guard and APPROVED + active driver guard (ISS-016), the "Send Assignment Request to Vendor" alternative flow, and admin approve/reject of vendor submissions. **The `window.prompt` used for assignment-rejection reason (≈ line 1352) shall be replaced by a small reason modal** consistent with the document-rejection modal.
- **FR-8.4** All notification and audit writes (Appendix A, §A.1) shall be preserved unchanged, including fire-and-forget `.catch(() => {})` semantics for push notifications and awaited audit inserts.

#### Acceptance Criteria

- **AC-10:** Detail drawer preserves trips load, booking/payment status updates, quote metadata, document tabs + preview + verify + reject-with-reason + discrepancy resolution, and trip assignment incl. compliance guards; the vendor-assignment-rejection reason is captured via modal, not `window.prompt`.

### Requirement 9: Create Booking wizard (FR-9)

- **FR-9.1** The 5-step wizard (Client → Requirement → Quotation → Details → Review) shall be preserved with its real data loads, validation, insert flow, requirement BOOKED flip, and success toast + list refresh (≈ lines 4714–5050). Internal step logic is out of scope; only container styling, spacing, step indicator, and alignment are in scope.
- **FR-9.2** Wizard navigation (Back/Next, disabled Next until step valid, "Confirm & Create Booking" on step 5) and the progress bar (≈ line 4743) shall be preserved and restyled consistently.
- **FR-9.3** The wizard modal shall be reachable from both the hero CTA and the empty-state CTA (FR-5.1); the standalone `/admin/bookings/new` page (`CreateBooking.tsx`) shall remain routed and unchanged (out of scope), reachable via its existing route.

#### Acceptance Criteria

- **AC-11 (shared with Requirement 10):** Create Booking CTA opens the 5-step wizard; completing it inserts a booking, marks the requirement BOOKED, toasts, and refreshes; emergency bypass with empty justification is blocked, with justification it POSTs to `/api/bookings/emergency-direct-create` and refreshes on success.

### Requirement 10: Emergency bypass (FR-10)

- **FR-10.1** The Emergency Direct Booking Bypass shall be preserved: warning-styled entry, "Administrative Emergency Direct Booking Bypass" modal, required justification (`emergencyJustification`), POST to `/api/bookings/emergency-direct-create` with admin session token, success/error handling, and list refresh on success. Only its visual placement/styling changes (visually separated, down-styled vs the primary CTA).

#### Acceptance Criteria

- **AC-11:** (see Requirement 9 — the emergency-bypass half of AC-11 tests this requirement.)

### Requirement 11: Responsive behavior (FR-11)

- **FR-11.1 Mobile (< 768 px):** the table is replaced by the `bookings-mobile-cards` card list (current, ≈ line 2769) — restyled cards with reference, client, route, status/payment pills, trips progress, and an actions affordance (menu button); KPIs become a 2-column grid or horizontal scroll row; filter toolbar collapses into a single search field + "Filters" disclosure that expands the remaining filters; tabs become a horizontally scrollable pill row.
- **FR-11.2 Tablet (768–1023 px):** KPI grid 2+3 or 3+2; table hides lower-priority columns by default (Route Summary and Last Updated collapse into the expandable row); hero CTA remains visible.
- **FR-11.3 Desktop (1024–1535 px):** full layout as Requirement 1; KPI row of 5; all columns available via column config.
- **FR-11.4 Wide (≥ 1536 px):** content max-width consistent with sibling modules; no stretched full-bleed table.
- **FR-11.5** Modals (wizard, multi-trip, columns, discrepancy, rejection, preview) shall be usable at all breakpoints (max-height with internal scroll, ≥ 92% width cap as today, ≈ line 4717) and close on overlay click / X / Escape.

#### Acceptance Criteria

- **AC-14:** At 375 px the mobile card list renders (no table), filters collapse behind a Filters disclosure, KPIs fit without horizontal page scroll; at 1440 px the full 9-column table with sticky actions renders.

### Requirement 12: Real data & integration freeze (FR-12)

- **FR-12.1** All data shall come exclusively from the existing Supabase services, `/database/bookings` API, `/notifications/send-push`, and `/api/bookings/emergency-direct-create`. No mock, seeded, or baseline-array data rendering shall be introduced; `BASELINE_ENTERPRISE_BOOKINGS` stays an empty array (string contract).
- **FR-12.2** No database schema changes, no new RPCs, no changes to service function signatures (`documentWorkflowService.*`, `apiFetch` usage, Supabase query shapes and field mappings in Appendix A §A.1) unless a functional requirement explicitly depends on one — and then only via a noted, reviewable exception.
- **FR-12.3** Field mappings and display formatting (reference via `formatBookingReference`, `formatDateShort`, `formatDateTime`, avatar initials, location shortening) shall be preserved; date/time rendering shall be consistent across all columns and modals (see UI fix 6).
- **FR-12.4 (resolves review finding 7)** The `necl_cached_bookings` localStorage write/remove in `fetchRealBookings` (≈ lines 564–575) is dead code — it has no read path anywhere in the app — and shall be **removed**. No client-side booking cache shall be introduced as a replacement.

#### Acceptance Criteria

- **AC-1:** With the redesigned module, `/admin/bookings` loads bookings via `/database/bookings` and, when that endpoint fails, via the Supabase direct fallback — verifiable in code review and by network inspection (no fetch calls other than Appendix A §A.1's).
- **AC-16:** All dates render via the shared formatters; "Last Updated" is date+time; column dates are date-only.

### Requirement 13: Non-functional requirements (NFR-1..NFR-6)

- **NFR-1 Performance:** First meaningful render of the list within 2 s on the existing data tier — **measured in staging via the browser DevTools network/performance panel on a cold load** (manual checklist item); KPI head-count queries remain parallel (Promise.all); no additional sequential queries introduced per row. Debounced search (FR-3.1) must not re-trigger fetches. Tab/filter switching performs no network requests (FR-2.3, AC-23).
- **NFR-2 Consistency:** All page-level styling uses the `directory-*` / `bk-*` shared class system (as in `ClientDirectory.tsx`); inline styles are eliminated for structural layout (data-driven inline values like status colors are acceptable).
- **NFR-3 Accessibility:** All interactive elements keyboard reachable; dropdowns/menus closable with Escape; visible focus states on tabs, KPI cards, row actions, pagination; ARIA labels preserved (e.g. "Expand booking details", ≈ line 2398) and extended to new controls; status conveyed by text, not color alone.
- **NFR-4 Maintainability:** The redesigned page shall decompose `BookingsModule.tsx` into presentational subcomponents and extracted pure helpers (filter predicate, pagination slice, formatters, status maps) so each is unit-testable; the export `BookingsModule` and `Booking` interface must remain (test contract). No behavioral logic changes accompany the split.
- **NFR-5 No regressions:** `BookingsModule.test.tsx` passes unchanged and `BookingsModule.redesign.test.tsx` passes with the single authorized `'All Status'` assertion removal (Appendix A §A.6, AC-18); all other string contracts are honored by the new source layout, plus the new tests below.
- **NFR-6 Browser targets:** latest Chrome/Edge/Firefox on Windows; responsive verification at 375, 768, 1024, 1440, 1920 px widths.

#### Acceptance Criteria

- **AC-17:** Keyboard: Tab order traverses search → filters → tabs → table controls → pagination; Escape closes any open menu/modal; focus is visible on every control.
- **AC-18:** `BookingsModule.test.tsx` passes unchanged. `BookingsModule.redesign.test.tsx` passes with **exactly one authorized removal** — the `'All Status'` toolbar-select assertion (Appendix A §A.6) — and all other assertions (including `statusFilter`, `All Clients`, `All ({dbKpis.total})`, column headers, action-menu labels) unchanged; any other test changes must be additive.
- **AC-19:** New Vitest unit tests cover: filter predicate (status/client/payment/search/date), pagination slice (incl. page-1 = 10 items), status/payment color maps, reference and date formatters, CSV export builder, chip-strip derivation — as pure extracted functions (NFR-4).
- **AC-20:** New interaction tests (jsdom; mocking `supabase`/`apiFetch` as `BookingsModule.test.tsx` already mocks `../../utils/supabase`) cover: tab switching, search input, chip removal, columns modal toggling a column off/on, expand/collapse, bulk export with selection, action-menu open/select, wizard open/close, empty-state CTA opening the wizard.
- **AC-21:** Manual verification checklist (below) executed and recorded.

**Manual verification checklist (visual/responsive)**
- [ ] Layout at 375 / 768 / 1024 / 1440 / 1920 px — no overflow, no clipped pills, sticky actions aligned.
- [ ] KPI selected states, tab active states, focus rings.
- [ ] Expandable rows align across rows; progress bars render for 0/3, 2/3, 3/3 trips.
- [ ] All modals open/close at each breakpoint; internal scroll on short viewports.
- [ ] Cold-load first-meaningful-render ≤ 2 s, measured in staging via DevTools network/performance panel (NFR-1).
- [ ] Dark-on-light contrast of all status/pill colors meets WCAG AA on the page background.
- [ ] Drawer, document tabs, and preview render with real data in a staging session.
- [ ] Full E2E pass: create (wizard) → assign → documents verify/reject → discrepancy resolve → status updates → cancel — against staging, no console errors.

---

## UI/UX Design Standards

- **Spacing:** 8 px base grid; page gutter 24 px (desktop) / 16 px (mobile); section stack 16–24 px; card padding 16–20 px; table cell vertical padding 12–14 px (current rows are dense — keep enterprise density, do not inflate).
- **Typography:** Inter/system stack per the admin app; page title 22–24 px/700; section labels 11 px/800/uppercase/tracking; table header 12 px/700; body 13–13.5 px/500–600; KPI value 24–28 px/800. The current mixed 10/11/12/12.5/13/13.5 px inline sizes shall be normalized to this scale.
- **Alignment:** numeric columns (trips, KPI values) right- or center-aligned consistently (trips column already centered, ≈ line 2306); text columns left; action column right; all pills/badges share one height (22–24 px) and radius (6 px full-ish).
- **KPI card design:** icon tile (44 px, tinted per status), label, exact count, one-line descriptor; selected state = 2 px accent border + ring (current colors: orange #F05A22 total, emerald confirmed, amber in-progress, violet completed, rose cancelled — preserved).
- **Buttons:** one primary filled orange; outline buttons for secondary; icon-only buttons for table/toolbar utilities with 32–36 px hit areas; no duplicated button styles per region.
- **Color/status tokens:** booking status and payment status maps (`getStatusColor`, `getPaymentStatusColor`) are the single source; no ad-hoc hex values in row rendering.

---

## UI Consistency Fixes (enumerated, current → standard)

1. **Dual status-filter mechanisms** (status select + tabs + KPI cards writing to `activeTab`/`statusFilter`) → single source of truth; tabs are the control, KPI cards set the tab (A2).
2. **Non-functional date filter** (free-text, unapplied — ≈ lines 1842, 682–716) → functional preset filter applied in the predicate (FR-3.3).
3. **Page-1 shows 5 of 10 rows** (≈ line 731) → constant page size (FR-4.4).
4. **Fake bulk actions** ("Assign to Operations Queue", "Refresh Selected Metadata" — toast only) → removed (FR-6.3).
5. **Custom toast** (`toastMessage` + ad-hoc `setTimeout`) → shared toast presentation consistent with `ToastContainer` usage elsewhere in the admin app (the shared component is adopted for rendering; local state may drive it).
6. **Inconsistent date/time formats** (`formatDateShort`, `formatDateTime`, ad-hoc `toLocaleTimeString` with lowercase am/pm, ≈ line 2587) → all timestamps through the shared formatters, one format per context (date-only for columns, date+time for "Last Updated" and drawer).
7. **Inline-style sprawl** (~hundreds of style props duplicating `directory-*` classes, e.g. hero buttons ≈ lines 1509/1521 vs class present) → class-based styling only (NFR-2).
8. **`window.prompt` for assignment rejection** (≈ line 1352) → styled reason modal (FR-8.3).
9. **Loading states** ("..." in KPI, no table skeleton) → shared Skeleton components (FR-2.4, FR-4.5).
10. **Error state invisible** (error string set but not rendered as a distinct state) → explicit error state with retry (FR-5.3).
11. **Empty state lacks create CTA** → add (FR-5.1).
12. **CLIENT_ACCEPTED bookings only visible under ALL tab** (no tab; `Booking` union includes it, ≈ line 26; DB writes it from the quotation-acceptance RPC, migration 20261024000017 line 198) → decision A4 (default: keep 5 tabs, CLIENT_ACCEPTED counts under Total only; recommended follow-up to expose it in a tab — backlog).
13. **Sticky Actions column shadow/alignment on mobile cards** → verify alignment; cards use the same status maps, not re-decorated copies.

---

## Out of Scope

- Internal logic/steps of the `CreateBooking.tsx` page (only its route remains intact; styling of that page is not included).
- Backend/server code, API handlers, RPCs, and the emergency-direct-create endpoint behavior.
- Database schema, migrations, RLS, and new queries beyond what FR-3.3 requires (which uses existing `created_at`).
- Mobile app, client portal, vendor portal.
- New business features (e.g., new statuses, new bulk operations, saved filters, real backend for the removed cosmetic bulk actions — backlog if wanted).
- Sidebar/navigation changes in `AdminShell` (only consumption of existing badge behavior).

---

## Assumptions & Open Questions (with recommended defaults)

- **A1 (assumed):** "Redesign" means presentation/interaction layer only; every write path, notification, and audit trail is preserved byte-for-byte in effect. Rationale: user explicitly requires maintaining all functionality and integrations.
- **A2 (decision, confirmed by review):** Status selection is consolidated: **status tabs are the single control; the status `<select>` is removed from the toolbar (no mobile fallback select — the scrollable tab row serves mobile); KPI cards drive the tabs.** The consolidated state retains the identifier `statusFilter`. One test amendment is authorized (Appendix A §A.6, AC-18): removal of the `'All Status'` assertion.
- **A3 (decision):** Cosmetic bulk actions are removed rather than implemented. If product wants "Assign to Operations Queue", that is a new feature (backlog), not part of this redesign.
- **A4 (open question):** CLIENT_ACCEPTED-status bookings (created by the client-acceptance RPC) have no dedicated tab/KPI and appear only under ALL. **Recommended default:** keep the current five tabs in this redesign (string contract requires exactly these), and record a backlog item to add a "Pending Confirmation" tab/KPI in a follow-up (App.tsx already counts PENDING_CONFIRMATION for the sidebar badge, so the concept exists).
- **A5 (decision, resolves review finding 4):** The date filter is a styled `<select>` with exactly five options (All Time / Today / Last 7 / 30 / 90 Days) applied client-side on `created_at`. The shared `DateRangePicker` is not used and is not extended (its preset set differs); a custom calendar range remains out of scope (backlog if wanted).
- **A6 (assumed):** The 5-step in-module wizard remains the Create Booking entry (per redesign test contract); the `/admin/bookings/new` page stays routed for deep links from elsewhere. The two creation paths coexist as today.
- **A7 (assumed):** Vitest tests run in jsdom with `@testing-library` absent — interaction tests (AC-20) may need `jsdom` environment + minimal DOM helpers, or the lightweight addition of `@testing-library/react` as a devDependency; design phase to confirm the minimal viable choice. Recommended default: add `@testing-library/react` + `jsdom` devDependencies (test-only, no runtime impact).

---

## Glossary

- **KPI head-count queries:** The five parallel Supabase `select("id", { count: "exact", head: true })` queries in `fetchRealStats` (total + one per booking status: CONFIRMED, IN_PROGRESS, COMPLETED, CANCELLED). After this redesign they are the single authoritative source for KPI card values; the list-derived `setDbKpis` overwrite is removed (FR-2.1).
- **Tier 1 / Tier 2 fetch:** The dual data-loading strategy of `fetchRealBookings` — Tier 1: backend API gateway via `apiFetch('/database/bookings')` (service-role joins); Tier 2: direct Supabase queries plus enrichment joins against `client_companies`, `requirements`, and `trips`, used when Tier 1 fails or returns empty.
- **Dual-weighbill workflow:** The document-verification flow comparing the client's loading weighbill with the driver's (or vendor-on-behalf) weighbill, with a ±0.05 MT tolerance, a comparison card (`DualWeymbillComparison`/`DualWeighbillComparison` from `documentWorkflowService`), and an administrative discrepancy-resolution modal with four actions (RESOLVE_MATCH, ACCEPT_CLIENT_WEIGHT, ACCEPT_DRIVER_WEIGHT, REJECT_AND_REQUEST_REUPLOAD).
- **Multi-trip (multi-leg):** A booking served by more than one trip leg. Each `trips` row belongs to a booking; multi-trip bookings show a `completed/total` trips pill, an expanded-row progress bar, and a Multi-Trip Operations modal listing trip legs.
- **Trips pill:** The clickable `completed/total` indicator in the Total Trips column that opens the Multi-Trip Operations modal.
- **Expanded row:** The inline `<tr>` rendered beneath a table row when its expand chevron is toggled, showing requirement/quote IDs, confirmed-at, trip progress, full addresses, and quick actions.
- **String contract:** Source strings, DOM ids, and identifiers (e.g. `directory-hero-banner`, `btn-create-booking`, `statusFilter`, `All ({dbKpis.total})`, `/database/bookings`, `BASELINE_ENTERPRISE_BOOKINGS`, the nine column headers, the five action-menu labels, `emergencyJustification`, `/api/bookings/emergency-direct-create`) that `BookingsModule.redesign.test.tsx` asserts exist in the component source; the redesign must keep them in the source even as layout changes. See Appendix A §A.6.
- **EARS:** Easy Approach to Requirements Syntax — the "When [trigger], the system shall [response]" style used for the shall-statements in this document.
- **CLIENT_ACCEPTED:** A `booking_status` value written by the quotation-acceptance RPC (migration 20261024000017) for bookings awaiting admin confirmation; it has no dedicated tab/KPI (see A4).
- **ISS-016:** The compliance rule that assigned drivers must be `verification_status === 'APPROVED'`, `is_active`, and have a non-expired licence; enforced in the trip-assignment guard (FR-8.3).
- **Emergency bypass:** The "Administrative Emergency Direct Booking Bypass" flow that POSTs to `/api/bookings/emergency-direct-create` with a requirement ID, agreed rate, and a mandatory ≥ 10-character `emergencyJustification`, bypassing the quotation workflow.
- **Deep link:** The `/admin/bookings/:id` route that opens the detail drawer for the given booking and cleans the URL when the drawer closes.
- **Dead code (localStorage cache):** The `necl_cached_bookings` localStorage write/remove in `fetchRealBookings` that has no read path anywhere in the app; removed by FR-12.4.
- **Debounced search:** A ≤ 300 ms debounce applied to the free-text search input so keystrokes do not thrash the in-memory filter predicate (and never trigger fetches).

---

## Appendix A: Current-State Inventory (Grounding — Evidence)

Everything below exists in `apps/admin/src/components/bookings/BookingsModule.tsx` unless another file is named. Line references are to the current file at the time of authoring and are approximate (≈); the named symbols are the stable anchors — verify by symbol when implementing, as line numbers shift with every edit.

### A.1 Data loading & integrations

- **Booking list (primary):** `fetchRealBookings` (≈ line 446) calls `apiFetch('/database/bookings')` (Tier 1, service-role joins). **The Tier-1 result is client-side filtered by `statusFilter` when it is not "ALL" (≈ line 459), and on Tier-2 fallback the Supabase query applies `.eq("booking_status", statusFilter)` (≈ line 478); the callback's dependency array is `[statusFilter]`, so changing the status select re-runs the fetch.** On failure falls back to Tier 2: direct Supabase queries plus enrichment joins against `client_companies`, `requirements`, and `trips` (≈ lines 486–493).
- **KPI counts:** `fetchRealStats` (≈ line 343) runs five parallel head-count queries: `supabase.from("bookings").select("id", { count: "exact", head: true })` total and `.eq("booking_status", X)` for CONFIRMED, IN_PROGRESS, COMPLETED, CANCELLED (≈ lines 347–351). **However, `fetchRealBookings` then overwrites `dbKpis` with counts derived from the resolved list whenever `statusFilter === "ALL"` (≈ lines 577–590: `setDbKpis({ total: resolvedBookings.length, … })`). In the default ALL view, the rendered KPI values are therefore list-derived, not head counts; head-count values only surface when a status filter is active. The redesign makes the head-count queries the single authoritative source and removes the overwrite (FR-2.1).**
- **localStorage cache:** `fetchRealBookings` writes `localStorage.setItem('necl_cached_bookings', …)` on a non-empty list and removes it on an empty list (≈ lines 564–575). No read path exists anywhere in the app (write-only dead code); it is removed by this redesign (FR-12.4).
- **Detail drawer enrichment** (`openBookingDetail`, ≈ line 787): fetches trips (`trips` by `booking_id`, incl. `vehicles(registration_number)`, `drivers(full_name)`, `started_at`, `completed_at`, `created_at`, ≈ line 800+), accepted quote metadata (`client_quotations` / vendor quotation chain, ≈ lines 866–880), and assignment-request audit evidence from `auth_audit_log` (`details->>bookingId`, ≈ line 886).
- **Assignment pre-fetch** (≈ lines 917–925): `vendor_companies` (status APPROVED), `vendor_vehicle_links` → `vehicles`, and `drivers` (APPROVED, active), plus vehicle/driver/vendor detail lookups (≈ lines 817–826).
- **Document workflow:** `fetchBookingDocs` (≈ line 943) → `documentWorkflowService.getCategorizedBookingDocuments(bookingId)`; admin verify (`adminVerifyDocument`, ≈ line 961), reject with reason (`adminRejectDocument`, ≈ line 986), and dual-weighbill discrepancy resolution (`adminResolveDiscrepancy`, ≈ line 1021) with actions RESOLVE_MATCH / ACCEPT_CLIENT_WEIGHT / ACCEPT_DRIVER_WEIGHT / REJECT_AND_REQUEST_REUPLOAD (≈ line 265).
- **Writes:** booking status update (≈ line 1048), payment status update (≈ line 1075), trip insert on assignment (`trips` insert with `trip_status: "LORRY_ASSIGNED"`, `vendor_rate`, ≈ line 1146), requirement status flip to `BOOKED` (≈ line 5014), new booking insert from wizard (≈ lines 4995–5016).
- **Notifications:** `apiFetch("/notifications/send-push", …)` calls to CLIENT, DRIVER, and VENDOR roles on assignment, approval, and rejection (≈ lines 1168, 1183, 1248, 1303, 1320, 1370).
- **Audit:** `auth_audit_log` inserts for trip assignment, vendor assignment request, approval, rejection (≈ lines 1155, 1237, 1286, 1357).
- **Emergency bypass:** `handleEmergencyDirectBooking` (≈ line 287) POSTs to `/api/bookings/emergency-direct-create` with requirement ID, vendor, agreed rate, and `emergencyJustification` (admin reason, required, ≥ 10 chars).
- **Wizard data:** approved clients (≈ lines 373–379), open requirements per client (`.not("status", "in", '("BOOKED","CANCELLED","COMPLETED")')`, ≈ line 397), quotations per requirement (≈ line 415).
- **Multi-trip modal data:** trips per booking via `trips` ordered by `created_at` (≈ lines 434–437).
- **Router integration** (`App.tsx`): `/admin/bookings` and `/admin/bookings/:id` render `BookingsModule` with `onNavigateToDetail → navigate('/admin/bookings/:id')` (≈ lines 1454–1473); `:id` syncs to the detail drawer (module ≈ lines 640–673). `/admin/bookings/new` renders the standalone `CreateBooking` page. Sidebar badge counts include `bookings` PENDING_CONFIRMATION and payment-pending counts (App.tsx ≈ lines 673–676).

### A.2 KPIs, filters, tabs, search, pagination

- **KPI cards (5):** `directory-kpi-grid-5` — Total Bookings, Confirmed, In Progress, Completed, Cancelled — each bound to `dbKpis.*` with per-status accent border when active, and each clickable to set the tab/status filter (≈ lines 1643–1768).
- **Filter toolbar** (`directory-filter-card`, ≈ line 1771): free-text search (placeholder "Search by Booking ID, Client Name, Route, Vendor, Vehicle or Driver…"), status `<select>` (All Status / Confirmed / In Progress / Completed / Cancelled), client `<select>` built from `uniqueClients` memo, payment `<select>` (All / Paid / Partially Paid / Pending / Refunded), and a **free-text date-range input** (`type="text"`, `value={dateRangeFilter}`, ≈ line 1842).
- **Active filter chips strip** (≈ line 1918): "Active Filters:" label with removable chips for Date, Client, Status, Payment, Search + "Clear All".
- **Status tabs** (`directory-tabs`, ≈ line 2068): ALL / Confirmed / In Progress / Completed / Cancelled with live counts `All ({dbKpis.total})` etc.
- **Filter predicate** (`filteredBookings` memo, ≈ line 682): effective status = `statusFilter` overrides `activeTab`; client, payment (string normalization of PAID/PARTIAL/PENDING/REFUND), and search across `booking_reference`, `client_company_name`, `route_summary`, `assigned_vehicle_number`, `assigned_driver_name`. **The date-range value is NOT applied in the predicate.**
- **Pagination:** `itemsPerPage = 10`; `paginatedBookings` slices `(page-1)*itemsPerPage` to a limit that is **5 on page 1 when itemsPerPage is 10** (≈ line 731), otherwise `itemsPerPage`.
- **Search fields:** booking reference, client company name, route summary, vehicle number, driver name (≈ lines 704–710).

### A.3 Table, selection, bulk & row actions

- **Columns (visibility-configurable via "Table Columns Configuration" modal, ≈ line 5191):** Booking Reference (with copy button + created date), Client Company (name + client code/avatar), Route Summary (pickup → destination), Total Trips (progress pill `completed/total`, clickable → multi-trip modal, ≈ lines 2505–2509), Assigned Vehicle / Driver, Booking Status (pill with `getStatusColor`: green/amber/purple/red/slate), Payment Status (`getPaymentStatusColor`), Last Updated (date + time), Actions (sticky right, ≈ lines 2297–2360). Plus leading expand-chevron and checkbox columns.
- **Expandable inline row** (≈ line 2650): Requirement ID, Accepted Quote ID, Confirmed At, Trip Completion progress bar, full pickup/destination address cards, vehicle/driver footer, quick actions "View Full Details" and "Manage Trips".
- **Row selection:** per-row checkbox + select-all (page-scoped, ≈ line 737); "Export Selected (N)" CSV (≈ line 755, headers: Booking ID, Client, Route, Trips, Status, Payment Status, Created); bulk menu also offers **"Assign to Operations Queue"** and **"Refresh Selected Metadata"** which only show toasts — no data effect (≈ lines 1551–1583).
- **Per-row action menu** (anchored dropdown, `actionMenuAnchor`, ≈ line 178): items — View Booking, Assign Vehicle & Driver, View Trips, Update Status, Cancel Booking (locked by `BookingsModule.redesign.test.tsx`, ≈ lines 99–105).
- **Row click** opens the booking detail drawer and highlights the row.

### A.4 Detail drawer, document workflow, trip assignment

- **Detail drawer** (modal-overlay, ≈ line 3160): header with booking reference + status pill; trips section (loading / empty / list states, ≈ lines 3470–3476); status and payment update controls; quote metadata (vendor, quote code, accepted price, assignment-requested flag).
- **Document workflow tabs** (`activeDocTab`: DUAL_WEIGHBILL / CLIENT / DRIVER / VENDOR / UNLOADING, ≈ line 257), document preview modal (≈ line 4232), verify, reject-with-reason, and the dual-weighbill comparison card from `documentWorkflowService` (`DualWeighbillComparison`).
- **Trip assignment** (`showAssignTrip` state, ≈ line 271): vendor → vehicle → driver chained selects with compliance guards — vehicle must be `verification_status === 'APPROVED'` and `eligible_for_operations` (≈ line 1112), driver must be APPROVED and active (ISS-016, ≈ line 1120); alternative flow "Send Assignment Request to Vendor" (≈ line 1218) notifying the accepted-quote vendor; admin approval/rejection of vendor-submitted assignments (≈ lines 1276, 1349 — rejection currently uses `window.prompt` for the reason).

### A.5 Create Booking, multi-trip modal, emergency bypass

- **Create Booking wizard** (5 steps, ≈ line 4714): 1 Client (approved `client_companies`), 2 Requirement (open), 3 Accepted Quotation (optional for direct), 4 Trips count / schedule / notes, 5 Review & "Confirm & Create Booking" → inserts booking (CLIENT_ACCEPTED/CONFIRMED path), marks requirement BOOKED, toast, refresh. Primary orange CTA `#btn-create-booking` in the hero (≈ line 1586).
- **Multi-Trip Operations modal** (≈ line 5055): "Multi-Trip Operations • {reference}", trip list with `trip_code`, `trip_status`, `vendor_rate`, `started_at`, vehicle, driver; "+ Add Multi-Trip Leg"; "Trip Progress:".
- **Emergency Bypass modal:** "Administrative Emergency Direct Booking Bypass" with required justification; warning-styled tertiary CTA "Emergency Bypass" (≈ line 1612).
- **Mobile:** `bookings-mobile-cards` rendering (≈ line 2769) replaces the table below the mobile breakpoint; empty state "No bookings found" with filter-aware vs. no-data copy (≈ lines 2259–2263).

### A.6 Test contracts that must keep passing

Quoted source strings, DOM ids, and hex colors in this section (and in FR-4.1 / FR-6.1 / Requirement 6) are **test-contract constraints, not layout specification** — the design phase is free to restyle around them, provided the strings/identifiers remain in the source.

- `BookingsModule.test.tsx`: exports `BookingsModule` and `Booking` interface with `requirement_id`, `client_id`, `booking_status`, `payment_status`; contains CONFIRMED / IN_PROGRESS / COMPLETED / CANCELLED / PAYMENT_PENDING tokens.
- `BookingsModule.redesign.test.tsx` (string-contract on source): `directory-hero-banner`, title "Bookings & Multi-Trip Operations", hero description string, "Create Booking", `directory-kpi-grid-5`, five KPI labels + `dbKpis.*` bindings, `directory-filter-card`, filter state names, "All Status", "All Clients", "Payment Status", `directory-tabs`, `All ({dbKpis.total})` tab strings, nine column headers, five action-menu labels, `BASELINE_ENTERPRISE_BOOKINGS`, `/database/bookings`, absence of fake strings (`+12% vs last 30 days`, `AS-01-E2E-5233B`, `Sunil Das 5233`), "Active Filters:", "Clear All", "Date:", wizard markers (`showCreateWizard`, `createWizardStep`, "Create Booking • Step", "Confirm & Create Booking"), multi-trip markers, and emergency markers ("Emergency Bypass", `emergencyJustification`, `/api/bookings/emergency-direct-create`).

**Authorized test amendment (exactly one):** removing the toolbar status `<select>` (A2) deletes the string `"All Status"` from the source, which the redesign test asserts (test ≈ line 42). `BookingsModule.redesign.test.tsx` shall therefore be amended to remove **only** the `'All Status'` toolbar-select assertion; every other assertion — including the `statusFilter` identifier assertion (test ≈ line 38) — remains unchanged. The consolidated status-selection state shall retain the identifier `statusFilter` (string contract). This single removal is the only permitted non-additive test change (see AC-18).

---

## Appendix B: Acceptance Criteria Index

| AC | Requirement(s) | One-line summary |
| --- | --- | --- |
| AC-1 | 12 | Tier 1 + Tier 2 data loading preserved; no new fetches |
| AC-2 | 2 | KPI = head-count results, invariant under filters/refetch |
| AC-3 | 3 | Search predicate semantics + no-match empty state |
| AC-4 | 3 | Date preset filter works on created_at; chip removal restores |
| AC-5 | 3 | Tabs single status control; KPI card activates tab; no dropdown |
| AC-6 | 4 | Constant page size incl. page 1 = 10; pagination controls |
| AC-7 | 6 | Export Selected CSV; guard toast; no fake bulk actions |
| AC-8 | 6 | All five row actions function as today |
| AC-9 | 7 | Expanded row content + quick actions |
| AC-10 | 8 | Drawer/documents/assignment preserved; reason modal replaces prompt |
| AC-11 | 9, 10 | Wizard creates booking; emergency bypass validation + POST |
| AC-12 | 1 | `:id` deep link opens drawer; URL cleaned on close |
| AC-13 | 6 | CTA hierarchy: one filled orange; others outline/icon |
| AC-14 | 11 | 375 px mobile cards; 1440 px full table |
| AC-15 | 5 | Skeletons on load; error state with Retry |
| AC-16 | 12 | Shared date formatters; consistent formats per context |
| AC-17 | 13 (NFR-3) | Keyboard traversal, Escape, visible focus |
| AC-18 | 13 (NFR-5) | Tests pass; one authorized 'All Status' removal |
| AC-19 | 13 (NFR-4) | Unit tests for extracted pure helpers |
| AC-20 | 13 (NFR-4/5) | Interaction tests via jsdom |
| AC-21 | 13 | Manual checklist executed |
| AC-22 | 2 | KPI values never change on filter/tab/refetch |
| AC-23 | 2 | Tab switch performs no network request |

---

## Appendix C: Responses to Design-Review Findings (iteration 2)

Review: `design-review.json` / `design-review.md` — verdict CHANGES_REQUESTED (4 MEDIUM, 5 NIT). Responses:

1. **KPI source of truth (MEDIUM)** — Addressed. Introduction, Appendix A §A.1, and FR-2.1 (Requirement 2) state the head-count queries are the single authoritative source; the list-derived `setDbKpis` overwrite (≈ lines 577–590) is explicitly removed; AC-2 strengthened and AC-22 added (KPI values invariant across filters/refetches).
2. **Status-select removal vs frozen test contract (MEDIUM)** — Addressed. FR-3.5 (Requirement 3) and Appendix A §A.6 record that the consolidated state keeps the identifier `statusFilter` and authorize exactly one test amendment: removal of the `'All Status'` assertion (redesign test ≈ line 42). AC-18 rewritten accordingly. No mobile fallback select (A2).
3. **Fetch-time status filtering / in-memory composition (MEDIUM)** — Addressed. FR-2.3 (Requirement 2) extended: `fetchRealBookings` always fetches the complete unfiltered list (both status-dependent filters and the callback dependency removed); all status filtering is client-side in the predicate; AC-23 added (no network request on tab switch). FR-3.6 updated to AND-composition over the full in-memory list.
4. **Date-filter control ambiguity (MEDIUM)** — Addressed. FR-3.3 (Requirement 3) commits to a styled `<select>` with exactly All Time / Today / Last 7 / 30 / 90 Days on `created_at` (inclusive, end-of-today upper bound); DateRangePicker explicitly not used and not extended (A5).
5. **Conditional AC-5 / deferred decision (NIT)** — Addressed. AC-5 is unconditional: no status dropdown in the toolbar; tabs are the single control.
6. **Line-number rot (NIT)** — Addressed. Appendix A preamble marks line references as approximate (≈) with named symbols as the stable anchors.
7. **localStorage cache unaddressed (NIT)** — Addressed. Appendix A §A.1 documents `necl_cached_bookings` as write-only dead code; FR-12.4 (Requirement 12) removes it and forbids a replacement cache.
8. **String contracts vs layout spec (NIT)** — Addressed. Appendix A §A.6 preamble states quoted strings/ids/colors are test-contract constraints, not layout specification.
9. **NFR-1 measurement (NIT)** — Addressed. NFR-1 (Requirement 13) ties the 2 s target to the manual checklist, measured in staging via the DevTools performance panel on cold load.

---

## Requirement Count

Functional: FR-1..FR-12 mapped to Requirements 1–12 (12 groups, 44 shall-statements — FR-12.4 included). Non-functional: 6 (Requirement 13). Acceptance criteria: 23 (+ manual checklist). UI consistency fixes: 13. Assumptions/decisions: 7. Glossary entries: 15.
