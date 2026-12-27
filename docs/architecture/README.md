# Architecture

One web Worker serves the pages and the API. A second, private Worker does everything that needs the Plaid
access tokens. Both run on Cloudflare's free plan, and data lives in Supabase.

> This describes the hosted design in [pull request 6](https://github.com/bhattidalam/expense_tracking/pull/6).
> Until that is merged, the code on `develop` still runs locally only, and file paths below may not exist yet.

## System

![System overview](system.svg)

- The browser signs in with Supabase Auth directly, using the publishable key from `GET /api/config`.
- The web Worker also calls Plaid, to create Link tokens and fetch webhook verification keys.
- Only the sync Worker holds the Supabase service key and the token encryption key.

## Request checks

![API request checks](api-request.svg)

| Rule | Detail |
| --- | --- |
| Row-level security | A signed-in user reads only their own profile, connections, accounts and transactions. |
| Writes by a user | Only manual CAD purchases on their own CAD account. |
| Private schema | Tokens, cursors and jobs are not reachable by signed-in users. |
| Manual purchase | Merchant 1 to 80 characters, amount 0.01 to 999,999.99, date not in the future, known category. |
| Repeat submit | Same idempotency key and same values returns the first entry; different values get 409. |
| Listing | Valid month, account and category; search up to 160 characters; 50 rows per page. |
| Request bodies | Must be a JSON object, otherwise 400. |

## Connecting a bank

![Connect a bank](connect-bank.svg)

In production, Link is limited to chequing and credit card accounts, and other account types are dropped
during sync. Savings accounts are not included yet.

## Plaid webhooks

![Plaid webhook checks](webhook.svg)

## Syncing

![What starts a sync](sync-triggers.svg)

![One sync run](sync-run.svg)

![Sync job states](job-states.svg)

| Condition | What happens |
| --- | --- |
| Two runs want the same bank | One job row per bank, claimed with `for update skip locked` and a 5 minute lease. |
| Request arrives while running | The job is flagged and queued again when the run finishes. |
| Run is cut off (for example CPU limit) | The lease expires and the job is reclaimed; past six attempts it is marked failed. |
| Temporary error | Retried after 5, 10, 20, 40 and 80 seconds; the sixth failure marks the job failed. |
| Timing of retries | Retries are picked up by the 5 minute trigger, so the real wait can be longer. |
| Permanent error | Invalid token, unknown Item, bad API keys or missing Plaid settings fail at once. |
| Login expired | Connection shows `reauth_required` and is skipped until the user reconnects. |
| Data changes during paging | The pull restarts from the saved cursor, up to three tries. |
| Plaid history not ready | Changes are saved and the job runs again after at least 15 seconds. |
| Incremental only | Each run asks for changes after the saved cursor. The cursor moves only with the data. |

## Disconnecting

![Disconnect a bank](disconnect.svg)

## Data

![Data model](data-model.svg)

Every account and transaction also carries its owner's id. Amounts are whole numbers in minor units.

## Releases

![Release checks](deployment.svg)

| Branch | Deploys to | Database | Plaid |
| --- | --- | --- | --- |
| `develop` | nothing | | |
| `sandbox` | sandbox Workers | its own Supabase project | Sandbox |
| `main` | production Workers | production project | Production |

- Never point a Sandbox Worker at the production database. They would share one job queue.
- Database migrations are applied by hand, before deploying code that needs them.
- Secrets are Cloudflare Workers secrets. GitHub holds only the Cloudflare deploy token and account id.
- The token encryption key must be kept: without it, stored bank connections have to be linked again.

## Free plan limits to watch

10 ms of CPU and 50 outgoing requests per run, 5 cron triggers per account. A large first import may exceed
the CPU limit; check the Worker logs for `exceededCpu`.

## Editing the diagrams

They were drawn with the [diagram-design](https://github.com/cathrynlavery/diagram-design) skill
(`npx skills add cathrynlavery/diagram-design`), using its default colours.
