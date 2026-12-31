# ADR 019: Machi Budgeter Cashflow Planner & Daily Projection Engine

## Status
Accepted (2026-12-31)

## Context
Machi Asia needed a personal finance and subscription planner (`budgeter.machi.asia`) integrated into the monorepo's shared auth, Supabase database, API gateway, and design system. Key product requirements:
- Place monthly/recurring subscriptions and income (default PHP `₱`, selectable display currency).
- Log one-time purchases and income separately from recurring plans.
- Click any future calendar date (e.g., June 2) to inspect the **expected wallet total using recurring items only**, with an optional comparison toggle including future one-time entries.
- Support reusable custom labels paired with curated, searchable `lucide-react` icons.
- Integrate with Supabase account registry via `<MonoAppShell requireAuth={true}>` and `<AuthNavbar variant="tabs" />`.

## Decision
1. **Single Wallet Anchor + Pure Timezone-Safe Projection (`apps/budgeter/src/lib/projection.ts`)**:
   - Store a single editable `current_balance` anchor per user in `public.budgeter_wallets`.
   - Future days project forward day-by-day strictly using integer `{ year, month, day }` UTC-safe math (avoiding `new Date("YYYY-MM-DD")` local timezone drift) and clamp days 29–31 automatically on short months.
   - Logging a one-time transaction defaults to adjusting `current_balance` atomically in the API (`applied_to_wallet`), reversible on delete.
   - Per-date skip overrides (`public.budgeter_recurring_skips`) exclude single occurrences from both PnL and daily projections without pausing the entire subscription.
2. **Supabase Schema & Guest Auth Compatibility (`packages/database/migrations/20261231000000_budgeter_tables.sql`)**:
   - Five user-isolated tables (`budgeter_wallets`, `budgeter_labels`, `budgeter_recurring_items`, `budgeter_transactions`, `budgeter_recurring_skips`) with RLS policies scoped to `authenticated` using `(select auth.uid()) = user_id` (supporting both full accounts and Supabase Anonymous Auth guest sessions).
   - API handlers in `apps/api/src/server/budgeter/` accept `RequestAuthContext` directly from `withApiGuard` so Bearer tokens work cleanly across origins (`budgeter.machi.asia` → `api.machi.asia` and Capacitor Android).
3. **Canonical Icon & Design System Compliance**:
   - Strictly uses `lucide-react` via a curated searchable catalog (`apps/budgeter/src/lib/icons.tsx`).
   - All styling consumes `@mono/components` design tokens (`--color-*`, `--sp-*`, `--space-*`, `--radius-*`).
4. **Hybrid Web & Capacitor Ready**:
   - Configured for static export (`output: "export"`) on Vercel and Capacitor Android (`asia.machi.budgeter`).
5. **Rose AI Budget Tools Integration (`@mono/rose/agent`)**:
   - Added 5 dedicated Rose tools (`addBudgetTransaction`, `addBudgetSubscription`, `updateBudgetWallet`, `getBudgetSummary`, `manageBudgetEntry`) sharing the active Supabase execution context and browser local `clientDate`.
   - Zero-friction defaults: missing dates default to today's local date, missing subscription cadences default to `monthly`, and labels/Lucide icons are auto-inferred from merchant/product keywords.
   - `BudgeterRoseAssistant` mounts `<RoseChatModal originApp="budgeter" />` and refreshes workspace state live on `onTurnComplete`.
6. **UOweMe Consolidation & Flexible Partial Debt Payments (`packages/database/migrations/20261231010000_budgeter_debt_payments.sql`)**:
   - Deprecated and removed the standalone `apps/uoweme` site and `uoweme.machi.asia` domain routing without redirects.
   - Extended `public.debts` with `applied_to_wallet` and created `public.debt_payments` (RLS-enabled) so every debt — both `they_owe_me` and `i_owe_them` — supports flexible partial payments via expandable dropdown rows with custom amounts and `1/8`, `1/4`, `1/2`, and `Full` quick-fill buttons.
   - Integrated opt-in wallet synchronization (default off when logging an IOU, default on when recording a payment), Calendar due-date markers, shareable `/share/debt` Settlement Statements, and 3 Rose AI debt tools (`addBudgetDebt`, `recordDebtPayment`, `manageBudgetDebt`).

## Consequences
- Clicking any date yields deterministic, zero-timezone-drift wallet forecasts across devices.
- Guest users can immediately try Budgeter via Supabase Anonymous Auth with full cloud persistence, and later link or switch accounts inside `<AuthNavbar />` Account Settings.
- All user data disclosures are registered in `@mono/auth`'s Data & Privacy registry.
