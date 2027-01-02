-- Existing section lists keep their owner, order and revision.
ALTER TABLE sections ADD COLUMN id text NOT NULL DEFAULT gen_random_uuid()::text;
ALTER TABLE sections ADD COLUMN name text NOT NULL DEFAULT 'My Cut';
ALTER TABLE sections ADD COLUMN created_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE sections DROP CONSTRAINT sections_pkey;
ALTER TABLE sections ADD PRIMARY KEY (id);
CREATE INDEX sections_video ON sections (item_id, owner);
