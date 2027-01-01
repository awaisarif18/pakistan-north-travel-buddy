-- The few badges that only their owner can know about, such as a trip in a small car. Every other badge is worked out from visits.
CREATE TABLE badge_claims (
    subject  text NOT NULL,
    badge    text NOT NULL CHECK (badge ~ '^[a-z-]{2,40}$'),
    PRIMARY KEY (subject, badge)
);

-- A passport's public page exists only while it has an address. Taking the link back clears it, and a new link is a new address.
ALTER TABLE passports ALTER COLUMN person DROP NOT NULL;
ALTER TABLE passports ADD COLUMN link text UNIQUE;
ALTER TABLE passports ADD COLUMN link_name text;

ALTER TABLE passport_counts DROP CONSTRAINT passport_counts_event_check;
ALTER TABLE passport_counts ADD CONSTRAINT passport_counts_event_check
    CHECK (event ~ '^(started|linked|compared|(shared|saved)-(map|me|place|pakka|stamps|badges|badge|together))$');
