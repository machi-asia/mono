# Machi Asia Monorepo

Turborepo-based monorepo for all Machi Asia applications and shared packages.

## Apps

| App | Description |
|-----|-------------|
| `api` | Centralized API microservice, unified `[...slug]` API dispatcher (covering Rose AI, admin, itemlist, sync, usage, MMM, QuickNote, and Budgeter endpoints), interactive API Explorer playground (`/`), and scheduled cron routes (`/cron/*`) |
| `machi-asia` | Home site — showcase and subscription billing hub for all Machi Asia products |
| `rose` | Custom AI companion application |
| `calculator` | Multi-game production calculator with interactive recipe tree graph (styled throughput edge labels) and factory rate planner, a sortable item catalog (name/category carets) in gallery or list view, and per-item last-updated tracking |
| `docs` | Documentation site — developer knowledge base, wiki articles, ADRs, component library showcases, and user manuals |
| `hells-forge` | High-performance 2D multiplayer exploration space powered by Pixi.js, spatial circle collisions, WASD movement, and `@mono/sync` |
| `portfolio` | Personal portfolio landing page utilizing `@mono/components` transparent scroll sections, showcase galleries, and an interactive Verge3D 3D avatar showcase with cursor-driven eye tracking |
| `terra-price` | Philippines agricultural food price predictor powered by a pure TypeScript 4-layer ReLU neural network, interactive Leaflet map, and Supabase datasets (`terraprice.machi.asia`) |
| `mmm` | Collaborative Minecraft Mod Manager with Modrinth v2 integration, local JAR SHA-1 matching, orphaned dependency cleanup, and version control logs (`mmm.machi.asia`) |
| `notes` | Tabbed split-pane Markdown workspace with interactive SVG knowledge graph, folder tree, bidirectional relations, and AI note generation (`notes.machi.asia`) |
| `budgeter` | Personal cashflow planner with monthly/recurring subscriptions, one-time purchases, integrated peer debts & flexible partial payments (replaces deprecated `uoweme.machi.asia`), monthly PnL reports, custom Lucide icon labels, daily wallet balance forecast calendar, shareable settlement statements, and connected Rose AI assistant (`budgeter.machi.asia`) |
| `watermark` | Private client-side single and bulk photo watermarking studio using saved Media Library watermarks, 6 visual presets (corners, center, repeating pattern), size/opacity sliders, full-resolution live preview with high-quality resampling, adjustable lossless compression effort slider (levels 0–6 with live batch time and size-reduction estimates), strictly lossless PNG & WebP Web Worker export with cancel support, and instant `.zip` export (`watermark.machi.asia`) |
| `itemlist-home` | Centralized game production calculator directory and launch portal (`itemlist.online`) |
| `itemlist-create` | Minecraft Create mod recipe tree planner and kinetic automation throughput calculator (`create.itemlist.online`) |
| `itemlist-rimworld` | RimWorld colony manufacturing and fabrication bench bill throughput planner (`rimworld.itemlist.online`) |
| `admin` | Unified multi-site Machi Asia administration portal (`admin.machi.asia`) for monitoring logged-in users, guests, traffic origins, usage quotas with reset/override controls, Redis-backed Rose AI chats, role management, and dedicated per-site admin pages (`/rose`, `/itemlist`, `/[siteId]`) |

## Packages

