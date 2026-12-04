import type { Pool, PoolClient } from "pg";
import { transaction } from "./transaction.ts";
import { AuthError } from "./identity.ts";

export const roles = ["user", "coach", "content_admin", "support_admin", "finance_admin", "admin"] as const;
type Role = typeof roles[number];

async function requireRole(db: PoolClient, actor: string, role: Role) {
  const match = await db.query("SELECT 1 FROM winext.users WHERE id=$1 AND role=$2", [actor, role]);
  if (!match.rowCount) throw new AuthError(403, "forbidden");
}

async function currentRole(db: PoolClient, id: string): Promise<Role> {
  const {rows} = await db.query<{role: Role}>("SELECT role FROM winext.users WHERE id=$1", [id]);
  if (!rows.length) throw new AuthError(404, "account_not_found");
  return rows[0].role;
}

// Serialize infrequent privilege changes, including cross-demotions and first-admin setup.
async function lockAccessChanges(db: PoolClient) {
  await db.query("SELECT pg_advisory_xact_lock(60493823)");
}

export async function bootstrapAdmin(pool: Pool, userId: string) {
  await transaction(pool, async db => {
    await lockAccessChanges(db);
    if ((await db.query("SELECT 1 FROM winext.users WHERE role='admin' LIMIT 1")).rowCount) {
      throw new AuthError(409, "admin_already_exists");
    }
    const changed = await db.query(`UPDATE winext.users SET role='admin'
      WHERE id=$1 AND phone IS NOT NULL AND role='user' RETURNING id`, [userId]);
    if (!changed.rowCount) throw new AuthError(409, "verified_regular_account_required");
    await db.query(`INSERT INTO winext.access_audit(action,target_id,old_role,new_role)
      VALUES ('admin.bootstrap',$1,'user','admin')`, [userId]);
  });
}

export async function changeRole(pool: Pool, actor: string, target: string, role: Role) {
  await transaction(pool, async db => {
    await lockAccessChanges(db);
    await requireRole(db, actor, "admin");
    if (actor === target) throw new AuthError(409, "cannot_change_own_role");
    const previous = await currentRole(db, target);
    if (role === previous) return;
    if (previous === "coach") {
      await db.query(`WITH removed AS (
        DELETE FROM winext.coach_users WHERE coach_id=$2 RETURNING user_id
      ) INSERT INTO winext.access_audit(actor_id,action,target_id,coach_id)
        SELECT $1,'coach.remove',user_id,$2 FROM removed`, [actor,target]);
    }
    await db.query("UPDATE winext.users SET role=$2 WHERE id=$1", [target,role]);
    await db.query(`INSERT INTO winext.access_audit(actor_id,action,target_id,old_role,new_role)
      VALUES ($1,'role.change',$2,$3,$4)`, [actor,target,previous,role]);
  });
}

export async function changeCoachScope(pool: Pool, actor: string, coach: string, user: string, grant: boolean) {
  await transaction(pool, async db => {
    await lockAccessChanges(db);
    await requireRole(db, actor, "admin");
    if (await currentRole(db, coach) !== "coach") throw new AuthError(409, "coach_role_required");
    if (coach === user) throw new AuthError(409, "cannot_assign_self");
    await currentRole(db, user);
    const changed = grant
      ? await db.query("INSERT INTO winext.coach_users VALUES ($1,$2) ON CONFLICT DO NOTHING", [coach,user])
      : await db.query("DELETE FROM winext.coach_users WHERE coach_id=$1 AND user_id=$2", [coach,user]);
    if (changed.rowCount) {
      await db.query("INSERT INTO winext.access_audit(actor_id, action, target_id, coach_id) VALUES ($1,$2,$3,$4)",
        [actor,grant ? "coach.assign" : "coach.remove",user,coach]);
    }
  });
}

export async function coachLookup(pool: Pool, actor: string, user: string) {
  // One snapshot for permission, scope and projection.
  const {rows} = await pool.query(`SELECT u.role, member.id, member.display_name AS "displayName"
    FROM winext.users u LEFT JOIN winext.coach_users scope
      ON scope.coach_id=u.id AND scope.user_id=$2 AND u.role='coach'
    LEFT JOIN winext.users member ON member.id=scope.user_id WHERE u.id=$1`, [actor,user]);
  if (rows[0]?.role !== "coach") throw new AuthError(403, "forbidden");
  if (!rows[0].id) throw new AuthError(404, "account_not_found");
  return {id: rows[0].id, displayName: rows[0].displayName};
}

export async function readAudit(pool: Pool, actor: string, before: string | null) {
  return transaction(pool, async db => {
    // Hold the actor's current permission until the read finishes.
    const allowed = await db.query("SELECT 1 FROM winext.users WHERE id=$1 AND role='admin' FOR SHARE", [actor]);
    if (!allowed.rowCount) throw new AuthError(403, "forbidden");
    const {rows} = await db.query(`SELECT id,occurred_at AS "occurredAt",actor_id AS "actorId",
      action,target_id AS "targetId",coach_id AS "coachId",old_role AS "oldRole",new_role AS "newRole"
      FROM winext.access_audit WHERE ($1::bigint IS NULL OR id<$1) ORDER BY id DESC LIMIT 51`, [before]);
    const entries = rows.slice(0,50);
    return {entries, nextBefore: rows.length>50 ? entries[49].id : null};
  });
}
