# Expense Tracking

A local dashboard for reviewing CAD expenses across chequing and credit card accounts. The app uses Supabase for sign-in and storage. Plaid Sandbox supplies simulated accounts and transactions.

## Run locally

For the interactive demo with fictional CAD transactions, run `npm ci` and `npm run dev`, then open [the dashboard](http://127.0.0.1:4173/demo). The local home page also opens this demo. Select the profile photo to sign in to the workspace.

Install Node.js 22.9 or later, Docker, and the Supabase CLI. Keep Docker running while you use the app.

```sh
npm ci
supabase start
supabase status
```

Create an ignored `.env` at the repository root. Use the local Supabase API URL and publishable key. Copy the Plaid client ID and Sandbox secret from the Plaid Dashboard. Generate a separate random value for the internal worker key with `openssl rand -hex 32`.

```dotenv
SUPABASE_URL=http://127.0.0.1:54321
SUPABASE_PUBLISHABLE_KEY=
SYNC_SERVICE_KEY=
PLAID_ENV=sandbox
PLAID_CLIENT_ID=
PLAID_SECRET=
```

Create an ignored `.env.worker` with the local Supabase service role key and a second, independently generated 32-byte hex value. Keep the encryption key for as long as you use the local database, since the worker uses it to decrypt existing connections.

```dotenv
SUPABASE_SERVICE_ROLE_KEY=
PLAID_TOKEN_KEY=
```

Run these in separate terminals.

```sh
npm run worker
npm run dev
```

Open [the local workspace](http://127.0.0.1:4173/overview) and sign in as `expense-demo@example.test` with `local-expense-test`. The seed also provides `expense-second@example.test` with the same local-only password and a separate workspace. Supabase applies migrations and loads fictional data on initial startup. An existing local database can apply new migrations with `supabase migration up --local`. Reset only a disposable local database if you need to reload the seed.

Choose **Connect account** to open Plaid Link. Search for **Tartan-Dominion Bank of Canada** and use the test credentials `user_good` and `pass_good` when prompted. Initial history can take a short time to arrive. Account balances, imported transactions, and manual purchases persist across reloads. The original [interactive prototype](http://127.0.0.1:4173/index.html) remains available for exploring fictional data without signing in. [Plaid Sandbox test credentials](https://plaid.com/docs/sandbox/test-credentials/)

For webhook testing, set `PLAID_WEBHOOK_URL` in `.env` to a public HTTPS URL that forwards to `/api/webhooks/plaid`, restart the app and worker, and then create a new Sandbox connection. For OAuth test institutions, register the app's redirect URL in the Plaid Dashboard and set `PLAID_REDIRECT_URI` to that URL before opening Link. [Plaid webhook documentation](https://plaid.com/docs/api/webhooks/webhook-verification/)

## Connect real Canadian accounts

The live app uses Plaid Production and limits the import to chequing and credit-card accounts that support Transactions. Check your target institutions in Link. Enable real-data access and Transactions for your application in the Plaid Dashboard, and configure the applicable Canadian use case under Link customization. [Plaid launch checklist](https://plaid.com/docs/launch-checklist/)

Use a separate Supabase project or isolated instance for real account data. Apply the migration in `supabase/migrations/` and provision your own app sign-in in Supabase Authentication. For hosted Supabase, use the migrations-only `supabase db push --remote` against the intended project. Leave the local seed and its test sign-ins in Sandbox. [Supabase migration guide](https://supabase.com/docs/guides/deployment/database-migrations)

Create an ignored `.env.plaid-live` at the repository root. Use your live instance's URL and publishable key, plus the Plaid client ID and **Production** secret. Generate a new internal worker key with `openssl rand -hex 32`.

```dotenv
SUPABASE_URL=
SUPABASE_PUBLISHABLE_KEY=
SYNC_SERVICE_KEY=
PLAID_CLIENT_ID=
PLAID_SECRET=
PLAID_LINK_CUSTOMIZATION_NAME=
PLAID_REDIRECT_URI=
PLAID_WEBHOOK_URL=
```

Set `PLAID_LINK_CUSTOMIZATION_NAME` if you configured a named Link customization. For a flow that redirects to your app, register the app's public HTTPS URL in Plaid and set `PLAID_REDIRECT_URI` to that exact URL. Set `PLAID_WEBHOOK_URL` to the public HTTPS URL for `/api/webhooks/plaid` to receive automatic updates. Until a webhook is reachable, use **Accounts → Sync now** to fetch updates that Plaid has available. [Plaid OAuth setup](https://plaid.com/docs/link/oauth/)

Create an ignored `.env.plaid-live.worker` containing the live instance's server key and a new encryption key from a separate `openssl rand -hex 32` invocation. Keep that encryption key to read previously saved connections.

```dotenv
SUPABASE_SERVICE_ROLE_KEY=
PLAID_TOKEN_KEY=
```

Build with `npm run build`. Start `npm run worker:live` and `npm run start:live` in separate terminals. Open the [live-mode entry point](http://127.0.0.1:4180/) or your registered HTTPS app URL. Sign in to Expense Tracking, choose **Connect account**, and complete Plaid Link using an account you are authorized to connect. Check that the account appears and a posted transaction persists after reload.

## Checks

```sh
npm run build
npm test
supabase test db
```

The Next.js dashboard and same-origin routes live in `apps/web/app/`. The local worker in `apps/sync/worker.mjs` reads the durable sync queue and holds the Supabase service role key. Shared bank, reporting and database code lives in `packages/core/`. The iPhone app belongs in `apps/ios/`. Migrations, local fixtures, and row-level security tests live in `supabase/`.

[Architecture and phases](docs/architecture.md) · [Plaid integration plan](docs/plaid.md) · [Product plan](docs/product.md) · [Dashboard design](docs/design.md)
