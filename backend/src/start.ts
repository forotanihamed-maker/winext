import { createPool } from "./db.ts";
import { migrate } from "./migrate.ts";
import { createApi } from "./server.ts";
import { bindBillingMode, reconcilePayments } from "./billing.ts";
import { configuredGateway } from "./payment-gateway.ts";
import { configuredMedia } from "./media-store.ts";
import { purgeMedia } from "./media.ts";

const port = Number(process.env.PORT ?? 3001);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Invalid PORT");
const host = process.env.HOST ?? "127.0.0.1";
const gateway = configuredGateway();
const media = configuredMedia();
const pool = createPool();
try {
  await migrate(pool);
  if (gateway) await bindBillingMode(pool, gateway.mode);
} catch (error) {
  await pool.end();
  throw error;
}
const server = createApi(pool, undefined, undefined, gateway, media);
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
let mediaCleanupRunning = false;
const mediaTimer = setInterval(async () => {
  if (mediaCleanupRunning) return;
  mediaCleanupRunning = true;
  try { await purgeMedia(pool, media.store); }
  catch { console.error("Could not clean expired media objects"); }
  finally { mediaCleanupRunning = false; }
}, 60_000).unref();
const billingTimer = gateway ? setInterval(() => {
  void reconcilePayments(pool, gateway).catch(() => console.error("Could not check pending subscription payments"));
}, 60_000).unref() : null;
function shutdown() {
  clearInterval(cleanupTimer);
  clearInterval(mediaTimer);
  if (billingTimer) clearInterval(billingTimer);
  server.close(() => void pool.end());
}
process.once("SIGTERM", shutdown);
process.once("SIGINT", shutdown);
