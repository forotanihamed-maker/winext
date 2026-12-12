import { randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import { AuthError } from "./auth-error.ts";
import { subscriptionCalendarDays } from "./billing-calendar.ts";
import { lockMembershipAccounts, recordPaidPeriod } from "./membership.ts";
import type { PaidPlan } from "./membership-policy.ts";
import type { GatewayOrder, PaymentGateway } from "./payment-gateway.ts";
import { transaction } from "./transaction.ts";

type Reader = Pool | PoolClient;
type Order = GatewayOrder & {
  userId: string; plan: PaidPlan; months: number; status: "created" | "pending" | "unpaid" | "review" | "paid";
  merchantKey: string; authority: string | null;
};
const receiptColumns = `o.id, o.user_id AS "userId", o.plan, o.amount_rial/10 AS "amountToman", o.months, o.mode,
  o.status, o.review_reason AS "reviewReason", o.created_at AS "createdAt", o.paid_at AS "paidAt", o.bank_reference AS "bankReference",
  p.starts_at AS "startsAt", p.ends_at AS "endsAt"`;
const receiptTables = " FROM winext.subscription_orders o LEFT JOIN winext.subscription_periods p ON p.id=o.grant_id";
const missing = () => new AuthError(404, "payment_order_not_found");

export async function bindBillingMode(db: Reader, mode: PaymentGateway["mode"]) {
  await db.query("INSERT INTO winext.billing_environment (mode) VALUES ($1) ON CONFLICT DO NOTHING", [mode]);
  const allowed = await db.query("SELECT 1 FROM winext.billing_environment WHERE mode=$1", [mode]);
  if (!allowed.rowCount) throw new AuthError(503, "payment_environment_mismatch");
}

export async function billingPlans(pool: Pool) {
  const {rows} = await pool.query(`SELECT plan, amount_rial/10 AS "amountToman", months
    FROM winext.subscription_products WHERE enabled ORDER BY amount_rial, plan`);
  return rows;
}

async function lockOrder(db: PoolClient, id: string, owner?: string) {
  const {rows} = await db.query<Order>(`SELECT id, user_id AS "userId", plan, amount_rial AS "amountRial",
    months, status, merchant_key AS "merchantKey", authority FROM winext.subscription_orders
    WHERE id=$1 AND ($2::uuid IS NULL OR user_id=$2) FOR UPDATE`, [id, owner ?? null]);
  if (!rows.length) throw missing();
  return rows[0];
}

function orderGateway(gateway: PaymentGateway | null, order: Order) {
  if (!gateway || gateway.merchantKey !== order.merchantKey) throw new AuthError(503, "payment_gateway_unavailable");
  return gateway;
}

export async function orderReceipt(db: Reader, id: string, user: string) {
  const {rows} = await db.query("SELECT " + receiptColumns + receiptTables + " WHERE o.id=$1 AND o.user_id=$2", [id, user]);
  if (!rows.length) throw missing();
  return rows[0];
}

export async function checkout(pool: Pool, gateway: PaymentGateway | null, user: string, id: string, plan: unknown) {
  if (plan !== "pro" && plan !== "plus") throw new AuthError(400, "invalid_subscription_product");
  if (!gateway) throw new AuthError(503, "payment_gateway_unavailable");
  // Commit the quoted price before contacting the provider. A retry uses the same snapshot.
  await transaction(pool, async db => {
    await bindBillingMode(db, gateway.mode);
    await db.query(`INSERT INTO winext.subscription_orders (id,user_id,plan,amount_rial,months,mode,merchant_key)
      SELECT $1,$2,plan,amount_rial,months,$4,$5 FROM winext.subscription_products WHERE plan=$3 AND enabled
      ON CONFLICT (id) DO NOTHING`, [id,user,plan,gateway.mode,gateway.merchantKey]);
    const {rows} = await db.query("SELECT user_id, plan FROM winext.subscription_orders WHERE id=$1", [id]);
    if (!rows.length) throw new AuthError(409, "subscription_product_unavailable");
    if (rows[0].user_id !== user) throw missing();
    if (rows[0].plan !== plan) throw new AuthError(409, "payment_order_conflict");
  });
  return transaction(pool, async db => {
    const order = await lockOrder(db, id, user);
    let checkoutUrl: string | null = null;
    if (order.status === "created" || order.status === "pending") {
      const provider = orderGateway(gateway, order);
      let authority = order.authority;
      if (!authority) {
        authority = await provider.open(order);
        await db.query(`UPDATE winext.subscription_orders SET authority=$2, status='pending',
          opened_at=now(), next_check_at=now()+interval '2 minutes' WHERE id=$1`, [id, authority]);
      }
      checkoutUrl = provider.checkoutUrl(authority);
    }
    return {...await orderReceipt(db, id, user), checkoutUrl};
  });
}

type VerifySource = {owner: string} | {returnedAuthority: string} | {reconcile: true};

async function holdForReview(db: PoolClient, order: Order, reason: "payment_mismatch" | "payment_reference_conflict") {
  await db.query(`UPDATE winext.subscription_orders SET status='review', review_reason=$2, next_check_at=NULL
    WHERE id=$1`, [order.id, reason]);
  return orderReceipt(db, order.id, order.userId);
}

export async function verifyOrder(pool: Pool, gateway: PaymentGateway | null, id: string, source: VerifySource) {
  const receipt = await transaction(pool, async db => {
    const order = await lockOrder(db, id, "owner" in source ? source.owner : undefined);
    if ("returnedAuthority" in source && source.returnedAuthority !== order.authority) throw missing();
    if (order.status === "paid") return orderReceipt(db, id, order.userId);
    if (!order.authority) throw new AuthError(409, "payment_not_started");
    let result;
    try { result = await orderGateway(gateway, order).verify(order, order.authority); }
    catch (error) {
      if (error instanceof AuthError && error.message === "payment_mismatch") return holdForReview(db, order, "payment_mismatch");
      throw error;
    }
    // An ambiguous repeat response cannot clear an already detected discrepancy.
    if (order.status === "review" && (!result.paid || !result.reference)) return orderReceipt(db, id, order.userId);
    if (!result.paid) {
      // An automatic check may run while the shopper is still at the bank.
      await db.query(`UPDATE winext.subscription_orders SET status='unpaid'
        WHERE id=$1 AND ($2 OR next_check_at IS NULL)`, [id, !("reconcile" in source)]);
      return orderReceipt(db, id, order.userId);
    }
    if (result.reference) {
      // Serialize different orders quoting the same bank receipt, so the conflict is
      // recorded even if the next PSP response says "already verified" without a reference.
      await db.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [order.merchantKey + "/" + result.reference]);
      const used = await db.query("SELECT 1 FROM winext.subscription_orders WHERE merchant_key=$1 AND bank_reference=$2",
        [order.merchantKey, result.reference]);
      if (used.rowCount) return holdForReview(db, order, "payment_reference_conflict");
    }
    // Different paid orders for one account must append in order, even across API instances.
    await lockMembershipAccounts(db, [order.userId]);
    const timing = await db.query<{paid: Date; start: Date}>(`WITH current_payment AS (
      SELECT date_trunc('milliseconds',clock_timestamp()) AS paid)
      SELECT paid, greatest(paid, (SELECT max(ends_at) FROM winext.subscription_periods WHERE user_id=$1)) AS start
      FROM current_payment`, [order.userId]);
    const {paid, start} = timing.rows[0];
    const days = subscriptionCalendarDays(start, order.months);
    const end = await db.query(`SELECT (($1::timestamptz AT TIME ZONE 'Asia/Tehran') +
      make_interval(days => $2)) AT TIME ZONE 'Asia/Tehran' AS finish`, [start, days]);
    const grantId = randomUUID();
    await recordPaidPeriod(db, grantId, order.userId, {plan:order.plan, startsAt:start, endsAt:end.rows[0].finish});
    await db.query(`UPDATE winext.subscription_orders SET status='paid', paid_at=$2, grant_id=$3,
      bank_reference=$4, next_check_at=NULL, review_reason=NULL
      WHERE id=$1`, [id, paid, grantId, result.reference]);
    return orderReceipt(db, id, order.userId);
  });
  if (receipt.status === "review") throw new AuthError(409, receipt.reviewReason);
  return receipt;
}

