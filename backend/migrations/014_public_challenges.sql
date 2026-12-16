-- Existing reservations remain valid for the membership API but never enter the catalogue.
CREATE TABLE winext.public_challenges (
    challenge_id uuid PRIMARY KEY REFERENCES winext.public_challenge_reservations ON DELETE CASCADE,
    title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 100),
    category text NOT NULL CHECK (category IN ('ورزش','رشد ذهنی','آرامش درونی','مهارتی')),
    starts_at timestamptz NOT NULL,
    expires_at timestamptz NOT NULL CHECK (expires_at > starts_at),
    months smallint NOT NULL CHECK (months IN (3,12)),
    intro_id uuid NOT NULL UNIQUE REFERENCES winext.media_assets,
    logo_id uuid UNIQUE REFERENCES winext.media_assets,
    logo_requested boolean NOT NULL CHECK (logo_requested OR logo_id IS NOT NULL),
    revision integer NOT NULL CHECK (revision > 0),
    fingerprint text NOT NULL,
    changes_requested boolean NOT NULL DEFAULT false,
    review_note text CHECK (char_length(btrim(review_note)) BETWEEN 1 AND 1500),
    CHECK (NOT changes_requested OR review_note IS NOT NULL)
);
CREATE TABLE winext.public_challenge_lessons (
    challenge_id uuid NOT NULL REFERENCES winext.public_challenges ON DELETE CASCADE,
    day smallint NOT NULL CHECK (day BETWEEN 1 AND 366),
    title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 120),
    video_id uuid NOT NULL UNIQUE REFERENCES winext.media_assets,
    exercises jsonb NOT NULL CHECK (jsonb_typeof(exercises)='array' AND jsonb_array_length(exercises) <= 7),
    PRIMARY KEY (challenge_id,day)
);
CREATE INDEX public_challenge_owner ON winext.public_challenge_reservations(owner_id,challenge_id);
