-- About how much code is written in each language on GitHub, from a sweep of code search every few hours: how many
-- files, their bytes and the lines those make.
CREATE TABLE lines (
  repo   text NOT NULL CHECK (repo IN ('blood', 'rattle')),
  at     timestamptz NOT NULL,
  files  integer NOT NULL CHECK (files >= 0),
  bytes  bigint NOT NULL CHECK (bytes >= 0),
  lines  bigint NOT NULL CHECK (lines >= 0),
  PRIMARY KEY (repo, at)
);

-- The lead in lines changes hands too, apart from the one in stars.
ALTER TABLE leads ADD COLUMN race text NOT NULL DEFAULT 'stars' CHECK (race IN ('stars', 'lines'));
ALTER TABLE leads DROP CONSTRAINT leads_pkey;
ALTER TABLE leads ADD PRIMARY KEY (race, at);
