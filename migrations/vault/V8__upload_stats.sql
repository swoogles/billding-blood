-- How long an original's upload took, for the log and for finding where the time goes. Keyed by the upload's id only: no name,
-- no owner, and the browser's User-Agent cut to 200 characters. Kept after the upload finishes. `sessions` counts the times the
-- device began or resumed it; the timings are from the last session that finished (an older one's are gone).
CREATE TABLE vault.upload_stats (
  upload text PRIMARY KEY,
  bytes bigint NOT NULL,
  parts int NOT NULL,
  checked_ms bigint,
  ticket_ms bigint,
  put_ms bigint,
  sessions int NOT NULL DEFAULT 1,
  began_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  browser text
);
