ALTER TABLE winext.users
    ADD COLUMN phone text UNIQUE CHECK (phone ~ '^[+]989[0-9]{9}$'),
    ADD COLUMN display_name text CHECK (length(display_name) BETWEEN 1 AND 80),
    ADD COLUMN birth_date date,
    ADD COLUMN signup_invite_code text CHECK (length(signup_invite_code) BETWEEN 1 AND 64),
    ADD COLUMN password_hash text;

CREATE TABLE winext.otp_challenges (
    phone text PRIMARY KEY,
    id uuid NOT NULL UNIQUE,
    code_mac bytea NOT NULL,
    attempts_left smallint NOT NULL CHECK (attempts_left BETWEEN 0 AND 5),
    delivered boolean NOT NULL DEFAULT false,
    expires_at timestamptz NOT NULL,
    resend_after timestamptz NOT NULL
);
CREATE INDEX otp_expiry ON winext.otp_challenges(expires_at);

CREATE TABLE winext.sessions (
    token_hash bytea PRIMARY KEY,
    user_id uuid NOT NULL REFERENCES winext.users ON DELETE CASCADE,
    expires_at timestamptz NOT NULL,
    password_change_until timestamptz
);
CREATE INDEX session_owner ON winext.sessions(user_id);
CREATE INDEX session_expiry ON winext.sessions(expires_at);

CREATE TABLE winext.auth_limits (
    key text PRIMARY KEY,
    hits integer NOT NULL,
    resets_at timestamptz NOT NULL
);
CREATE INDEX auth_limit_expiry ON winext.auth_limits(resets_at);
