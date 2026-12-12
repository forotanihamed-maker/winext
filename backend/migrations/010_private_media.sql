CREATE TABLE winext.media_assets (
    id uuid PRIMARY KEY,
    owner_id uuid NOT NULL REFERENCES winext.users,
    object_id uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
    purpose text NOT NULL CHECK (purpose IN ('exercise_report','performance_photo','souvenir','challenge_logo','challenge_intro','challenge_lesson')),
    content_type text NOT NULL CHECK (content_type IN ('image/jpeg','image/png','image/webp','video/mp4','video/quicktime','video/webm')),
    byte_size integer NOT NULL CHECK (byte_size > 0),
    sha256 text NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
    created_at timestamptz NOT NULL DEFAULT now(),
    upload_until timestamptz NOT NULL DEFAULT (now()+interval '1 hour'),
    ready_at timestamptz,
    duration_ms integer CHECK (duration_ms > 0),
    challenge_id uuid REFERENCES winext.public_challenge_reservations,
    release_from timestamptz,
    release_until timestamptz,
    released_by uuid REFERENCES winext.users,
    removed_at timestamptz,
    stage_cleaned boolean NOT NULL DEFAULT false,
    blob_cleaned boolean NOT NULL DEFAULT false,
    CHECK (byte_size <= CASE WHEN content_type LIKE 'image/%' THEN 12582912 ELSE 524288000 END),
    CHECK (purpose = 'exercise_report'
        OR (purpose IN ('performance_photo','challenge_logo') AND content_type LIKE 'image/%')
        OR (purpose IN ('souvenir','challenge_intro','challenge_lesson') AND content_type LIKE 'video/%')),
    CHECK ((duration_ms IS NOT NULL) = (ready_at IS NOT NULL AND content_type LIKE 'video/%')),
    CHECK (duration_ms IS NULL OR CASE purpose WHEN 'challenge_intro' THEN duration_ms<=120000
          WHEN 'challenge_lesson' THEN duration_ms<=900000 WHEN 'souvenir' THEN duration_ms<=180000 ELSE true END),
    CHECK (challenge_id IS NULL OR (ready_at IS NOT NULL AND purpose IN ('challenge_intro','challenge_lesson','challenge_logo'))),
    CHECK ((release_from IS NULL) = (release_until IS NULL) AND (release_from IS NULL) = (released_by IS NULL)),
    CHECK (release_from IS NULL OR (challenge_id IS NOT NULL AND release_from < release_until))
);
CREATE INDEX media_pending_cleanup ON winext.media_assets (upload_until) WHERE NOT stage_cleaned;
CREATE INDEX media_removed_cleanup ON winext.media_assets (removed_at) WHERE removed_at IS NOT NULL AND NOT blob_cleaned;
CREATE INDEX media_by_challenge ON winext.media_assets (challenge_id) WHERE challenge_id IS NOT NULL AND removed_at IS NULL;
CREATE INDEX media_owner_library ON winext.media_assets (owner_id, created_at DESC, id DESC)
    WHERE ready_at IS NOT NULL AND removed_at IS NULL;
