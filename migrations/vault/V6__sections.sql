-- A member's ordered selections refer to the original, even when it is restored from trash.
CREATE TABLE sections (
  item_id text NOT NULL REFERENCES items (id) ON DELETE CASCADE,
  owner text NOT NULL,
  revision bigint NOT NULL,
  ranges jsonb NOT NULL,
  PRIMARY KEY (item_id, owner)
);
