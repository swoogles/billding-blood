-- An original may be up to 20 GB (vault_limits, ORIGINAL_MOST), up from 4 GB. Every row already here is under both limits,
-- so none changes. vault.items has no size check to change: its bytes are what the upload said, as V1 left them.
ALTER TABLE uploads DROP CONSTRAINT uploads_bytes_check,
  ADD CONSTRAINT uploads_bytes_check CHECK (bytes BETWEEN 1 AND 20000000000);
