-- A pending upload belongs to one member. Its id becomes the item id on completion.
CREATE TABLE uploads (
  id text PRIMARY KEY,
  owner text NOT NULL,
  fingerprint text NOT NULL,
  name text NOT NULL,
  mime text NOT NULL,
  bytes bigint NOT NULL CHECK (bytes BETWEEN 1 AND 4000000000),
  part_size int NOT NULL CHECK (part_size >= 5242880),
  bucket_id text NOT NULL,
  touched_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (owner, fingerprint)
);
CREATE INDEX uploads_stale ON uploads (touched_at);
