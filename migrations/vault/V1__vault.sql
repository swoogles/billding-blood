-- Vault: the family's private photos and videos. Ids are made on the server; emails are in the one spelling
-- `canonical_email` gives them. The files are in the bucket, at keys worked out from each item's id and never
-- stored: vault/originals/<id> and vault/thumbs/<id>.jpg.

-- A fingerprint someone set up to unlock the vault: the credential's id (base64url) and its P-256 public key,
-- as the 65-byte uncompressed point.
CREATE TABLE passkeys (
  id          text PRIMARY KEY,
  owner       text NOT NULL,
  public_key  bytea NOT NULL,
  sign_count  bigint NOT NULL DEFAULT 0,
  label       text NOT NULL DEFAULT '',
  made_at     timestamptz NOT NULL DEFAULT now(),
  used_at     timestamptz
);
CREATE INDEX passkeys_owner ON passkeys (owner);

-- A photo or video, kept as it was uploaded. One in the trash has `deleted_at`, and is gone for good 30 days later.
CREATE TABLE items (
  id          text PRIMARY KEY,
  kind        text NOT NULL CHECK (kind IN ('photo', 'video')),
  mime        text NOT NULL,
  bytes       bigint NOT NULL,
  name        text NOT NULL DEFAULT '',
  width       int,
  height      int,
  seconds     real,
  taken_at    timestamptz,
  added_by    text NOT NULL,
  added_at    timestamptz NOT NULL DEFAULT now(),
  has_thumb   boolean NOT NULL DEFAULT false,
  deleted_at  timestamptz,
  deleted_by  text
);
-- The timeline: what isn't in the trash, newest first.
CREATE INDEX items_timeline ON items (deleted_at, (coalesce(taken_at, added_at)) DESC);

-- A link anyone can open, for 7 days or until it's stopped. Only the SHA-256 of its token (base64url) is kept.
CREATE TABLE links (
  token_hash  text PRIMARY KEY,
  item_id     text NOT NULL REFERENCES items (id) ON DELETE CASCADE,
  made_by     text NOT NULL,
  made_at     timestamptz NOT NULL DEFAULT now(),
  expires_at  timestamptz NOT NULL,
  revoked_at  timestamptz
);
CREATE INDEX links_item ON links (item_id);