// Claim a small batch before I/O, so another process can recover a lost callback or a stopped worker.
export async function reconcilePayments(pool: Pool, gateway: PaymentGateway) {
  const {rows} = await pool.query<{id: string}>(`WITH due AS (
    SELECT id FROM winext.subscription_orders WHERE merchant_key=$1 AND next_check_at<=now()
    ORDER BY next_check_at, id LIMIT 8 FOR UPDATE SKIP LOCKED)
    UPDATE winext.subscription_orders o SET next_check_at=CASE
      WHEN o.opened_at+interval '24 hours'<=now() THEN NULL
      WHEN o.opened_at+interval '30 minutes'>now() THEN now()+interval '4 minutes'
      ELSE now()+interval '30 minutes' END
    FROM due WHERE o.id=due.id RETURNING o.id`, [gateway.merchantKey]);
  for (const {id} of rows) {
    try { await verifyOrder(pool, gateway, id, {reconcile:true}); }
    catch (error) {
      console.error("Could not reconcile subscription payment", {orderId:id,
        code:error instanceof AuthError ? error.message : "database_error"});
    }
  }
}

export async function orderHistory(pool: Pool, user: string, finance: boolean, before: string | null) {
  if (before !== null && (!/^[1-9]\d{0,18}$/.test(before) || BigInt(before) > 9223372036854775807n)) {
    throw new AuthError(400, "invalid_cursor");
  }
  return transaction(pool, async db => {
    if (finance) {
      const permission = await db.query(`SELECT 1 FROM winext.users WHERE id=$1
        AND role IN ('finance_admin','admin') FOR SHARE`, [user]);
      if (!permission.rowCount) throw new AuthError(403, "forbidden");
    }
    const {rows} = await db.query("SELECT o.sequence, " + receiptColumns + receiptTables +
      ` WHERE ($1::uuid IS NULL OR o.user_id=$1) AND ($2::bigint IS NULL OR o.sequence<$2)
        ORDER BY o.sequence DESC LIMIT 51`, [finance ? null : user, before]);
    return {orders:rows.slice(0,50).map(({sequence:_sequence, ...receipt}) => receipt),
      nextBefore:rows.length > 50 ? rows[49].sequence : null};
  });
}
