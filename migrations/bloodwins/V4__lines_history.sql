-- Lines from before they were counted, worked out afterwards: each repo's code as it was on 2026-12-30, from its first push or
-- creation in GH Archive, scaled to end at the first sweep. It overstates the early days, as code is counted from a repo's first day.
ALTER TABLE lines ADD COLUMN estimated boolean NOT NULL DEFAULT false;
