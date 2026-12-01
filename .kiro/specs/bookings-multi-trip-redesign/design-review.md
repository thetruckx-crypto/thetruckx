# Design Review — Requirements: Bookings & Multi-Trip Operations Page Redesign

- **Reviewed artifact:** `.kiro/specs/bookings-multi-trip-redesign/requirements.md`
- **Reviewed against:** `apps/admin/src/components/bookings/BookingsModule.tsx`, `BookingsModule.test.tsx`, `BookingsModule.redesign.test.tsx`, `App.tsx`, `components/common/*`, `database/migrations/20261024000017_*`, `vitest.config.ts`
- **Verdict:** CHANGES_REQUESTED (4 HIGH/MEDIUM findings — 0 HIGH, 4 MEDIUM)

The document is unusually well grounded: nearly every current-state claim I spot-checked matched the source (details below). The blocking findings are internal contradictions and code-verified wrong assumptions in the KPI, status-filter, and date-filter areas — exactly the areas the redesign intends to change, so they must be resolved before implementation.

---

## Findings

### 1. MEDIUM — KPI source of truth is misstated; the head counts are overwritten today
**Where:** §1 ("exact live KPI counts via head-count queries"), §2.1, FR-2.1, AC-2.

**Problem:** `fetchRealStats` (lines 343–370) does run the five parallel head-count queries, but `fetchRealBookings` then **overwrites `dbKpis`** with counts derived from the resolved list whenever `statusFilter === "ALL"` (lines 577–590: `setDbKpis({ total: resolvedBookings.length, confirmed: ..., ... })`). In the default view the rendered KPI values are list-derived, not head counts — and the head-count values only surface when a status filter is active. FR-2.1 freezes "exact live head-count" behavior that does not exist, and AC-2 ("KPI values equal the exact head-count query results") would fail against the current-equivalent implementation the doc claims to preserve. The doc also never says which source wins after the redesign.

**Fix:** Decide and state explicitly, e.g.: *"FR-2.1 (amended): The five head-count queries in `fetchRealStats` are the single authoritative KPI source. The list-derived `setDbKpis` overwrite at BookingsModule.tsx lines 577–590 is removed as part of this redesign (it makes KPI values depend on the active status filter, which is the inconsistency being fixed)."* Add an AC: "With any status filter active, KPI values remain the head-count results and do not change when the list is refetched or filtered."

### 2. MEDIUM — Removing the status `<select>` (A2/FR-3.5) contradicts the frozen test contract
**Where:** FR-3.5, A2, AC-18/NFR-5, §2.6.

**Problem:** `BookingsModule.redesign.test.tsx` line 42 asserts the source contains `'All Status'` — the option label of the toolbar status select — and line 38 asserts the identifier `statusFilter` exists. A2 removes the select and FR-2.3 consolidates `activeTab` + `statusFilter` into a single source, yet AC-18 permits the tests to pass "unchanged (or with only additive assertions)". Removing the dropdown deletes the `'All Status'` string and fails the test; renaming the consolidated state away from `statusFilter` fails line 38. The doc nowhere reconciles this.

**Fix:** Add to A2/FR-3.5: *"The consolidated status-selection state shall retain the identifier `statusFilter` (string contract). `BookingsModule.redesign.test.tsx` shall be amended to remove only the `'All Status'` toolbar-select assertion (line 42), with all other assertions unchanged; this single removal is an explicitly authorized, reviewable test amendment."* Alternatively, keep a status select (e.g. as the mobile fallback A2 raises) — but pick one and remove the "unless the design review decides otherwise" hedge from FR-3.5 (see Finding 5).

### 3. MEDIUM — Status consolidation ignores fetch-time status filtering; in-memory vs refetch behavior unspecified
**Where:** FR-2.3, FR-3.6, A2, §2.1.

**Problem:** `fetchRealBookings` is itself status-dependent: Tier 1 client-side filters `apiData` by `statusFilter` (line 459), Tier 2 applies `.eq("booking_status", statusFilter)` (line 478), and the callback's dependency on `statusFilter` means the initial-load/realtime/poll effect re-runs (refetches) when the status select changes. Today, switching a *tab* filters in memory over the currently loaded list, but the loaded list may already be status-filtered (so tabs can show empty results after a select-driven refetch). After A2's consolidation (tabs/KPIs drive the one status source), the requirements never say whether switching a tab triggers a refetch or filters in memory. FR-3.6 says filters compose "exactly as the current predicate does" — but the current predicate operates on a list whose contents depend on the filter's history, which is itself one of the inconsistencies being fixed.