| Package | Description |
|---------|-------------|
| `api-client` | Typed API client SDK configured via `@mono/app-config` with auth token management, standardized error envelopes, and real-time quota lock detection for communicating with `apps/api` |
| `app-config` | Canonical environment, endpoint URL, Supabase credential, and CORS origin allowlist resolver across all Machi Asia and ItemList apps |
| `auth` | Centralized authentication, navigation, privacy registry, and modular usage quota suite via Supabase — `AuthProvider`, `<AuthNavbar />`, `<MonoAppShell />`, `useApiClient`, `getUserProfileInfo`, `UsageProvider`, `useUsage`, `<UsageTracker />`, `<UsageGate />`, `registerPrivacyDisclosure`, `usePrivacyConsent`, safe role verification (`resolveSafeRoleFromUser`), and Account Settings (Profile, Security, Usage & Quotas, Media Library, Support, Data & Privacy) |
| `database` | Centralized data/store via Supabase — client creation, declarative SQL migrations, RLS policies, dynamic metric registry (`USAGE_METRICS_REGISTRY`, `registerUsageMetric`), atomic API usage & 4-tier quota enforcement (`user_usages`, `increment_user_usage` RPC, `recordAndCheckUsage`), and role queries |
| `components` | Shared UI components + design system — tokens, theme, layout primitives (`Row`/`Col`/`Card`), scroll sections, Framer Motion presentation scrollytelling suite (`PresentationDeck`, `PresentationPinnedSection`, `PresentationHorizontal`, `PresentationZoom`, `PresentationCardStack`, `PresentationSplit`, `PresentationParallax`), and functional elements |
| `game-calculator` | Shared recipe graph engine, Dagre dependency layout, issue reporting modals, and calculator views |
| `rose` | Client UI components, multimodal photo vision attachments (4x turn cost per photo), voice mode overlay, settings modals, usage bars, and server-side AI agent engine (`@mono/rose/agent`) for the Rose AI companion |
| `sync` | Realtime input dressing (`dressSyncFunction`), action registry, and WebRTC/SSE client transports |

## Unified API Security, Usage & Quota Architecture

All API usage tracking, rate-limiting, and quota locking are consolidated in `@mono/database` and enforced across `apps/api` via `withApiGuard`:

- **4-Tier Role Quota Matrix (`ROLE_QUOTAS` & `ROLE_STORAGE_LIMIT_BYTES`)**: Enforces daily and monthly caps across API metrics (`requests`, `turns`, `ai_tokens`) for `guest`, `member`, `pro`, and `admin` roles. Media storage quotas (`storage_bytes` / `ROLE_STORAGE_LIMIT_BYTES`: `1 MB` guest, `5 MB` member, `1 GB` pro, unlimited admin) are calculated strictly from each account's currently stored `media_files` byte capacity — never file item count or incoming/outgoing upload traffic — and every anonymous guest account receives its own isolated personal quota keyed by its unique `user_id`.
- **Atomic Database Enforcement + Server-Only Usage Lockdown**: `recordAndCheckUsage()` executes the atomic Postgres `increment_user_usage` RPC (`packages/database/migrations/20261107000000_core_tables_quotas_and_rls.sql` and `20261109000000_lockdown_usage_and_rls_security.sql`) using `createServiceClient()` on the server and falls back to an in-memory fail-closed ledger (`FALLBACK_USAGE_LEDGER`) if the database is temporarily unreachable. Browser clients cannot mutate `public.user_usages` (client `INSERT`/`UPDATE` RLS policies are dropped, `increment_user_usage` RPC is restricted to `service_role` and rejects negative increments, `POST /usage/track` strips client limit overrides, `UsageProvider` routes all reads/writes through `apps/api` without `localStorage` caching, and `assertServerOnlyExecution` blocks browser execution of privileged `@mono/database` helpers).
- **Hardened Request Identity & Anti-Spoofing (`resolveRequestAuth`)**: Rejects unverified `x-user-id` headers in production (`NODE_ENV === "production"`), requiring verified Supabase JWTs (including anonymous auth sessions for guests) or deterministic IP-based guest buckets (`toDeterministicUuid`), never trusts `user_metadata.role` for privilege escalation (`admin`/`pro`), derives `reporter_hash` server-side on `POST /itemlist/reports`, and binds sender identity while blocking forged `server_player_state` triggers on `POST /sync/events`.
- **Centralized Gateway Guard (`withApiGuard`)**: Wraps all `apps/api` route handlers with CORS origin allowlist validation (`isAllowedOrigin` from `@mono/app-config`), per-route quota locking (`429 QUOTA_EXCEEDED`), role authorization (`requireRoles`), and telemetry tracking.
- **Client SDK, Plug-and-Play Usage Components & Account Visibility**: `@mono/api-client` tracks locked metrics and surfaces quota lock callbacks (`onQuotaLocked`, `usage.track`, `usage.getSnapshot`), while `@mono/auth` provides plug-and-play modular building blocks (`UsageProvider`, `useUsage`, `<UsageTracker metric="..." />`, `<UsageGate metric="..." minRole="..." mode="overlay | banner | disable | render" />`, `<MonoAppShell />`, `<AuthNavbar />`, `useApiClient`, `getUserProfileInfo`, `registerPrivacyDisclosure`, and `usePrivacyConsent`) and a live **Usage & Quotas** dashboard inside Account Settings. Any component can track or gate a custom metric key on the fly via `@mono/database`'s `USAGE_METRICS_REGISTRY` and `registerUsageMetric()` without requiring database schema migrations.
- **Localhost Link Resolution (`resolveHref` / `resolveAppHref` / `useResolvedHref`)**: All shared navigation and link primitives (`Link`, `Navbar`, `Footer`, `MarkdownRenderer` in `@mono/components`, `GameHeader` in `@mono/game-calculator`, and app hubs) use `@mono/app-config`'s `resolveHref()` wrapper to automatically rewrite Machi Asia (`*.machi.asia`, `*.machi-asia.com`) and ItemList (`*.itemlist.online`) domain links to their local `http://localhost:<devPort>` equivalents when running locally.
- **Weekly Supabase Keep-Alive Cron Jobs**: Prevents Supabase free-tier inactivity pausing (`0 3 * * 1`, every Monday at 03:00 UTC) across three redundant layers: (1) Vercel Cron (`vercel.json` -> `GET /cron/supabase-keepalive` on `apps/api`), (2) GitHub Actions scheduled workflow (`.github/workflows/supabase-keepalive.yml`), and (3) Postgres `pg_cron` (`weekly-supabase-keepalive` job calling `public.record_keepalive_heartbeat` into `public.keepalive_heartbeats` in `packages/database/migrations/20261109010000_supabase_keepalive_cron.sql`).
- **Visitor Origin Telemetry (`public.visitor_sessions`) & Redis Rose AI Chat Sync**: `apps/api` captures visitor origin metadata (`app`, `hostname`, `pathname`, `referrer`, `utm_source`), Vercel geolocation (`@vercel/functions`), and parsed browser/OS/device (`ua-parser-js`) into `public.visitor_sessions` (`packages/database/migrations/20261117000000_visitor_sessions_and_admin_controls.sql`), while Rose AI persists conversations across devices in Redis (`apps/api/src/server/rose/chat-store.ts`, `/rose/conversations`), all surfaced in `apps/admin` (`admin.machi.asia`).

