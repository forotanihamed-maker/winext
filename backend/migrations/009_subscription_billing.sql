CREATE TABLE winext.subscription_products (
    plan text PRIMARY KEY CHECK (plan IN ('pro', 'plus')),
    amount_rial integer NOT NULL CHECK (amount_rial > 0 AND amount_rial % 10 = 0),
    months smallint NOT NULL CHECK (months BETWEEN 1 AND 12),
    enabled boolean NOT NULL DEFAULT true
);
INSERT INTO winext.subscription_products (plan, amount_rial, months)
VALUES ('pro', 3650000, 2), ('plus', 13650000, 2);

-- A sandbox checkout must never buy time in a database used for live payments.
CREATE TABLE winext.billing_environment (
    singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
    mode text UNIQUE NOT NULL CHECK (mode IN ('sandbox', 'live'))
);

ALTER TABLE winext.subscription_periods
    ADD CONSTRAINT subscription_grant_identity UNIQUE (id, user_id, plan);

CREATE TABLE winext.subscription_orders (
    id uuid PRIMARY KEY,
    sequence bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
    user_id uuid NOT NULL REFERENCES winext.users,
    plan text NOT NULL REFERENCES winext.subscription_products,
    amount_rial integer NOT NULL CHECK (amount_rial > 0 AND amount_rial % 10 = 0),
    months smallint NOT NULL CHECK (months BETWEEN 1 AND 12),
    mode text NOT NULL REFERENCES winext.billing_environment(mode),
    merchant_key text NOT NULL,
    status text NOT NULL DEFAULT 'created' CHECK (status IN ('created','pending','unpaid','review','paid')),
    review_reason text CHECK (review_reason IN ('payment_mismatch','payment_reference_conflict')),
    authority text,
    bank_reference text,
    grant_id uuid UNIQUE,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    opened_at timestamptz,
    next_check_at timestamptz,
    paid_at timestamptz,
    UNIQUE (merchant_key, authority),
    UNIQUE (merchant_key, bank_reference),
    FOREIGN KEY (grant_id, user_id, plan) REFERENCES winext.subscription_periods(id, user_id, plan),
    CHECK ((status = 'created') = (authority IS NULL)),
    CHECK ((status = 'created') = (opened_at IS NULL)),
    CHECK (next_check_at IS NULL OR status IN ('pending', 'unpaid')),
    CHECK ((status = 'paid') = (paid_at IS NOT NULL)),
    CHECK ((status = 'paid') = (grant_id IS NOT NULL)),
    CHECK ((status = 'review') = (review_reason IS NOT NULL)),
    CHECK (bank_reference IS NULL OR status = 'paid')
);
CREATE INDEX subscription_order_history ON winext.subscription_orders (user_id, sequence DESC);
CREATE INDEX subscription_order_checks ON winext.subscription_orders (merchant_key,next_check_at)
    WHERE next_check_at IS NOT NULL;
