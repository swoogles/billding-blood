-- An invitation identifies a grant; only the named recipient's verified account can use it.
CREATE TABLE video_grants (
  id          text PRIMARY KEY,
  item_id     text NOT NULL REFERENCES items (id) ON DELETE CASCADE,
  recipient   text NOT NULL,
  made_by     text NOT NULL,
  made_at     timestamptz NOT NULL DEFAULT now(),
  expires_at  timestamptz NOT NULL,
  revoked_at  timestamptz
);
CREATE UNIQUE INDEX video_grants_unrevoked ON video_grants (item_id, recipient) WHERE revoked_at IS NULL;
CREATE INDEX video_grants_item ON video_grants (item_id);

-- Legacy rows make no claim about how their originals were uploaded.
ALTER TABLE items ADD COLUMN multipart_complete boolean NOT NULL DEFAULT false;