## Conventions

- **All apps and packages are Next.js-based.** All 14 frontend services build as static exports (`output: "export"`) in production with zero serverless functions, while `apps/api` hosts all backend API routes through its consolidated `[...slug]` dispatcher plus scheduled cron endpoints (`/cron/*`).
- **Packages export components, functions, and more** — no page routes, no business logic outside packages.
- **`/packages/auth`** owns all authentication (Supabase Auth).
- **`/packages/database`** owns all data access, migrations, RLS policies, and API quota state (Supabase Database/Storage).
- **Every app must use the `AuthProvider`** from `/packages/auth`. Users must be logged in (guest or authenticated) to access any website.
- **Every app must have these tools**: `eslint`, `stylelint`, `typecheck`, `vitest`.
- **`.env.sample` files** must list every env key used by an app/package. Every time code references an env key, it must be added to the corresponding `.env.sample`.
- **`npm run env`** verifies `.env.local` against `.env.sample` (checks missing keys and missing/placeholder values).
- **`/docs` app** must document every component exported from `/packages/components`.
- **SEO standards** are enforced on every public app via the canonical `.agents/skills/seo/SKILL.md` — every app exports rich `Metadata` + `viewport` (metadataBase, OG, Twitter, canonical), plus `robots.ts` and `sitemap.ts`. `NEXT_PUBLIC_SITE_URL` drives `metadataBase`, OG/canonical/sitemap URLs.
- **Every package's exported components** must be rendered live on that package's showcase page (`/components/<package>` in the docs app) using the shared `ComponentShowcase` list-view layout from `@mono/components`. Each component renders the actual component via `render(values)` and declares a `propControls` dropdown for every choice/enum prop.
- **`/docs/adr`** must be updated with an Architecture Decision Record for every significant technical decision.
- **All apps and packages use `lucide-react`** as the single canonical icon library. No competing icon packages (e.g. `react-icons`, `@tabler/icons-react`, `@heroicons/react`) are permitted.
- **Follow the design system** (`DESIGN.md`): token-based colors, dark-primary/gold theming via `next-themes`, generous whitespace, subtle motion, and layout/functional primitives used strictly from `@mono/components`.
- **Profile & Identity Management**: Users can manually customize their display name and switch between active profile pictures from any of their linked authentication providers (Google, GitHub, Discord, Twitter, Facebook, generated initials, or custom URL) in `@mono/auth` (accessible via Account Settings > Profile).
- **Linked Provider Account Swapping**: Linked third-party authentication accounts can be swapped or unlinked seamlessly directly within the Linked Providers security management panel.
- **Data & Privacy Registry**: Every application collecting user data must register it in the centralized Data & Privacy registry in `@mono/auth` (accessible via Account Settings > Data & Privacy), detailing what is collected, why it is used, and whether it is Required or Optional (with interactive user controls for optional telemetry).
- **Mandatory Documentation Wiki Reporting**: Every significant change across the organization (new architecture patterns, modified public APIs, ADRs, new deployable applications, and policy changes) must be documented in the centralized **Documentation Wiki** (`/docs` / `apps/docs/src/data/wiki-articles.ts`).
- **Release Tracking (`latest.release.txt`)**: All application release versions, release names, platform targets, and version updates are persistently tracked in per-directory `latest.release.txt` files (`apps/<app>/latest.release.txt`) and at the root.
- **All `.md` files** in the repo must be kept up to date as the project evolves.
- **Any code change** must also update the relevant documentation files.

