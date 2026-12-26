-- The web server never starts a worker. Enable each job only after its old owner stops.
CREATE TABLE schedules (
    name text PRIMARY KEY,
    enabled boolean NOT NULL DEFAULT false,
    due_at timestamptz NOT NULL DEFAULT now(),
    started_at timestamptz,
    finished_at timestamptz,
    state text NOT NULL DEFAULT 'idle'
        CHECK (state IN ('idle','running','done','retry','review')),
    failures integer NOT NULL DEFAULT 0 CHECK (failures >= 0),
    generation bigint NOT NULL DEFAULT 0
);

INSERT INTO schedules (name) VALUES ('santa');

-- Keep one durable receipt until SMTP and the assignment agree. A crash can
-- leave the outcome unknown. Do not silently reassign or discard that letter.
CREATE TABLE santa_claim (
    singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
    draw_id uuid NOT NULL,
    giver_email text NOT NULL,
    FOREIGN KEY (draw_id, giver_email) REFERENCES secret_santa.assignments (draw_id, giver_email)
);
