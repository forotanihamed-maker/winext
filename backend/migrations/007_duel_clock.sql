CREATE TABLE winext.duel_clock (
    duel_id uuid NOT NULL REFERENCES winext.duels ON DELETE CASCADE,
    round_number smallint NOT NULL CHECK (round_number BETWEEN 1 AND 100),
    host_ready boolean NOT NULL DEFAULT false,
    guest_ready boolean NOT NULL DEFAULT false,
    ready_until timestamptz,
    revision integer NOT NULL CHECK (revision > 0),
    starts_at timestamptz,
    ends_at timestamptz,
    PRIMARY KEY (duel_id, round_number),
    CHECK ((starts_at IS NOT NULL) = (host_ready AND guest_ready)),
    CHECK ((ends_at IS NULL) = (starts_at IS NULL)),
    CHECK (ends_at > starts_at)
);