## Skills

Agent skills live in `.agents/skills/<name>/SKILL.md` (YAML frontmatter: `name`, `description`,
`metadata.version`) and are loadable by any agent runtime (opencode, Claude Code, Cursor, GitHub
Copilot). Load a skill whenever the task matches its description.

| Skill | When to load |
|-------|--------------|
| `seo` | Editing any SEO surface — `layout.tsx` metadata, `robots.ts`, `sitemap.ts`, OG/Twitter tags, canonical URLs, or .md rules governing SEO. Canonical source of per-app SEO strings and the mandatory SEO checklist. |
| `supabase` | Any task involving Supabase — database, auth, edge functions, storage, CLI, MCP, debugging, or RLS. |
| `supabase-postgres-best-practices` | Writing or changing anything in Postgres — schema design, migrations, RLS policies, triggers, indexes, slow-query diagnostics. |

## Quality Checks & Test Enforcement

Run all quality checks and automated test enforcement in one command:

```bash
npm run test
```

This runs `test:enforce` (verifying test runners and `.test` files across all workspaces) and then executes `lint`, `lint:style`, `typecheck`, and `test` (vitest) across all apps and packages via Turborepo. Individual scripts per app:

| Script | Tool | Purpose |
|--------|------|---------|
| `test:enforce` | Script | Validates that every workspace has active `.test.ts`/`.test.tsx` files and no skipped test runners |
| `lint` | ESLint | Lint TypeScript/JS + Next.js rules |
| `lint:style` | Stylelint | Lint CSS |
| `typecheck` | TypeScript | Type-check without emitting |
| `test` | Vitest | Run unit/component tests |
| `test:watch` | Vitest | Run tests in watch mode |

### Test Enforcement Rules
- **Co-located Test Files**: Every new or modified source file, component, hook, utility, API endpoint, or database helper MUST have a co-located `.test.ts` or `.test.tsx` file (or `__tests__/*.test.ts`).
- **Zero Skipped Test Suites**: Packages may never use `echo skip` or bypass testing.
- **Pre-Flight Deploy & CI Gate**: `npm run deploy` and `.github/workflows/ci.yml` enforce `scripts/verify-tests.js` and all test suites before building or committing.

## Media Optimization (`npm run optimize:media`)

`npm run deploy` runs `node scripts/optimize-media.mjs` (also runnable standalone via `npm run optimize:media` or `node scripts/optimize-media.mjs --dry-run`) before verification and builds:

