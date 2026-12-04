import { createPool } from "./db.ts";
import { bootstrapAdmin } from "./access.ts";

const id = process.argv[2];
if (!id || !/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(id)) {
  throw new Error("Usage: npm run admin:bootstrap -- <verified-user-uuid>");
}
const pool = createPool();
try {
  await bootstrapAdmin(pool, id);
  console.log("Initial administrator assigned");
} finally {
  await pool.end();
}
