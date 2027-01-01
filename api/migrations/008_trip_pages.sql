-- A trip on one page of the passport: up to three photos with a place and a few words each. Its owner sees it by its id; anyone else
-- only by its link, which exists while the owner wants it to.
CREATE TABLE trip_pages (
    id          text PRIMARY KEY,
    subject     text NOT NULL,
    title       text NOT NULL,
    called      text NOT NULL,                                        -- Who it is by, in their own words.
    seen_on     text CHECK (seen_on ~ '^[0-9]{4}(-[0-9]{2})?$'),
    km          integer CHECK (km BETWEEN 1 AND 9999),                -- By road, one way, when it began as a trip planned here.
    link        text UNIQUE,
    created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX trip_pages_subject ON trip_pages (subject);

CREATE TABLE trip_photos (
    id        text PRIMARY KEY,                                       -- A new photo is a new row, so an address never changes its picture.
    page      text NOT NULL REFERENCES trip_pages (id) ON DELETE CASCADE,
    position  smallint NOT NULL,
    place     text NOT NULL,
    caption   text NOT NULL,
    photo     bytea CHECK (length(photo) <= 180000)                   -- Empty: our painting of the place.
);
ALTER TABLE trip_photos ALTER COLUMN photo SET STORAGE EXTERNAL;      -- Already compressed.
CREATE INDEX trip_photos_page ON trip_photos (page);

ALTER TABLE passport_counts DROP CONSTRAINT passport_counts_event_check;
ALTER TABLE passport_counts ADD CONSTRAINT passport_counts_event_check
    CHECK (event ~ '^(started|linked|compared|(shared|saved)-(map|me|place|pakka|stamps|badges|badge|together|crew|page))$');
ALTER TABLE invites DROP CONSTRAINT invites_moment_check;
ALTER TABLE invites ADD CONSTRAINT invites_moment_check CHECK (moment IN ('answer', 'trip', 'start', 'questions', 'trips', 'passport', 'crew', 'page'));
