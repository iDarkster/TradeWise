# TradeWise

Trading education and paper-trading web application, primarily for Indian markets.

**Product journey:** Learn → Visualize → Practice → Improve.

## Start here

1. Read [`AGENTS.md`](./AGENTS.md) first. It is the master project map, module roadmap, dependency guide and shared contributor instructions.
2. Read [`docs/DECISIONS.md`](./docs/DECISIONS.md) before changing product rules, database schema, migrations or domain behavior.
3. Read [`docs/TESTING.md`](./docs/TESTING.md) for module-specific commands and handoff notes.
4. Frontend contributors must read [`frontend/DESIGN.md`](./frontend/DESIGN.md) and the complete canonical [`frontend/SPECIFICATION.md`](./frontend/SPECIFICATION.md).

## Stack

React + Vite + TypeScript; Node.js + Express + TypeScript; Prisma 7; PostgreSQL; REST API. The backend is a modular monolith. Supabase is prohibited.

## Repository state

The project is being built module by module. `AGENTS.md` distinguishes implemented foundation from planned module work. Do not assume an intended directory or feature is already implemented.

## Local setup

- Use the Node version specified in `.nvmrc`.
- Start the local PostgreSQL service with `docker compose up -d`.
- Configure local environment variables using safe local files. Never commit `.env`, `.env.test`, credentials or API keys.
- Copy `.env.example` to `.env` (development) and to `.env.test` (integration tests) and fill in real values. The backend validates its environment at startup and exits with a clear message when a value is missing or invalid.
- Follow `docs/TESTING.md` for safe test-database setup and backend commands.

## Backend commands

From the repository root:

```bash
npm run dev:backend     # development server
npm run typecheck       # TypeScript check for both workspaces
npm run lint            # ESLint for both workspaces
npm run build           # production build for both workspaces
```

From `backend/`:

```bash
npm run admin:bootstrap # interactive creation of the first administrator
```

`admin:bootstrap` is interactive: the password is read without echo, it is never accepted as a command-line argument, and it refuses to run when an administrator already exists.

## Database: the `trading` schema

The trading modules keep their tables in a dedicated PostgreSQL schema named
`trading`, created by `node-pg-migrate` and deliberately outside Prisma's
control. Prisma migrations still own `public`; both histories are applied with
`npm run db:migrate:all` (from `backend/`). Structure, rollback and reset rules,
the outbox contract and the `prisma migrate reset` hazard are documented in
[`docs/trading-core/DATABASE.md`](./docs/trading-core/DATABASE.md). The mounted
server routes, host auth bridge, environment variables and tests are documented
in [`docs/trading-core/SERVER.md`](./docs/trading-core/SERVER.md); the market
data runtime (provider, jobs, seed/sync scripts) in
[`docs/trading-core/MARKET.md`](./docs/trading-core/MARKET.md); and the market
client screens (Explore, All stocks, stock/index detail, search, ticker) in
- [`docs/trading-core/CLIENT.md`](./docs/trading-core/CLIENT.md) for the integrated client architecture, and [`docs/trading-core/FEATURES.md`](./docs/trading-core/FEATURES.md) for the six trading modules, scheduler jobs, and reconcilers.

From `backend/`:

```bash
npm run db:trading:status    # applied vs on-disk trading migrations
npm run db:trading:migrate   # apply pending trading migrations
npm run db:check             # structural gate (tables, triggers, user FKs, shadow-table check)
npm run charges:seed         # seed default v1 equity delivery charge schedule
npm run wallet:backfill      # provision missing virtual wallets for existing users
npm run wallet:reconcile     # verify wallet ledger <-> balance invariants
npm run trading:reconcile    # verify holdings, reservations, and position invariants
```

## Module 1 (Identity & Access)

The Module 1 API reference is [`docs/API_IDENTITY.md`](./docs/API_IDENTITY.md). Database structure changes are recorded in [`docs/DATABASE_CHANGELOG.md`](./docs/DATABASE_CHANGELOG.md).
