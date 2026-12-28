-- How often each invitation to join was shown, clicked and led to a new account, per day in Pakistan. Written by the
-- website. Counts only: nothing says who saw one.
CREATE TABLE invites (
    day     date NOT NULL,
    moment  text NOT NULL CHECK (moment IN ('answer', 'trip', 'start', 'questions', 'trips')),
    step    text NOT NULL CHECK (step IN ('shown', 'clicked', 'joined')),
    times   integer NOT NULL,
    PRIMARY KEY (day, moment, step)
);
