-- subject is "user:<id>" or "guest:<id>", supplied by the website after it has checked the session.

CREATE TABLE conversations (
    id          uuid PRIMARY KEY,
    subject     text NOT NULL,
    title       text NOT NULL,
    created_at  timestamptz NOT NULL DEFAULT now(),
    updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX conversations_subject ON conversations (subject, updated_at DESC);

-- One question and its answer. turn is the graph's own record; the display form is built from it on every read.
CREATE TABLE turns (
    id               uuid PRIMARY KEY,
    conversation_id  uuid NOT NULL REFERENCES conversations (id) ON DELETE CASCADE,
    position         integer NOT NULL,
    turn             jsonb NOT NULL,
    created_at       timestamptz NOT NULL DEFAULT now(),
    UNIQUE (conversation_id, position)
);

CREATE TABLE trips (
    id          uuid PRIMARY KEY,
    subject     text NOT NULL,
    plan        jsonb NOT NULL,
    created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX trips_subject ON trips (subject, created_at DESC);

-- Every admitted chat question or trip: per-person limits, duplicate submissions and content-free run metrics.
CREATE TABLE requests (
    id          uuid PRIMARY KEY,
    subject     text NOT NULL,
    action      text NOT NULL CHECK (action IN ('chat', 'trip_plan')),
    created_at  timestamptz NOT NULL DEFAULT now(),
    outcome     text CHECK (outcome IN ('ok', 'limited', 'failed')),  -- NULL while running, or after a crash.
    total_ms    integer,
    providers   text[] NOT NULL DEFAULT '{}'
);
CREATE INDEX requests_subject ON requests (subject, created_at DESC);

-- Paid provider calls per quota day (America/Los_Angeles), so a restart does not reset the daily allowance.
CREATE TABLE provider_calls (
    day    date NOT NULL,
    kind   text NOT NULL,
    calls  integer NOT NULL,
    PRIMARY KEY (day, kind)
);

-- Ratings hold no text and no subject, so they stay when a conversation is deleted.
CREATE TABLE feedback (
    turn_id     uuid PRIMARY KEY,
    rating      text NOT NULL CHECK (rating IN ('up', 'down')),
    reason      text NOT NULL DEFAULT '',
    flags       text[] NOT NULL DEFAULT '{}',
    created_at  timestamptz NOT NULL DEFAULT now()
);
