CREATE TABLE winext.companion_sessions (
    id uuid PRIMARY KEY,
    host_id uuid NOT NULL REFERENCES winext.users ON DELETE CASCADE,
    guest_id uuid REFERENCES winext.users ON DELETE CASCADE,
    activity text NOT NULL CHECK (activity IN ('mind','sport')),
    created_at timestamptz NOT NULL DEFAULT now(),
    accepted_at timestamptz,
    CHECK (guest_id <> host_id),
    CHECK ((guest_id IS NULL) = (accepted_at IS NULL))
);
CREATE INDEX companion_host ON winext.companion_sessions(host_id, created_at DESC);
CREATE INDEX companion_guest ON winext.companion_sessions(guest_id, created_at DESC);

CREATE TABLE winext.companion_photos (
    session_id uuid NOT NULL REFERENCES winext.companion_sessions ON DELETE CASCADE,
    user_id uuid NOT NULL REFERENCES winext.users ON DELETE CASCADE,
    media_id uuid NOT NULL REFERENCES winext.media_assets,
    PRIMARY KEY (session_id, user_id)
);

CREATE TABLE winext.sport_records (
    media_id uuid PRIMARY KEY REFERENCES winext.media_assets,
    user_id uuid NOT NULL REFERENCES winext.users ON DELETE CASCADE,
    event text NOT NULL CHECK (event IN ('swim','pushup','run','squat','crunch','pullup')),
    value integer NOT NULL CHECK (value BETWEEN 1 AND 100000 AND (event = 'run' OR value <= 10000)),
    represents_iran boolean NOT NULL,
    region text CHECK (char_length(region) BETWEEN 1 AND 40),
    created_at timestamptz NOT NULL DEFAULT now(),
    decision boolean,
    reviewed_at timestamptz,
    reviewer_id uuid REFERENCES winext.users ON DELETE SET NULL,
    CHECK ((decision IS NULL) = (reviewed_at IS NULL)),
    CHECK (reviewer_id <> user_id)
);
CREATE INDEX sport_records_history ON winext.sport_records(user_id, created_at DESC);
CREATE INDEX sport_records_board ON winext.sport_records(event, value DESC, created_at, media_id) WHERE decision;
CREATE INDEX sport_records_review ON winext.sport_records(created_at, media_id) WHERE decision IS NULL;
