# Plaid integration

## Goal

Review Canadian chequing and credit card balances, transactions, and spending trends across banks. Keep card payments visible in the ledger and exclude them from spending. Workflow `wf_c9b1ceaaafd271b9`.

## Scope

- Next.js web app for Canadian accounts, with Plaid Transactions for ongoing history and synced balance snapshots. Link initializes Transactions and requests 730 days for new Items (`SELECT-005`, `SELECT-013`, `TXN-009`, `TXN-010`).
- Balance snapshots come from `/accounts/get` during sync. The separate, billed real-time balance endpoint is outside this change (`BAL-001`, `BAL-002`, `BAL-008`).
- The existing RBC Item stays connected. An optional history expansion for that Item requires a separate migration plan to preserve its imported history and existing references before relinking.

## Human tasks

| Task | Why it matters | Where | State |
| --- | --- | --- | --- |
| Verify Canadian Transactions access | Enables Canadian bank connections | Plaid Dashboard | Verified in Production and Sandbox |
| Register the exact redirect URI if OAuth redirects are needed | Lets Link return to this app for institutions that require a redirect | Plaid Dashboard | Pending for broader OAuth coverage |
| Register a reachable HTTPS webhook receiver | Enables automatic updates for the app outside a loopback-only preview | Plaid Dashboard and hosting | Pending for automatic production updates |

## Implementation checklist

- [x] Apply account, month, and year filters to the ledger and spending reports.
- [x] Identify card payments from imported categories and recognizable descriptions. Keep them in the ledger and exclude them from spending.
- [x] Show consolidated CAD balances and monthly spending for up to six months.
- [x] Request 730 days in initial Link. Keep update mode and saved cursors intact.

## Acceptance

The production build and eight automated tests passed. Browser checks covered account and date filters, the monthly trend, and the combined balance. Both seeded Sandbox users passed account-isolation and reporting checks. Plaid Sandbox accepted the new Link request. A synthetic Canadian connection imported transactions and was then removed.

Plaid acceptance remains open for the production OAuth redirect, the public webhook, and their setup verification (`CHECK-007`, `CHECK-009`, `CHECK-014`). The loopback live preview can use **Sync now** on Accounts.

## Maintenance

Consult Plaid build guidance before changing Plaid-facing code. Rerun acceptance for the changed code. Canadian product behavior and availability follow the official Plaid documentation.

## How to test

1. Open the Sandbox dashboard and sign in with a seeded demo user.
2. In Transactions, choose an account and a month. Check that changing pages preserves those choices and that the list shows only that account’s activity.
3. Open Overview. Compare its latest balance snapshots and monthly spending trend with the selected account and period.

## Decisions made

- Confirmed scope covers ongoing transactions, current balance snapshots, and consolidated reporting. Identity verification, account numbers, and moving money are outside this app’s scope.
- Checked Canadian Transactions access in the connected Plaid Dashboard. Additional products are unnecessary for the requested views.

## Open questions

- Whether to plan a data-preserving relink of the existing RBC Item for a longer initial history window.
