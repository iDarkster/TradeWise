-- Up Migration

-- Read-only projection of the host application's identity tables.
--
-- The trading-core module must never read or write `public."User"` directly:
-- identity belongs to the host (user management module). This view is the only
-- identity surface the module's SQL is allowed to touch, so a change to the
-- host's User/Profile columns is absorbed here in one place.
--
--   id         uuid    public."User".id
--   email      text    public."User".email
--   full_name  text    public."Profile"."fullName" (email when no profile)
--   role       text    'user' | 'admin'   (lower-cased from the host enum)
--   status     text    'active' | 'deactivated'
--   created_at timestamptz  public."User"."createdAt" (backfill ordering)
--
-- `status` maps the host's two independent columns: a soft-deleted account
-- (deletedAt) and a suspended account (isActive = false) are both
-- 'deactivated'; this mirrors the host's deriveAccountStatus().
CREATE OR REPLACE VIEW trading.user_directory AS
SELECT
  u.id,
  u.email,
  COALESCE(p."fullName", u.email) AS full_name,
  lower(u.role::text) AS role,
  CASE
    WHEN u."deletedAt" IS NOT NULL THEN 'deactivated'
    WHEN u."isActive" THEN 'active'
    ELSE 'deactivated'
  END AS status,
  u."createdAt" AS created_at
FROM public."User" u
LEFT JOIN public."Profile" p ON p."userId" = u.id;

COMMENT ON VIEW trading.user_directory IS
  'Read-only identity projection over public."User" + public."Profile" for the trading-core module. Never write through this view.';

-- Down Migration

DROP VIEW IF EXISTS trading.user_directory;
