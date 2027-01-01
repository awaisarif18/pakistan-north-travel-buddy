-- Safarnama, the passport of the north. Only accounts have rows here: a guest's places stay in their own browser until they join.
CREATE TABLE visits (
    subject     text NOT NULL,
    place       text NOT NULL,                                        -- The place's address on the site, such as ratti-gali-lake.
    seen_on     text CHECK (seen_on ~ '^[0-9]{4}(-[0-9]{2})?$'),      -- A year or a month, if they said.
    created_at  timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (subject, place)
);
-- The places someone means to see in a year, in their own order.
CREATE TABLE wishes (
    subject     text NOT NULL,
    year        smallint NOT NULL,
    place       text NOT NULL,
    position    smallint NOT NULL,
    PRIMARY KEY (subject, year, place)
);
-- Which of the painted travelers stands for someone.
CREATE TABLE passports (
    subject     text PRIMARY KEY,
    person      smallint NOT NULL CHECK (person BETWEEN 1 AND 99)
);

-- How often a map was started and each picture was shared or saved, per day in Pakistan. Counts only: nothing says who did.
CREATE TABLE passport_counts (
    day     date NOT NULL,
    event   text NOT NULL CHECK (event ~ '^(started|(shared|saved)-(map|me|place|pakka))$'),
    times   integer NOT NULL,
    PRIMARY KEY (day, event)
);

ALTER TABLE invites DROP CONSTRAINT invites_moment_check;
ALTER TABLE invites ADD CONSTRAINT invites_moment_check CHECK (moment IN ('answer', 'trip', 'start', 'questions', 'trips', 'passport'));
