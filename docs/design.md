# Dashboard design

The web app follows the [approved canvas](https://claude.ai/artifact/JVQga25Jwav8HCd2gNDKyY): light, black and white, set in Urbanist, with a top menu. The styles are in `apps/web/app/app.css`.

The Overview shows four figures, six months of spending as bars with a line across the top, a category ring and recent expenses. Cash after card balances is available chequing plus current savings, less what the cards owe. It shows as unavailable when any of those balances is missing. Savings appear only where the sync keeps them: Plaid Sandbox keeps them, and the live import is limited to chequing and credit cards.

`/demo` shows the same screens with made-up data from `apps/web/components/demo.mjs`.

Below 600px wide the web app follows the iPhone app: a black tab bar with icons, a round add button beside the title, paired figure cards, two-line transaction rows and accounts as one list.
