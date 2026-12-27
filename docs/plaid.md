# Plaid integration plan

## Set up your existing developer account

1. Sign in to the [Plaid Dashboard keys page](https://dashboard.plaid.com/developers/keys). Copy the client ID and **Sandbox** secret into an ignored local server environment file. The first integration uses simulated accounts.
2. Configure the following names for the planned backend. Supply actual values locally. Keep the secret out of browser JavaScript, chat and Git.

   ```dotenv
   PLAID_ENV=sandbox
   PLAID_CLIENT_ID=
   PLAID_SECRET=
   ```

3. Once phase 3 is implemented, sign into Expense Tracking and choose **Connect account**. The server will call `/link/token/create` with the signed-in user's stable ID, `products: ["transactions"]`, `country_codes: ["CA"]`, the app name and language. Point the Sandbox client at `https://sandbox.plaid.com`.
4. Select a supported Sandbox test institution in Link. For standard non-OAuth test flows use `user_good` and `pass_good`. For OAuth test institutions follow their simulated redirect flow and configure the permitted redirect URI in the Plaid Dashboard. [Sandbox credentials](https://plaid.com/docs/sandbox/test-credentials/)
5. On success, the browser sends the public token to the backend once. Confirm the server exchanges it at `/item/public_token/exchange` and starts `/transactions/sync`. Accounts can appear before history is ready. Verify a posted purchase in the app and check the same month's total after reloading.
6. For webhook testing, supply a publicly reachable HTTPS callback for the local handler and trigger a Sandbox update. Verify the webhook schedules work and an identical delivery leaves totals stable. This test can run before Cloudflare deployment. [Plaid Transactions integration](https://plaid.com/docs/transactions/add-to-app/)

## Integration sequence

1. Start in Plaid Sandbox. Use the Transactions product and set `country_codes` to `CA` for the initial Canadian flow. Verify chequing and credit card coverage with the target institutions before production.
2. Create a Link token through the authenticated API. In the browser, open Plaid Link. Pass the single-use public token back to the server after Link succeeds. Exchange it server-side and queue the first sync.
3. Call `/transactions/sync` on the server. Stage all pages of added, modified and removed entries. Apply changes and advance the cursor in one database transaction. Retry a pagination mutation from the original cursor, and serialize sync work per Item.
4. Verify incoming webhook signatures using Plaid's documented verification flow. Acknowledge verified webhooks promptly and enqueue work durably. Use `SYNC_UPDATES_AVAILABLE` to schedule sync. Keep retries and repeated deliveries idempotent.
5. Normalize Plaid's amount convention at the API boundary. Exclude transfers and card payments from purchase totals. Handle pending-to-posted replacement using provider linkage when present, while applying removals and additions from Sync. Preserve the reporting currency.
6. Surface first sync, stale data and reconnection states. Use Link update mode for repairable connections. Remove the Item from Plaid on disconnect and apply the product's data retention policy.
7. Before production, confirm institution support, consent text and data retention. Exercise initial sync, pagination, duplicate events, modified or removed entries, token failures and disconnect behaviour in Sandbox.

## References

- [Plaid Link](https://plaid.com/docs/link/)
- [Plaid Transactions](https://plaid.com/docs/transactions/)
- [Transactions API](https://plaid.com/docs/api/products/transactions/)
- [Webhook verification](https://plaid.com/docs/api/webhooks/webhook-verification/)
