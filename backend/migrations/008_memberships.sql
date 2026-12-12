CREATE TABLE winext.subscription_periods (
    id uuid PRIMARY KEY,
    user_id uuid NOT NULL REFERENCES winext.users ON DELETE CASCADE,
    plan text NOT NULL CHECK (plan IN ('pro', 'plus')),
    starts_at timestamptz NOT NULL,
    ends_at timestamptz NOT NULL CHECK (ends_at > starts_at)
);
CREATE INDEX subscription_by_user ON winext.subscription_periods (user_id, ends_at DESC);

-- A single resolver for API reads and the constraints on both old and new duel writers.
CREATE FUNCTION winext.membership_at(account_id uuid, at_time timestamptz)
RETURNS TABLE (plan text, starts_at timestamptz, ends_at timestamptz, trial_ends_at timestamptz, last_paid_end timestamptz)
LANGUAGE sql STABLE AS $$
    WITH basis AS (
        SELECT u.created_at, u.created_at + interval '168 hours' AS trial_end, p.plan AS paid_plan,
               p.starts_at AS paid_start, p.ends_at AS paid_end,
               (SELECT max(s.ends_at) FROM winext.subscription_periods s
                WHERE s.user_id=u.id AND s.ends_at<=at_time) AS previous_end
        FROM winext.users u LEFT JOIN LATERAL (
            SELECT s.plan, s.starts_at, s.ends_at FROM winext.subscription_periods s
            WHERE s.user_id=u.id AND s.starts_at<=at_time AND at_time<s.ends_at
            ORDER BY (s.plan='plus') DESC, s.ends_at DESC, s.starts_at, s.id LIMIT 1
        ) p ON true WHERE u.id=account_id
    ), effective AS (
        SELECT *, previous_end IS NULL AND at_time<trial_end AS in_trial FROM basis
    )
    SELECT coalesce(paid_plan, CASE WHEN in_trial THEN 'trial' ELSE 'basic' END),
           coalesce(paid_start, CASE WHEN in_trial THEN created_at ELSE coalesce(previous_end,trial_end) END),
           coalesce(paid_end, CASE WHEN in_trial THEN trial_end END), trial_end, previous_end
    FROM effective;
$$;

-- Old paired rooms have no reliable acceptance time. Leave their day unknown.
ALTER TABLE winext.duels ADD COLUMN paired_on date,
    ADD CONSTRAINT duel_participation_requires_guest CHECK (paired_on IS NULL OR guest_id IS NOT NULL);
CREATE FUNCTION winext.require_duel_creation_plan() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    PERFORM id FROM winext.users WHERE id=NEW.host_id FOR NO KEY UPDATE;
    IF (SELECT plan FROM winext.membership_at(NEW.host_id,clock_timestamp()))='basic' THEN
        RAISE EXCEPTION USING ERRCODE='WX181', MESSAGE='duel_creation_not_allowed';
    END IF;
    RETURN NULL;
END;
$$;
-- AFTER INSERT deliberately exempts an idempotent ON CONFLICT replay.
CREATE TRIGGER require_duel_creation_plan AFTER INSERT ON winext.duels
    FOR EACH ROW EXECUTE FUNCTION winext.require_duel_creation_plan();

CREATE FUNCTION winext.record_duel_participation() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    at_time timestamptz;
    seat uuid;
BEGIN
    IF NEW.guest_id IS NULL THEN RETURN NEW; END IF;
    IF TG_OP='UPDATE' AND NEW.guest_id IS NOT DISTINCT FROM OLD.guest_id THEN RETURN NEW; END IF;
    -- Lock in UUID order across rooms and instances. The following reads see committed earlier admissions.
    PERFORM id FROM winext.users WHERE id IN (NEW.host_id,NEW.guest_id) ORDER BY id FOR NO KEY UPDATE;
    at_time := clock_timestamp();
    IF NEW.scheduled_at<=at_time THEN
        RAISE EXCEPTION USING ERRCODE='WX184', MESSAGE='room_closed';
    END IF;
    NEW.paired_on := (at_time AT TIME ZONE 'Asia/Tehran')::date;
    FOREACH seat IN ARRAY ARRAY[NEW.guest_id,NEW.host_id] LOOP
        IF (SELECT plan FROM winext.membership_at(seat,at_time))='basic' AND EXISTS (
            SELECT 1 FROM winext.duels d WHERE d.paired_on=NEW.paired_on
            AND (d.host_id=seat OR d.guest_id=seat) AND d.id<>NEW.id OFFSET 1 LIMIT 1
        ) THEN
            IF seat=NEW.guest_id THEN
                RAISE EXCEPTION USING ERRCODE='WX182', MESSAGE='duel_quota_reached';
            END IF;
            RAISE EXCEPTION USING ERRCODE='WX183', MESSAGE='opponent_duel_quota_reached';
        END IF;
    END LOOP;
    RETURN NEW;
END;
$$;
CREATE TRIGGER duel_participation_day BEFORE INSERT OR UPDATE OF guest_id ON winext.duels
    FOR EACH ROW EXECUTE FUNCTION winext.record_duel_participation();
CREATE INDEX duel_host_day ON winext.duels (host_id, paired_on) WHERE paired_on IS NOT NULL;
CREATE INDEX duel_guest_day ON winext.duels (guest_id, paired_on) WHERE paired_on IS NOT NULL;

-- Stable IDs for quota reservations and invitations. Challenge content is stored separately in task 22.
CREATE TABLE winext.public_challenge_reservations (
    challenge_id uuid PRIMARY KEY,
    owner_id uuid NOT NULL REFERENCES winext.users ON DELETE CASCADE,
    quota_month integer NOT NULL CHECK (quota_month > 0 AND quota_month % 100 BETWEEN 1 AND 12),
    submitted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
    reviewed_by uuid REFERENCES winext.users,
    reviewed_at timestamptz,
    CHECK ((status = 'pending') = (reviewed_by IS NULL)),
    CHECK ((status = 'pending') = (reviewed_at IS NULL))
);
CREATE INDEX public_challenge_monthly_usage ON winext.public_challenge_reservations (owner_id, quota_month)
    WHERE status <> 'rejected';

CREATE TABLE winext.challenge_invitations (
    challenge_id uuid NOT NULL REFERENCES winext.public_challenge_reservations ON DELETE CASCADE,
    inviter_id uuid NOT NULL REFERENCES winext.users ON DELETE CASCADE,
    code uuid UNIQUE NOT NULL DEFAULT gen_random_uuid(),
    PRIMARY KEY (challenge_id, inviter_id)
);
CREATE TABLE winext.challenge_invite_acceptances (
    challenge_id uuid NOT NULL,
    inviter_id uuid NOT NULL,
    invitee_id uuid NOT NULL REFERENCES winext.users ON DELETE CASCADE,
    accepted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    PRIMARY KEY (challenge_id, invitee_id),
    FOREIGN KEY (challenge_id, inviter_id) REFERENCES winext.challenge_invitations ON DELETE CASCADE,
    CHECK (inviter_id <> invitee_id)
);
CREATE INDEX challenge_invites_by_sender ON winext.challenge_invite_acceptances (challenge_id, inviter_id);

CREATE TABLE winext.public_challenge_members (
    challenge_id uuid NOT NULL REFERENCES winext.public_challenge_reservations ON DELETE CASCADE,
    user_id uuid NOT NULL REFERENCES winext.users ON DELETE CASCADE,
    joined_at timestamptz NOT NULL,
    PRIMARY KEY (challenge_id, user_id)
);
