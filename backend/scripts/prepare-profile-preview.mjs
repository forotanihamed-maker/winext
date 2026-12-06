import { createPool } from "../src/db.ts";
import { migrate } from "../src/migrate.ts";

const password = process.env.WINEXT_PROFILE_TEST_PASSWORD;
if (!password || password.trim().length < 16 || password.length > 128)
  throw new Error("Set WINEXT_PROFILE_TEST_PASSWORD (16–128 characters) for this test deployment.");
if (!process.env.DATABASE_URL || !process.env.DATABASE_URL_UNPOOLED)
  throw new Error("Connect the dedicated Neon test database and set DATABASE_URL and DATABASE_URL_UNPOOLED.");

// Migrate over a direct connection. Functions use the pooled URL at request time.
const pool = createPool(process.env.DATABASE_URL_UNPOOLED, {max:1, connectionTimeoutMillis:15000});
try {
  await migrate(pool);
  console.log("Profile-test database migrations applied.");
} finally {
  await pool.end();
}
