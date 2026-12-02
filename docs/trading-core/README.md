# trading-core (phase M2: server module)

The trading-core server module is now mounted on the host backend. The
`trading` schema (database layer) is documented in [`DATABASE.md`](./DATABASE.md);
the server surface, auth bridge, pool, env vars and tests are documented in
[`SERVER.md`](./SERVER.md).

* [`DATABASE.md`](./DATABASE.md) — the `trading` schema: purpose, tables,
  foreign keys, scripts, hazards, contributor rules and the outbox contract.
* [`SERVER.md`](./SERVER.md) — mounted routes, host auth bridge, env vars,
  frozen financial logic, tests and follow-ups.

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
