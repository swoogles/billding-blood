-- Sync (BLOOD_WEB_PLAN.md, Milestone L). A page names each change it sends (`x-op`); the first time one arrives it's
-- written down here in the same transaction as the change, so sent again after a lost answer it isn't done twice. `memo`
-- is what that change answered beyond the list itself (Done's trip and count, the ids Uncheck all unticked). Kept 60 days.
CREATE TABLE applied (
    owner TEXT        NOT NULL,
    op    TEXT        NOT NULL,
    memo  TEXT        NOT NULL DEFAULT '',
    at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (owner, op)
);
CREATE INDEX applied_at ON applied (at);

-- Each change to a list or an item counts up its `rev`. Who last renamed, noted or moved an item, and who removed it,
-- so that a page whose change lost, or came after a removal, can say who it was.
ALTER TABLE items
    ADD COLUMN rev        BIGINT NOT NULL DEFAULT 1,
    ADD COLUMN edited_by  TEXT,
    ADD COLUMN deleted_by TEXT;
ALTER TABLE lists ADD COLUMN rev BIGINT NOT NULL DEFAULT 1;

CREATE FUNCTION next_rev() RETURNS trigger AS $$
BEGIN
    NEW.rev := OLD.rev + 1;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER items_rev BEFORE UPDATE ON items FOR EACH ROW EXECUTE FUNCTION next_rev();
CREATE TRIGGER lists_rev BEFORE UPDATE ON lists FOR EACH ROW EXECUTE FUNCTION next_rev();
