# Expense Tracking

A responsive frontend for reviewing spending across chequing and credit card accounts. The prototype uses fictional CAD transactions and runs without dependencies.

## Run locally

From the project folder, use Node.js 22.9 or later to start the frontend preview.

```sh
npm run dev
```

Open [localhost:4173](http://localhost:4173). Use **Connect account** to try the account-linking flow with a demo chequing account or credit card. Open **Transactions** to record a purchase for the selected month. Demo changes reset on reload.

## Project plan

- [Product plan](plan/product.md)
- [Dashboard design](plan/design.md)
- [Architecture](plan/architecture.md)
- [Plaid integration plan](plan/plaid.md)

## Repository layout

```text
src/
  web/
    package.json
    server.mjs              Local prototype server
    public/
      index.html            Dashboard entry point
      src/                  UI logic, demo data and styles
  supabase/
    config.toml             Local Supabase CLI configuration
plan/                       Product, design and integration plans
package.json                Workspace and root development command
```

Frontend code lives in `src/web/`, the future Next.js app root. The current static prototype is under `public/`. Database configuration and migrations belong in `src/supabase/`. Run Supabase CLI commands from the root with `--workdir src`.

## GitHub tracking

Push changes to `develop` and open a pull request with `main` as the base. Merge through GitHub review.

Run `git fetch origin` and `git status -sb` to check local changes and branch divergence. Use `git log --oneline HEAD..origin/main` for incoming commits, `gh pr status` for pull requests, and `gh run list` for workflow runs.
