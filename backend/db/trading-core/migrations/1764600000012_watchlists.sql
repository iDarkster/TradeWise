-- Up Migration
-- Watchlists (Module 11). These tables are ordinary mutable data: unlike the
-- ledgers, lists and items may be renamed, added and removed freely.
--
-- A user always has exactly one default list ("My Watchlist"). The partial
-- unique index below is the database-level guarantee; the service also takes a
-- per-user advisory lock so parallel first requests serialise instead of racing.

CREATE TABLE watchlists (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public."User"(id) ON DELETE RESTRICT,
  -- CITEXT makes the unique constraint case-insensitive ("Stocks" = "stocks").
  name citext NOT NULL,
  is_default boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),

  -- Names are stored normalised: no surrounding whitespace, 1-40 characters.
  CONSTRAINT watchlists_name_shape
    CHECK (char_length(name::text) BETWEEN 1 AND 40 AND name::text = btrim(name::text)),
  CONSTRAINT watchlists_user_name_key UNIQUE (user_id, name)
);

CREATE TRIGGER watchlists_set_updated_at
BEFORE UPDATE ON watchlists
FOR EACH ROW
EXECUTE FUNCTION set_updated_at();

-- At most one default list per user, even if the service is bypassed.
CREATE UNIQUE INDEX watchlists_one_default_idx
  ON watchlists (user_id)
  WHERE is_default;

CREATE INDEX watchlists_user_created_idx ON watchlists (user_id, created_at);

CREATE TABLE watchlist_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  watchlist_id uuid NOT NULL REFERENCES watchlists (id) ON DELETE CASCADE,
  instrument_id uuid NOT NULL REFERENCES instruments (id) ON DELETE RESTRICT,
  added_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT watchlist_items_unique_key UNIQUE (watchlist_id, instrument_id)
);

CREATE INDEX watchlist_items_watchlist_added_idx
  ON watchlist_items (watchlist_id, added_at DESC, id DESC);
CREATE INDEX watchlist_items_instrument_idx ON watchlist_items (instrument_id);

-- Down Migration
DROP INDEX IF EXISTS watchlist_items_instrument_idx;
DROP INDEX IF EXISTS watchlist_items_watchlist_added_idx;
DROP TABLE IF EXISTS watchlist_items;
DROP INDEX IF EXISTS watchlists_user_created_idx;
DROP INDEX IF EXISTS watchlists_one_default_idx;
DROP TRIGGER IF EXISTS watchlists_set_updated_at ON watchlists;
DROP TABLE IF EXISTS watchlists;
