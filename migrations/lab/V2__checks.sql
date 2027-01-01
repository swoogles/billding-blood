-- The last run of each check: a command a runner runs by itself every so often, to say whether its device is up. Only the last
-- one is kept, so there's nothing to clean up. A runner starting again without a check drops it.
CREATE TABLE checks (
  runner      text NOT NULL REFERENCES runners (name) ON DELETE CASCADE,
  command     text NOT NULL,
  device      text NOT NULL DEFAULT '',
  title       text NOT NULL DEFAULT '',
  exit        integer NOT NULL,
  output      text NOT NULL DEFAULT '',
  checked_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (runner, command)
);
