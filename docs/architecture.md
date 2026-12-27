# Architecture

Repository layout: `apps/web` (Next.js pages and API), `apps/sync` (bank sync worker), `apps/ios` (iPhone app), `packages/core` (shared code), `supabase` (migrations and tests). Paths under `src/` in the notes below describe the earlier layout.

## Frontend now

`src/web/public/index.html` owns the layout. `src/web/public/src/styles.css` defines the responsive design system. `src/web/public/src/app.js` handles page navigation, the chart, filters and demo dialogs. `src/web/public/src/data.js` supplies the model and fixtures. All amounts use integer cents. Demo connections and manually entered transactions live in browser memory and reset on reload.

The dashboard uses a black canvas, high-contrast type, thin dividers and outlined controls. CSS card artwork uses neutral finishes for linked accounts and appears in account details and the transaction flow. Entry and hover motion respects reduced-motion settings.

## Integration design for review

Use Supabase Auth and Postgres for identity and storage. The connected project is `yybdkevhsdlcsonisrrr`. During this review its public schema contained no tables. Codex MCP provides project administration. End users sign into the app through Supabase Auth.

Keep the Next.js application rooted at `src/web/`. Migrate the four prototype views into App Router pages under `app/`, shared wallet and chart components into `components/`, and same-origin API route handlers into `app/api/`. Keep application clients under `lib/supabase/` and server-only bank integration code under `lib/plaid/`. Keep database migrations, row-level policies and seed SQL under the separate `src/supabase/` project. The root development command loads the local environment file. Only browser-safe configuration may be exposed to client components.

Implement the same-origin API in Next.js route handlers. Keep request handlers on standard Request/Response interfaces so a future Cloudflare Worker can reuse them. A separate local worker consumes durable Postgres sync jobs. The browser calls the API with a Supabase user access token. The API verifies the token, derives the owner from its subject, and queries Supabase with the user's JWT for dashboard reads. Only the sync service holds privileged database credentials.

Keep connection secrets, sync cursors and jobs in an unexposed schema. Use authenticated owner-scoped row-level security on accounts and transactions, explicit grants and owner-consistent foreign keys. Enforce uniqueness on Item and provider transaction identities, and use an owner-scoped idempotency key for manual entries. Index transactions by owner, reporting date and ID for stable paging. Store access tokens encrypted with a separately managed server-side key. [Supabase Data API security](https://supabase.com/docs/guides/api/securing-your-api)

| Entity | Core fields |
| --- | --- |
| User | ID, display currency, time zone |
| Connection | Owner, provider Item ID, institution, encrypted access token, sync cursor, last successful sync, status |
| Account | Connection, provider account ID, name, mask, subtype, currency, nullable available and current balances, balance timestamp |
| Transaction | Account, provider transaction ID, date, signed minor units, currency, merchant, category, pending state |
| Sync job | Connection, attempt count, scheduled time, status |

Keep provider IDs unique within their documented scope. Apply connection and transaction lookups through the authenticated owner. Put the access token in a server-only encrypted store. Keep tokens, bank credentials and raw financial payloads out of application logs.

## API proposal

| Endpoint | Purpose |
| --- | --- |
| `POST /api/connections/link-token` | Create a short-lived Plaid Link token |
| `POST /api/connections/exchange` | Exchange the public token and queue initial sync |
| `GET /api/accounts` | Load accounts and connection status |
| `GET /api/transactions?month=&category=&query=&cursor=` | Find and page through transactions |
| `GET /api/overview?month=` | Load metrics, chart and category totals |
| `POST /api/transactions` | Validate account ownership, CAD cents, category and date. Save a manual expense and return its ID |
| `DELETE /api/connections/:id` | Disconnect an institution and apply the retention policy |
| `POST /api/webhooks/plaid` | Validate and enqueue provider events |

Calculate production totals from normalized transactions on the server. Keep totals in one currency and distinguish available, current and last-synced balances wherever shown. The overview sums available CAD balances from chequing accounts only. When any included balance is unavailable, show that the combined amount is unavailable. A reporting-month filter or a manual transaction does not change the latest balance snapshot. Define transaction-date handling in the user's reporting time zone and keep merchant fallback text for records that lack a merchant.

## Delivery phases

| Phase | Work | Evidence for review |
| --- | --- | --- |
| 1 · Identity and storage | Add versioned migrations, Supabase sign-in, private token storage and ownership policies. Seed a test user with fictional CAD accounts. | Two test users can each read their own records. Requests using the other user's account ID fail. |
| 2 · Dashboard API | Introduce a data adapter in front of the fixture access in `src/web/public/src/app.js`. Load wallet cards from accounts, metrics and category breakdown from overview, and merchant search from transactions. POST manual purchases and refresh affected views after success. Derive month choices from available history. | A purchase survives reload. Wallet balance, chart and category totals follow their documented rules. Empty, loading and retry states work without showing sample balances. |
| 3 · Plaid Sandbox | Implement Link token creation, browser Link, public-token exchange, encrypted Item storage and initial transaction sync. Start here with the [developer setup steps](plaid.md). | Link a Sandbox institution, close and reopen the app, and find the imported accounts and transactions under the same user. |
| 4 · Updates and recovery | Verify webhook JWT and body hash, durably enqueue before acknowledgement, serialize work per Item, and commit each complete sync batch with its cursor. Retry transient failures with backoff. Support update mode and disconnect. | Replayed events create no duplicates. A failure halfway through pagination preserves the prior cursor. A removed transaction disappears from every aggregate. |
| 5 · Cloudflare deployment, later | Move HTTP routing to Workers. Replace the local job runner with a scheduled or queued consumer. Configure production OAuth redirects, webhook URL and runtime secrets per environment. | Repeat Sandbox acceptance tests against the deployed staging URL before requesting production access. |

## Reporting and reconciliation

Use one posted-expense dataset for the headline, chart, category breakdown and prior-month comparison. Include purchases and subtract matched refunds. Exclude pending records, internal transfers and card payments. Keep manual purchases identifiable by source and flag possible imported duplicates for review before merging. Never aggregate unlike currencies. Store provider calendar dates as dates to avoid midnight shifts.

On first link, display syncing until data arrives. A successful sync with no purchases yields a genuine empty state. If a later sync fails, retain the prior snapshot and show its timestamp. For disconnect, stop sync work, remove the Item at Plaid, then apply the agreed retention policy and invalidate dashboard data.

## Decisions for review

Proposed defaults are Canadian CAD accounts, email-based Supabase sign-in and a distinct demo mode. Before implementing disconnect, decide whether imported history should be deleted immediately or retained at the user's request. [One-page architecture review](architecture-review.html)
