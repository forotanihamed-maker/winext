-- Fixed calendars belong to the product. They never consume a coach's public quota.
CREATE TABLE winext.fixed_challenges (
    id uuid PRIMARY KEY,
    publisher_id uuid NOT NULL REFERENCES winext.users,
    title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 100),
    category text NOT NULL CHECK (category IN ('ورزش','رشد ذهنی','آرامش درونی','مهارتی')),
    calendar text[] NOT NULL CHECK (cardinality(calendar) > 0 AND array_ndims(calendar)=1
        AND array_position(calendar,NULL) IS NULL AND array_position(calendar,'') IS NULL),
    published_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE winext.fixed_challenge_members (
    challenge_id uuid NOT NULL REFERENCES winext.fixed_challenges,
    user_id uuid NOT NULL REFERENCES winext.users,
    joined_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (challenge_id,user_id)
);
CREATE INDEX fixed_by_member ON winext.fixed_challenge_members (user_id,challenge_id);

CREATE TABLE winext.personal_challenges (
    id uuid PRIMARY KEY,
    owner_id uuid NOT NULL REFERENCES winext.users,
    goal text NOT NULL CHECK (char_length(btrim(goal)) BETWEEN 1 AND 100),
    rules text NOT NULL CHECK (char_length(btrim(rules)) BETWEEN 1 AND 3000),
    category text NOT NULL CHECK (category IN ('ورزش','رشد ذهنی','آرامش درونی','مهارتی')),
    level text NOT NULL CHECK (level IN ('مبتدی','حرفه‌ای','نخبگان')),
    days integer NOT NULL CHECK (days > 0),
    created_at timestamptz NOT NULL DEFAULT now(),
    revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
    logo_id uuid REFERENCES winext.media_assets,
    souvenir_id uuid REFERENCES winext.media_assets,
    submitted_at timestamptz,
    reviewed_at timestamptz,
    reviewed_by uuid REFERENCES winext.users,
    CHECK (logo_id IS DISTINCT FROM souvenir_id OR logo_id IS NULL),
    CHECK (submitted_at IS NULL OR (logo_id IS NOT NULL AND souvenir_id IS NOT NULL)),
    CHECK ((reviewed_by IS NULL) = (reviewed_at IS NULL)),
    CHECK (reviewed_at IS NULL OR submitted_at IS NOT NULL)
);
CREATE INDEX personal_by_owner ON winext.personal_challenges (owner_id,id);
CREATE INDEX personal_by_logo ON winext.personal_challenges (logo_id) WHERE logo_id IS NOT NULL;
CREATE INDEX personal_by_souvenir ON winext.personal_challenges (souvenir_id) WHERE souvenir_id IS NOT NULL;
CREATE INDEX personal_support_queue ON winext.personal_challenges (id)
    WHERE submitted_at IS NOT NULL AND reviewed_at IS NULL;
