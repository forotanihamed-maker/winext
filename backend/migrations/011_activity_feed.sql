CREATE TABLE winext.inbox_events (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    recipient_id uuid NOT NULL REFERENCES winext.users ON DELETE CASCADE,
    actor_id uuid REFERENCES winext.users ON DELETE SET NULL,
    kind text NOT NULL CHECK (kind IN ('energy','invitation_accepted','challenge_joined','duel_paired')),
    source_id uuid,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    read_at timestamptz
);
CREATE INDEX inbox_recent ON winext.inbox_events(recipient_id,created_at DESC,id);
CREATE UNIQUE INDEX inbox_daily_energy ON winext.inbox_events(recipient_id,actor_id,((created_at AT TIME ZONE 'Asia/Tehran')::date)) WHERE kind='energy';

CREATE FUNCTION winext.notify_activity() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_TABLE_NAME='duels' THEN
        INSERT INTO winext.inbox_events(recipient_id,actor_id,kind,source_id) VALUES(NEW.host_id,NEW.guest_id,'duel_paired',NEW.id);
    ELSIF TG_TABLE_NAME='challenge_invite_acceptances' THEN
        INSERT INTO winext.inbox_events(recipient_id,actor_id,kind,source_id) VALUES(NEW.inviter_id,NEW.invitee_id,'invitation_accepted',NEW.challenge_id);
    ELSE
        INSERT INTO winext.inbox_events(recipient_id,actor_id,kind,source_id)
        SELECT owner_id,NEW.user_id,'challenge_joined',NEW.challenge_id FROM winext.public_challenge_reservations
        WHERE challenge_id=NEW.challenge_id AND owner_id<>NEW.user_id;
    END IF;
    RETURN NULL;
END;
$$;
CREATE TRIGGER inbox_duel_pair AFTER UPDATE OF guest_id ON winext.duels FOR EACH ROW
    WHEN (OLD.guest_id IS NULL AND NEW.guest_id IS NOT NULL) EXECUTE FUNCTION winext.notify_activity();
CREATE TRIGGER inbox_invitation AFTER INSERT ON winext.challenge_invite_acceptances FOR EACH ROW EXECUTE FUNCTION winext.notify_activity();
CREATE TRIGGER inbox_challenge AFTER INSERT ON winext.public_challenge_members FOR EACH ROW EXECUTE FUNCTION winext.notify_activity();

CREATE TABLE winext.duel_comments (
    id uuid PRIMARY KEY, duel_id uuid NOT NULL REFERENCES winext.duels ON DELETE CASCADE,
    author_id uuid NOT NULL REFERENCES winext.users ON DELETE CASCADE,
    body text NOT NULL CHECK (length(btrim(body)) BETWEEN 1 AND 500),
    created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX duel_comment_recent ON winext.duel_comments(duel_id,created_at DESC,id);
CREATE TABLE winext.duel_predictions (
    duel_id uuid NOT NULL REFERENCES winext.duels ON DELETE CASCADE,
    actor_id uuid NOT NULL REFERENCES winext.users ON DELETE CASCADE,
    choice text NOT NULL CHECK (choice IN ('host','guest','close')),
    PRIMARY KEY (duel_id,actor_id)
);
