-- Blood's own schema. Each MCP client someone let in through the consent page is a row, so
-- they can see and turn off each one. The Scala app keeps none: its tokens are only signed.
CREATE TABLE connections (
    id uuid PRIMARY KEY,
    email text NOT NULL,
    client_id text NOT NULL,
    client_name text NOT NULL,
    -- The app whose MCP this is, or 'home' for every app's, at the bare domain.
    app text NOT NULL,
    -- That MCP's URL: the only audience its tokens have.
    resource text NOT NULL,
    redirect_uri text NOT NULL,
    code_challenge text NOT NULL,
    scope text,
    -- The writes ticked on the consent page, by the name of the tool they're for, such as
    -- sayings_add_saying. Nothing else ever adds one.
    writes text[] NOT NULL DEFAULT '{}',
    created_at timestamptz NOT NULL DEFAULT now(),
    -- When its one-time code was traded for tokens. Until then it's only an approval.
    code_used_at timestamptz,
    used_at timestamptz,
    revoked_at timestamptz,
    revoked_by text
);

CREATE INDEX connections_email ON connections (email);
