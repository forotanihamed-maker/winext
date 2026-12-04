import { createPool } from "./db.ts";
import { migrate } from "./migrate.ts";
import { createApi } from "./server.ts";

const port = Number(process.env.PORT ?? 3001);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Invalid PORT");
const host = process.env.HOST ?? "127.0.0.1";
const pool = createPool();
try {
  await migrate(pool);
} catch (error) {
  await pool.end();
  throw error;
}
const server = createApi(pool);
server.listen(port, host, () => console.log(`Listening on http://${host}:${port}`));
async function purgeExpiredAuthData() {
  try {
    await pool.query("DELETE FROM winext.otp_challenges WHERE expires_at<=now()");
    await pool.query("DELETE FROM winext.sessions WHERE expires_at<=now()");
    await pool.query("DELETE FROM winext.auth_limits WHERE resets_at<=now()");
  } catch {
    console.error("Could not purge expired authentication records");
  }
}
const cleanupTimer = setInterval(purgeExpiredAuthData, 60 * 60 * 1000);
cleanupTimer.unref();
function shutdown() {
  clearInterval(cleanupTimer);
  server.close(() => void pool.end());
}
process.once("SIGTERM", shutdown);
process.once("SIGINT", shutdown);