- Converts `.png`, `.jpg`, `.jpeg`, and `.gif` (including animated GIFs) under `public/` and `apps/*/public/` to `.webp` (lossless for sprites `<= 128px`, max `1920px` longest edge + quality `82` for larger images and oversized animated GIFs, deleting sources after verified output).
- Re-compresses existing `.webp` files larger than `1 MB` in place when savings exceed `5%`.
- Converts `.mp4`, `.mov`, `.avi`, and `.mkv` videos to `.webm` (`libvpx-vp9` CRF `32` + `libopus` `96k` audio via `ffmpeg`, deduplicated by SHA-256) and deletes originals after verification.
- Skips metadata/app icons (`og.png`, `icon.png`, `apple-icon.png`, `favicon.png`, `opengraph-image.png`, `twitter-image.png`) and `models/` directories, and rewrites resolved local references across `apps/`, `packages/`, and `docs/`.

## Build & Deployment Optimization

- **Vercel Upload Exclusions (`.vercelignore`)**: Excludes non-deployment paths (`.agents/`, `apps/*/android/`, `android/`, `docs/`, `assets/`, legacy root `/public/`, `.turbo/`, `**/.next/`, `**/.next_old*/`, `**/out/`, `coverage/`, and `*.log`) while keeping every app's `apps/*/public/` intact.
- **Turborepo Cache Exclusions (`turbo.json`)**: `tasks.build.outputs` excludes `!.next/cache/**` and `!.next/dev/**` so cached build artifacts stay lean (while `build:mobile` retains `out/**`).
- **Next.js Production Configs (`apps/*/next.config.{ts,js}`)**: All 17 app configs set `experimental.turbopackFileSystemCacheForBuild: false`, `experimental.serverSourceMaps: false`, and `experimental.optimizePackageImports: ["@mono/components", "@mono/rose", "lucide-react"]`; `apps/calculator/next.config.ts` also disables production webpack persistent caching (`config.cache = false`).
- **Tree-Shaking & Subpath Exports (`@mono/components`)**: `packages/components/package.json` declares `"sideEffects": ["*.css"]` and adds a `./markdown` subpath export (`src/components/markdown/index.ts`) alongside `.` and `./tokens.css`.
- **Runtime CDN Loader for Client-Side Whisper (`@mono/rose`)**: `packages/rose/src/utils/speechService.ts` loads `@huggingface/transformers@4.2.0` in the browser from jsDelivr via an indirect runtime `import()` (with an injectable loader hook for tests) so Turbopack/Webpack never bundles `onnxruntime-web` WASM binaries into app builds.

## Environment Verification

```bash
npm run env
```

This compares every `.env.sample` against the sibling `.env.local` and reports:
- Keys present in `.env.sample` but missing from `.env.local` (missing keys).
- Keys whose value is empty or still a placeholder in `.env.local` (missing values).

It never prints secret/actual values — it only reports key names and status. `npm run env` is script-based and must pass before code changes are committed.

Each app and package that uses environment variables must maintain a `.env.sample` that declares every key its code references. When you add a new env key to code, add it to `.env.sample` too.

### Consolidated `.env` (`npm run global-env`)

```bash
npm run global-env
```

Compiles every app's environment into a single `.env` at the repo root: key names and values come from each app's `.env.local` (falling back to `.env.sample`), and the output is grouped into a **CONFIG** section (non-secret keys — `NEXT_PUBLIC_*`, publishable keys, URLs, models, limits) and a **SECRET** section (credentials and API keys). Duplicate keys shared across apps are emitted once with an `# Apps:` annotation; conflicting values across apps are reported on the console without printing their values. The generated `.env` is gitignored and should never be committed.

## Getting Started

```bash
# Install dependencies
npm install

# Run a specific app in dev mode
npm run dev -w @mono/api
npm run dev -w @mono/machi-asia
npm run dev -w @mono/rose
npm run dev -w @mono/calculator-app
npm run dev -w @mono/docs
npm run dev -w @mono/hells-forge
npm run dev -w @mono/terra-price
npm run dev -w @mono/mmm
npm run dev -w @mono/notes
npm run dev -w @mono/budgeter
npm run dev -w @mono/watermark
npm run dev -w @mono/admin

# Build all apps and packages
npm run build

# Lint all packages
npm run lint
```

Each app requires a `.env.local` with Supabase credentials (copy from `.env.sample`):

```
NEXT_PUBLIC_SUPABASE_URL=your-supabase-url
SUPABASE_PUBLISHABLE_KEY=your-supabase-publishable-key
```

