-- Links a piece's leader shares with its dancers: whoever opens one watches that piece's videos and plays its music
-- without signing in, until it runs out or is turned off. A piece has at most one link working at a time.
-- Only the Blood version reads and writes it.
CREATE TABLE crew_links (
  code TEXT PRIMARY KEY,
  piece TEXT NOT NULL,
  made_by TEXT NOT NULL,
  made_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  until DATE NOT NULL,
  off_at TIMESTAMPTZ
);
CREATE UNIQUE INDEX crew_links_working ON crew_links (piece) WHERE off_at IS NULL;
