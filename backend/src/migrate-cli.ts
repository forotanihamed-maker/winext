import { createPool } from "./db.ts";
import { migrate } from "./migrate.ts";

const pool = createPool();
try {
  await migrate(pool);
  console.log("Database migrations are up to date");
} finally {
  await pool.end();
}
