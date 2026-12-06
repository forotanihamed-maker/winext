ALTER TABLE winext.duels
    ADD COLUMN listed boolean NOT NULL DEFAULT false,
    ADD COLUMN scheduled_at timestamptz,
    ADD COLUMN cancelled boolean NOT NULL DEFAULT false,
    ADD CONSTRAINT duel_cancelled_without_guest CHECK (NOT cancelled OR guest_id IS NULL);
CREATE INDEX duel_open_lobby ON winext.duels (exercise, created_at DESC)
    WHERE listed AND guest_id IS NULL AND NOT cancelled;
CREATE INDEX duel_host_history ON winext.duels (host_id, created_at DESC);
CREATE INDEX duel_guest_history ON winext.duels (guest_id, created_at DESC) WHERE guest_id IS NOT NULL;