**Fix:** Add an explicit rule: *"FR-2.3 (extended): `fetchRealBookings` shall always fetch the complete unfiltered booking list (remove the `statusFilter` dependency, the Tier-1 client-side status filter, and the Tier-2 `.eq('booking_status', …)` clause). All status filtering — tab, KPI card, and any retained control — shall be applied client-side in the `filteredBookings` predicate. No filter or tab interaction shall trigger a network fetch."* Add AC: "Switching between tabs does not produce a network request; the table updates from in-memory data."

### 4. MEDIUM — FR-3.3 date-filter control is ambiguous, and the shared DateRangePicker cannot produce the specified presets
**Where:** FR-3.3, A5, AC-4.

**Problem:** FR-3.3 prescribes presets "Today / Last 7 / 30 / 90 days, All time" and says to use "the shared `DateRangePicker` from `components/common/` where a preset dropdown fits, otherwise a styled select" — two valid implementations with no decision rule. I read `components/common/DateRangePicker.tsx`: its `PRESETS` are `all_time, today, yesterday, this_week, last_week, this_month, last_month, this_year, last_year` (lines 30–47). There is **no "Last 7 / 30 / 90 days" preset**, so the shared component as-is cannot render the specified preset set; using it would require adding presets to it (a change to a shared component used elsewhere, which the doc never flags).

**Fix:** Commit to one option in FR-3.3, e.g.: *"The date filter is a styled `<select>` with exactly five options — All Time, Today, Last 7 Days, Last 30 Days, Last 90 Days — implemented in the extracted filter predicate on `created_at` (inclusive, end-of-today for the upper bound). The shared `DateRangePicker` is not used (its preset set differs); free-text date entry is removed."* If the DateRangePicker is preferred instead, list its preset extension as an explicit, reviewable change to a shared component.

### 5. NIT — Conditional acceptance criterion and deferred decision
**Where:** AC-5 ("the status select (if retained) never conflicts with the tab"), FR-3.5 ("unless the design review decides otherwise").

**Problem:** A2 already decides removal; the requirements should not leave "if retained" in an AC or defer the choice to this review. **Fix:** Rewrite AC-5: "Each status tab filters correctly and its count matches the corresponding KPI; clicking a KPI card activates the same tab; no status dropdown exists in the toolbar."

### 6. NIT — Line-number references will rot
**Where:** §2 throughout (~40 exact line references).

**Problem:** I verified them against the current file and they are accurate, but any edit shifts them, making the grounding appendix stale for the implementer. **Fix:** Keep line numbers as "at time of authoring" but add symbol anchors, e.g. "`fetchRealBookings` (≈ line 446)".

### 7. NIT — localStorage bookings cache is unaddressed
**Where:** §2.1 data freeze, FR-12.

**Problem:** `fetchRealBookings` writes/removes `necl_cached_bookings` in localStorage (lines 564–575). The requirements' data-freeze section omits it, so the implementer won't know whether to keep, drop, or repurpose the cache. (It appears write-only today — no read path found — which is itself a dead-code candidate.) **Fix:** Add one sentence to §2.1/FR-12: "The `necl_cached_bookings` localStorage write/remove is dead code (no read path); it shall be removed, and no client-side booking cache introduced."

### 8. NIT — Implementation-level string contracts embedded in requirements
**Where:** §2.6, FR-4.1, FR-6.1.

**Problem:** Exact JSX strings (`All ({dbKpis.total})`), DOM ids (`btn-create-booking`), and hex colors are implementation details stated as requirements. They are justified as frozen test contracts, but the doc should label them as contract constraints rather than design prescriptions, so the design phase doesn't treat them as UI spec. **Fix:** One clarifying sentence: "Quoted source strings in §2.6 are test-contract constraints, not layout specification; the design phase is free to restyle around them."

### 9. NIT — NFR-1's 2 s target lacks a measurement method
**Where:** NFR-1.

**Fix:** Tie it to the manual checklist: "Measured in staging via DevTools network/performance panel on a cold load with the existing data tier."

---

## Verified Assumptions

Every claim below was checked against the source and holds:

- **Page-1 shows 5 of 10 rows:** `BookingsModule.tsx` line 732 — `const limit = (page === 1 && itemsPerPage === 10) ? 5 : itemsPerPage;` (FR-4.4's bug is real).
- **Date filter is non-functional:** `dateRangeFilter` is a free-text input (line 1843) and never appears in the `filteredBookings` predicate (lines 682–716) — only in the chip strip.
- **KPI head-count queries:** five parallel `{ count: "exact", head: true }` selects on `bookings` for total/CONFIRMED/IN_PROGRESS/COMPLETED/CANCELLED (lines 347–351).
- **Dual data tier:** Tier 1 `apiFetch('/database/bookings')` with Tier 2 Supabase direct + enrichment joins against `client_companies`, `requirements`, `trips` (lines 453–493).
- **Cosmetic bulk actions:** "Assign to Operations Queue" and "Refresh Selected Metadata" only call `setToastMessage` + `setTimeout` (lines 1566–1580) — no data effect; the "Please select at least one booking row." guard exists (line 1550).
- **`window.prompt` for assignment rejection:** line 1352.
- **Emergency bypass:** POST `/api/bookings/emergency-direct-create` with `justification`, 10-char minimum, session token, refresh on success (lines 293–333, 4692–4705).
- **Trip insert** uses `trip_status: "LORRY_ASSIGNED"` with `vendor_rate` (lines 1145–1149).
- **Status select options** `All Status / Confirmed / In Progress / Completed / Cancelled`, client select `All Clients`, payment select labels — present at lines 1808–1867.
- **Tabs** with live counts and `All ({dbKpis.total})` string; the redesign test (lines 48–52) locks them.
- **Redesign test contract:** `directory-hero-banner`, `directory-kpi-grid-5`, `BASELINE_ENTERPRISE_BOOKINGS`, `/database/bookings`, fake-string bans, five action-menu labels (lines 68–75), nine column headers (57–67), wizard and emergency markers — all as §2.6 describes.
- **Routing:** `/admin/bookings` and `/admin/bookings/:id` render `BookingsModule` with `onNavigateToDetail → navigate(...)` (App.tsx 1455–1473); `/admin/bookings/new` renders `CreateBooking` gated by `RequirePermission module="bookings" action="create"`.
- **Deep-link behavior:** `:id` opens the drawer (with a direct single-booking fetch fallback, lines 639–672) and closing the drawer navigates back to `/admin/bookings` (lines 676–679) — AC-12 is accurate.
- **CLIENT_ACCEPTED:** part of the `Booking` union (line 26), written by the quotation-acceptance RPC in migration `20261024000017_phase2_backend_stabilization_and_booking_rpc.sql` (line 198) and `20261024000020_...` (line 205); it has no tab/KPI — A4's framing is correct.
- **Mobile cards** (`bookings-mobile-cards`, line 2769) and the filter-aware vs no-data empty-state copy (lines 2259–2263) exist; the empty state indeed has no create CTA.
- **Shared components exist:** `components/common/` contains `Skeleton.tsx`, `ToastContainer.tsx`, `DateRangePicker.tsx`.
- **Wizard:** 5 steps ("Create Booking • Step {n} of 5"), "Confirm & Create Booking", orange `#F05A22` `id="btn-create-booking"` CTA.
- **Pagination selector already exists** ("Rows per page:" select, lines 3080–3086) — FR-4.4's page-size options are a preservation plus extension to 25/50, not wholly new.
- **Test environment:** `vitest.config.ts` sets `environment: 'node'`; `BookingsModule.test.tsx` mocks `../../utils/supabase` — A7's concern about jsdom/`@testing-library` for AC-20 is real.

## Unverified / Wrong Assumptions

- **"Exact live KPI counts via head-count queries" (WRONG as stated):** head counts are overwritten by list-derived counts in the default ALL view — Finding 1.
- **"Using the shared `DateRangePicker` where a preset dropdown fits" (WRONG):** the shared component's preset set has no Last 7/30/90-days options — Finding 4.
- **"Tests pass unchanged (or with only additive assertions)" after removing the status select (WRONG):** the `'All Status'` string contract breaks — Finding 2.
- **"Filters compose exactly as the current predicate does" (INCOMPLETE):** the current predicate operates on a fetch-time status-filtered list; composition semantics after consolidation are unspecified — Finding 3.
- **A6's "the two creation paths coexist as today":** plausible but unverified beyond routing; no evidence either path links to the other. No fix needed beyond a design-phase confirmation.

---

## Summary for the verdict

| Severity | Count |
| --- | --- |
| HIGH | 0 |
| MEDIUM | 4 (Findings 1–4) |
| NIT | 5 (Findings 5–9) |

Four MEDIUM findings → **CHANGES_REQUESTED**. All four are localized: two sentences each in FR-2.1/FR-2.3/FR-3.3/A2 plus one authorized test amendment, and the KPI-overwrite rule. The grounding quality of the rest of the document is high; a quick revision loop should clear approval.
