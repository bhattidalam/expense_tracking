# Deploying

## Branches

Work goes by pull request: feature branch → `develop` → `sandbox` → `main`.

| Branch | Deploys to | Database | Plaid |
| --- | --- | --- | --- |
| `develop` | nothing (tests and build only) | | |
| `sandbox` | `expense-web-sandbox`, `expense-sync-sandbox` | its own Supabase project | Sandbox |
| `main` | `expense-web`, `expense-sync` | the production Supabase project | Production |

Never point a Sandbox Worker at the production database. Both share one job queue per database, and a Sandbox Worker would fail real bank syncs.

## First Sandbox deployment

1. Create a second Supabase project. Apply the schema:
   `supabase link --project-ref <sandbox-ref>` then `supabase db push`. Do not load `seed.sql`.
2. In its dashboard, under Authentication, add your user and turn off new sign-ups.
3. Sign in to Cloudflare from the repository root: `npx wrangler login`.
4. Set the secrets. Each command prompts for the value, so it stays out of files and shell history.

   ```sh
   for name in SUPABASE_URL SUPABASE_PUBLISHABLE_KEY PLAID_CLIENT_ID PLAID_SECRET; do
     npx wrangler secret put $name -c apps/web/wrangler.jsonc --env sandbox
   done
   for name in SUPABASE_URL SUPABASE_SERVICE_ROLE_KEY PLAID_TOKEN_KEY PLAID_CLIENT_ID PLAID_SECRET; do
     npx wrangler secret put $name -c apps/sync/wrangler.jsonc --env sandbox
   done
   ```

   `PLAID_SECRET` is the **Sandbox** secret. `SUPABASE_SERVICE_ROLE_KEY` takes the project's secret key (`sb_secret_…`).
   `PLAID_TOKEN_KEY` is new for Sandbox: generate it with `openssl rand -hex 32`.
5. `npm run deploy:sandbox`
6. To receive webhooks, add the variable `PLAID_WEBHOOK_URL` to `expense-web-sandbox` in the Cloudflare dashboard:
   `https://expense-web-sandbox.<your-subdomain>.workers.dev/api/webhooks/plaid`
7. Sign in, connect the Plaid test bank (`user_good` / `pass_good`), and check that transactions arrive.

After the first deploy, watch the Worker logs for `exceededCpu`; the free plan allows 10 ms of CPU per run.

## Automatic deploys

In GitHub, create the environments `sandbox` and `production`. Give each the secrets `CLOUDFLARE_API_TOKEN`
(from the "Edit Cloudflare Workers" template) and `CLOUDFLARE_ACCOUNT_ID`, then the variable `DEPLOY_ENABLED=true`.
Worker secrets stay in Cloudflare; GitHub never holds the Plaid or Supabase keys.

Database migrations are applied by hand with `supabase db push` before deploying code that needs them.

## Production

Repeat the steps without `--env sandbox` (use `--env=""`), with the production project and Production keys, and
reuse the existing `PLAID_TOKEN_KEY` so the connected bank keeps working. Stop the local worker first.

From this Mac, `npm run deploy:production` on a clean `main` does both Workers in one step. It reads the keys from
`.env.plaid-live` and `.env.plaid-live.worker`, uploads them as Worker secrets, and refuses to run while the local
live worker is running or new sign-ups are allowed.
