CREATE TYPE winext.account_role AS ENUM
    ('user', 'coach', 'content_admin', 'support_admin', 'finance_admin', 'admin');

ALTER TABLE winext.users
    ADD COLUMN role winext.account_role NOT NULL DEFAULT 'user';
CREATE INDEX users_admin ON winext.users(id) WHERE role = 'admin';

CREATE TABLE winext.coach_users (
    coach_id uuid NOT NULL REFERENCES winext.users ON DELETE CASCADE,
    user_id uuid NOT NULL REFERENCES winext.users ON DELETE CASCADE,
    PRIMARY KEY (coach_id, user_id),
    CHECK (coach_id <> user_id)
);

-- Keep identifiers in the log even if the corresponding account is later removed.
CREATE TABLE winext.access_audit (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    actor_id uuid,
    action text NOT NULL CHECK (action IN ('admin.bootstrap', 'role.change', 'coach.assign', 'coach.remove')),
    target_id uuid NOT NULL,
    coach_id uuid,
    old_role winext.account_role,
    new_role winext.account_role,
    CHECK ((actor_id IS NULL) = (action = 'admin.bootstrap')),
    CHECK ((coach_id IS NOT NULL) = (action IN ('coach.assign', 'coach.remove'))),
    CHECK ((old_role IS NOT NULL) = (action IN ('role.change', 'admin.bootstrap'))),
    CHECK ((new_role IS NOT NULL) = (action IN ('role.change', 'admin.bootstrap')))
);
