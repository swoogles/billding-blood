-- A clip being cut from a video by the server. Its id becomes the new item's id once it's made. The source is named,
-- not referenced: deleting the original never takes its clips with it. Asking twice for the same part is one clip.
CREATE TABLE clips (
  id text PRIMARY KEY,
  source_id text NOT NULL,
  start_ms bigint NOT NULL CHECK (start_ms >= 0),
  end_ms bigint NOT NULL CHECK (end_ms - start_ms BETWEEN 500 AND 900000),
  name text NOT NULL DEFAULT '',
  made_by text NOT NULL,
  state text NOT NULL DEFAULT 'waiting' CHECK (state IN ('waiting', 'making', 'ready', 'failed')),
  note text NOT NULL DEFAULT '',
  tries int NOT NULL DEFAULT 0,
  made_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (made_by, source_id, start_ms, end_ms)
);
CREATE INDEX clips_waiting ON clips (state, made_at);

-- Which item a clip was cut from, for saying so. Not a reference, for the same reason.
ALTER TABLE items ADD COLUMN clip_of text;
