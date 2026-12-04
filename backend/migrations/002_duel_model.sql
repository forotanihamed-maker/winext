CREATE TABLE winext.users (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    competition_tier smallint CHECK (competition_tier IN (1, 13, 50)),
    created_at timestamptz NOT NULL DEFAULT now()
);

-- Two named seats give a duel a hard capacity of two, including under concurrent joins.
CREATE TABLE winext.duels (
    id uuid PRIMARY KEY,
    exercise text NOT NULL CHECK (exercise IN ('push_up', 'squat', 'plank')),
    round_count smallint NOT NULL CHECK (round_count BETWEEN 1 AND 100),
    round_seconds integer NOT NULL CHECK (round_seconds BETWEEN 1 AND 86400),
    host_id uuid NOT NULL REFERENCES winext.users,
    guest_id uuid REFERENCES winext.users,
    host_tier smallint CHECK (host_tier IN (1, 13, 50)),
    guest_tier smallint CHECK (guest_tier IN (1, 13, 50)),
    created_at timestamptz NOT NULL DEFAULT now(),
    CHECK (host_id <> guest_id),
    CHECK (guest_id IS NOT NULL OR guest_tier IS NULL)
);

CREATE TABLE winext.duel_rounds (
    duel_id uuid NOT NULL REFERENCES winext.duels,
    round_number smallint NOT NULL CHECK (round_number BETWEEN 1 AND 100),
    host_score integer NOT NULL CHECK (host_score >= 0),
    guest_score integer NOT NULL CHECK (guest_score >= 0),
    PRIMARY KEY (duel_id, round_number)
);

-- A victory and its entitlement share one row and one primary key.
CREATE TABLE winext.duel_results (
    duel_id uuid PRIMARY KEY REFERENCES winext.duels,
    reason text NOT NULL CHECK (reason IN ('rounds', 'disconnect')),
    winner text CHECK (winner IN ('host', 'guest')),
    reward_points smallint CHECK (reward_points IN (0, 30, 50, 100)),
    finalized_at timestamptz NOT NULL DEFAULT now(),
    CHECK (reason <> 'disconnect' OR winner IS NOT NULL),
    CHECK ((winner IS NULL AND reward_points IS NOT DISTINCT FROM 0)
        OR (winner IS NOT NULL AND (reward_points IS NULL OR reward_points > 0)))
);
