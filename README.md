# Campus Cash

Campus Cash is a student finance workspace for tracking spending, planning budgets, saving toward goals, and understanding college costs. It combines a practical finance dashboard with an interactive Three.js campus scene.

## Live demo

[Open Campus Cash](https://campus-cash-student-budget.ap294105.chatgpt.site)

Netlify alias: <https://campus-cash-e4c38212.netlify.app>

## Features

- Transaction, income, savings, and account tracking
- Monthly budgets, safe-to-spend daily allowance, and spending insights
- Savings goals with animated 3D progress feedback
- Recurring bill reminders and roommate expense splitting
- CSV bank-statement import with review and duplicate protection
- Local receipt OCR and offline expense drafts
- College fee planning, reports, CSV exports, and Excel workbook sync (`QUICK ENTRY` template)
- Admin directory with provisioning, status controls, and role assignments
- Audit search, compliance report export, retention policy, backup policy, and system health panels
- Communication, developer, workspace, and infrastructure control panels
- Responsive layout, installable web app metadata, reduced-motion support, and light mode

## Local development

Requirements:

- Node.js 22.13 or newer
- npm

Install dependencies and start the development server:

```bash
npm install
npm run dev
```

Open <http://localhost:3000>.

Create a production build with:

```bash
npm run build
```

Preview the built Worker locally with Wrangler:

```bash
npm run start
```

Run checks and maintenance scripts:

- `node tests/student-planner.mjs` — run unit and API route tests for planner helpers, `/api/planner`, `/api/finance`, `/api/admin`, and `app/chatgpt-auth.ts` (uses Node's built-in `node:sqlite`)
- `npx tsc --noEmit` — run TypeScript type-checking
- `npm run lint` — run `oxlint`
- `npm run format` — format files with `oxfmt`
- `npm run db:generate` — generate Drizzle SQLite/D1 migrations from `db/schema.ts`

The project uses Vinext, React, Three.js, Tailwind CSS, Recharts, and Cloudflare Workers-compatible output. `vite.config.ts` reads `.openai/hosting.json` (`d1: "DB"`) and configures a local D1 binding (`site-creator-d1`) via `@cloudflare/vite-plugin`, keeping local Wrangler/Miniflare state in `.wrangler/`. Drizzle migrations live in `drizzle/`, and ChatGPT identity authentication protects private workspaces.

In local or proxied environments, `app/chatgpt-auth.ts` reads the authenticated identity from request headers (`oai-authenticated-user-id`, `oai-authenticated-user-email`, and optional percent-encoded UTF-8 `oai-authenticated-user-full-name` with `oai-authenticated-user-full-name-encoding: percent-encoded-utf-8`). Requests without non-empty user ID and email headers redirect to `/signin-with-chatgpt` for pages or return `401` on API routes.

## Data import & export

- **CSV bank-statement import**: Supports files up to `2 MB` and `500` valid rows per import. Required columns are `Date` (`YYYY-MM-DD`), `Description` (or `Name`/`Merchant`/`Narration`), and either `Amount`/`Amount (INR)` or `Debit`/`Credit` (`Withdrawal`/`Deposit`), with optional `Type`, `Category`, `Account`, and `Payment Method`. Amounts are validated in integer paise (`1` to `10,000,000,000`), and duplicate entries are skipped on both preview and server import.
- **Excel workbook export**: Populates rows `8–1007` of the `QUICK ENTRY` sheet in `public/College_Student_Budget_and_Finance_Dashboard.xlsx` with up to `1,000` saved transactions.
- **Local receipt OCR**: Uses `tesseract.js` entirely in the browser, extracts totals and `YYYY-MM-DD` or `DD/MM/YYYY` receipt dates, and asks for confirmation before creating a transaction.

## Project structure

- `app/layout.tsx` — root layout enforcing authenticated access and PWA metadata
- `app/page.tsx` — main dashboard and admin experience
- `app/chatgpt-auth.ts` — ChatGPT identity header parser and sign-in/out helpers
- `app/api/me/route.ts` — current authenticated user profile endpoint
- `app/api/finance/route.ts` — authenticated finance operations
- `app/api/planner/route.ts` — recurring bills and roommate split data
- `app/api/admin/route.ts` — administrator controls and audit data
- `components/student-upgrades.tsx` — daily allowance, quick expense, planner UI, and Excel export
- `components/money-scene.tsx` — interactive Three.js hero money core scene
- `components/spatial-backdrop.tsx` — animated 3D background scene
- `components/campus-explorer.tsx` — interactive 3D navigation landmarks
- `lib/student-planner.ts` — date validation, recurrence, split rounding, and CSV parser
- `tests/student-planner.mjs` — unit and API route tests for planner, finance, admin, and auth modules
- `public/sw.js` and `public/offline.html` — service worker and offline expense draft fallback
- `public/College_Student_Budget_and_Finance_Dashboard.xlsx` — Excel dashboard template populated by the workbook export
- `public/3d/` — GLB models used by the scene
- `db/` and `drizzle/` — database schema (`db/schema.ts`, `db/index.ts`, `db/env.d.ts`) and SQL migrations
- `vite.config.ts`, `drizzle.config.ts`, `next.config.ts`, `netlify.toml` — build, D1 binding, Drizzle, and hosting configuration

## Security notes

User finance queries are scoped to the authenticated user, and accounts marked `suspended` or `deactivated` in `admin_account_controls` are blocked (`403`) across `/api/finance`. `app/chatgpt-auth.ts` rejects whitespace-only identity headers and restricts `return_to` redirects to safe relative paths. Admin routes (`GET`/`POST /api/admin`) are restricted to the configured administrator identity and record administrative actions in `audit_logs`. Provider-dependent controls such as SMS delivery, SSO, CAPTCHA, cloud backups, vulnerability feeds, and canary routing remain gated until their external provider is connected.

Do not commit provider credentials, tokens, local environment files, database exports, or generated build artifacts.

## Deployment

The hosted version is published through OpenAI Sites using the project manifest in `.openai/hosting.json`. A deployment should run the production build, package the generated output, and publish the saved version through the Sites workflow.