> **Canonical Supabase project:** `https://zyatzdkapdqngwyhiqqn.supabase.co`. All migrations, DDL, edge functions, and data changes must target this project only. `NEXT_PUBLIC_SUPABASE_URL` must resolve to this URL; if a connected tool or agent points to a different project, correct it before applying any schema or data change.

## Mobile & Over-The-Air (OTA) Updates

All client-facing applications (`calculator`, `docs`, `hells-forge`, `machi-asia`, `rose`) support hybrid distribution on both Web and Android (Google Play Store) via **Capacitor** and **Capgo**.

### Android Package Identifiers
- **Calculator**: `asia.machi.calculator`
- **Docs**: `asia.machi.docs`
- **Hell's Forge**: `asia.machi.hellsforge`
- **Machi Asia Portal**: `asia.machi.portal`
- **Rose AI**: `asia.machi.rose`
- **Budgeter**: `asia.machi.budgeter` (Capacitor ready)
- **Watermark Studio**: `asia.machi.watermark` (Capacitor ready)

### Mobile Build & Sync Workflow

```bash
# 1. Build static export for mobile
npm run build:mobile -w @mono/calculator-app

# 2. Sync web assets and plugins with the native Android project
npm run cap:sync -w @mono/calculator-app

# 3. Generate Android App Bundle (.aab) binaries for Google Play Store across apps
npm run bundle:android

# 4. Or open a specific project in Android Studio (for manual signing / emulator run)
npm run cap:open:android -w @mono/calculator-app
```

### Live Updates (OtaKit) & OTA Progress Notification
- Live OTA updates are distributed seamlessly via `@otakit/capacitor-updater`.
- The organization-standard `<OtaUpdateNotifier />` component from `@mono/components` is mounted in the root layout of every client app.
- During active update downloads, a sleek top glassmorphism pill displays real-time status and installation notifications, automatically dismissing once the update bundle is verified and ready.
- **Automated CI/CD**: The `.github/workflows/otakit-ota.yml` workflow automatically builds and uploads OTA bundles to OtaKit upon pushes to `main` (requires `OTAKIT_TOKEN` in GitHub repository secrets).
- **Manual / Local CLI Deploy**: Run `npm run deploy:ota` to build and upload OTA bundles directly from your local terminal.


## Project Structure

```
mono/
├── apps/
│   ├── admin/          # Unified multi-site admin portal at admin.machi.asia (Next.js)
│   ├── api/            # Centralized API service & Interactive Explorer (Next.js)
│   ├── budgeter/       # Subscription planner, PnL, wallet forecast & peer debts (Next.js)
│   ├── calculator/     # Multi-game production calculator (Next.js)
│   ├── docs/           # Documentation site (Next.js)
│   ├── hells-forge/    # Multiplayer 2D sandbox (Next.js)
│   ├── machi-asia/     # Showcase + billing hub (Next.js)
│   ├── mmm/            # Collaborative Minecraft Mod Manager (Next.js)
│   ├── notes/          # Markdown & Knowledge Graph workspace (Next.js)
│   ├── portfolio/      # Personal portfolio landing page (Next.js)
│   ├── rose/           # Custom AI agent companion (Next.js)
│   ├── terra-price/    # Agricultural commodity price predictor (Next.js)
│   └── watermark/      # Private client-side photo watermarking studio (Next.js)
├── packages/
│   ├── api-client/     # Standardized typed API client
│   ├── app-config/     # Shared app/route/env/CORS configuration
│   ├── auth/           # Authentication & privacy registry (pure components/hooks)
│   ├── components/     # Shared UI components & design system tokens
│   ├── database/       # Data/store layer, SQL migrations, & quota engine
│   ├── rose/           # Rose AI client components, speech utils, & agent engine
│   └── sync/           # Realtime DRESS input & client transports
├── docs/
│   ├── adr/            # Architecture Decision Records
│   ├── API.md          # API documentation conventions
│   ├── ARCHITECTURE.md # Architecture overview
│   └── user-manual/    # User-facing documentation (per app)
├── AGENTS.md           # AI agent instructions
├── CONTRIBUTING.md     # Contribution guidelines
├── DESIGN.md           # Design principles
├── SECURITY.md         # Security policies
└── CHANGELOG.md        # Version history
```

## License

See [LICENSE](./LICENSE) for details.
