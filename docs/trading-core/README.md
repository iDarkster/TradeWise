# trading-core (phase P0 + P1: database layer)

This directory documents the database layer only. No routes, services, jobs or
client code from the trading modules have been mounted yet.

* [`DATABASE.md`](./DATABASE.md) — the `trading` schema: purpose, tables,
  foreign keys, scripts, hazards, contributor rules and the outbox contract.

Quick reference (from `backend/`):

```bash
npm run db:trading:status     # what is applied
npm run db:trading:migrate    # apply
npm run db:trading:down -- 1  # roll back one
npm run db:check              # structural gate
npm run db:reset:all -- --allow-non-matching-name   # guarded full reset
```

Rules of thumb: the `trading` schema is not modelled in Prisma, ledgers are
append-only, money is `NUMERIC(18,4)` handled as strings, and
`prisma migrate reset` silently drops the trading→`"User"` foreign keys.
