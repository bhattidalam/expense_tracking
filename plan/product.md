# Product plan

## First release

People can review posted expenses from linked chequing and credit card accounts in one dashboard. Start with CAD and institutions that support Plaid Transactions in Canada. Confirm specific institution coverage during the backend phase.

| View | First-release behaviour |
| --- | --- |
| Overview | Available chequing balance, total spend, transaction count, average expense, prior-period comparison, chart, accounts and recent activity |
| Transactions | Search merchant names, filter by category and period, inspect a transaction and record a manual purchase |
| Accounts | See linked accounts as cards with masked account numbers, balances and connection state. Start Link and eventually reconnect or remove an institution |
| Categories | See where spending went, with a percentage and amount for each category |

The frontend prototype covers these views with sample data. The connection dialog lists a fictional institution and can add a demo chequing account or credit card. The sample calendar starts in November 2026. Filters use calendar months.

## Delivery

1. Frontend prototype with responsive views and demo data.
2. Backend with authenticated sessions, persistent accounts and a Plaid Sandbox connection.
3. Transaction sync, reconciliation, dashboards and account lifecycle handling.
4. Production readiness review and institution coverage testing.

## Acceptance criteria

- The available balance sums chequing accounts and stays tied to the latest balance snapshot when the spending month changes.
- The chart, headline totals and category totals reconcile for the selected month.
- Credit card payments and internal transfers are excluded from spending totals to avoid counting the same purchase twice.
- Posted refunds for spending categories reduce net spend. Pending charges are visible in the production transaction list and excluded from posted totals.
- Users can see loading, empty, error and reconnect states once live data is available.
- Keyboard users can navigate, filter transactions, open details and close dialogs. On phones, transactions remain readable without horizontal page scrolling.
