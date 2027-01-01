-- The crew truck: one trip, up to six friends, each in a window. Whoever has the address can see it; only accounts sit in it.
CREATE TABLE crews (
    id          text PRIMARY KEY,                                     -- The address, which nobody can guess.
    subject     text NOT NULL,                                        -- Who looks after it. Passes to the next friend if they leave.
    name        text NOT NULL,
    place       text NOT NULL,
    seen_on     text CHECK (seen_on ~ '^[0-9]{4}(-[0-9]{2})?$'),
    night       boolean NOT NULL DEFAULT true,
    created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX crews_subject ON crews (subject);

CREATE TABLE crew_members (
    crew       text NOT NULL REFERENCES crews (id) ON DELETE CASCADE,
    seat       smallint NOT NULL CHECK (seat BETWEEN 1 AND 6),
    subject    text NOT NULL,
    name       text NOT NULL,
    person     smallint NOT NULL CHECK (person BETWEEN 1 AND 99),     -- A painted traveler, and who sits there if the photo goes.
    face       bytea CHECK (length(face) <= 60000),                   -- Their own photo, 256 pixels square, if they chose one.
    sat_at     timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (crew, seat),
    UNIQUE (crew, subject)
);
CREATE INDEX crew_members_subject ON crew_members (subject);

ALTER TABLE passport_counts DROP CONSTRAINT passport_counts_event_check;
ALTER TABLE passport_counts ADD CONSTRAINT passport_counts_event_check
    CHECK (event ~ '^(started|linked|compared|(shared|saved)-(map|me|place|pakka|stamps|badges|badge|together|crew))$');
ALTER TABLE invites DROP CONSTRAINT invites_moment_check;
ALTER TABLE invites ADD CONSTRAINT invites_moment_check CHECK (moment IN ('answer', 'trip', 'start', 'questions', 'trips', 'passport', 'crew'));
