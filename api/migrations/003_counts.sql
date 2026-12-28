-- Whether a finished request gave the person something usable. Requests keep no text, and lose their owner when someone
-- deletes their data, so the totals stay right.
ALTER TABLE requests ADD COLUMN counted boolean NOT NULL DEFAULT false;
UPDATE requests SET counted = true WHERE outcome = 'ok';
CREATE INDEX requests_created ON requests (created_at);

-- Confirmed sign-ups per day in Pakistan and how they joined, written by the website. No identities, so a deleted account
-- still counts as someone who once joined.
CREATE TABLE signups (
    day     date NOT NULL,
    method  text NOT NULL CHECK (method IN ('google', 'email')),
    people  integer NOT NULL,
    PRIMARY KEY (day, method)
);
INSERT INTO signups (day, method, people)
SELECT ("createdAt" AT TIME ZONE 'Asia/Karachi')::date,
       CASE WHEN EXISTS (SELECT 1 FROM auth_accounts a WHERE a."userId" = u."id" AND a."providerId" = 'google') THEN 'google' ELSE 'email' END, count(*)
FROM auth_users u WHERE "emailVerified" GROUP BY 1, 2;
