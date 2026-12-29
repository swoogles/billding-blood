-- Blood Wins: how many GitHub stars Blood and Rattle have had, counted every ten minutes.
CREATE TABLE counts (
  repo   text NOT NULL CHECK (repo IN ('blood', 'rattle')),
  at     timestamptz NOT NULL,
  stars  integer NOT NULL CHECK (stars >= 0),
  PRIMARY KEY (repo, at)
);

-- Who led, from when: a row for the first count, then one each time the lead changed hands, in the
-- transaction that saw it, so admins are told of each pass once.
CREATE TABLE leads (
  at      timestamptz PRIMARY KEY DEFAULT now(),
  leader  text NOT NULL CHECK (leader IN ('blood', 'rattle')),
  blood   integer NOT NULL,
  rattle  integer NOT NULL,
  passed  boolean NOT NULL
);
