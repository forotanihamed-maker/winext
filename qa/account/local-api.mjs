// Isolated loopback fixture for testing the real account API before SMS provisioning.
import { randomBytes } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { createPool } from "../../backend/src/db.ts";
import { createApi } from "../../backend/src/server.ts";
import { migrate } from "../../backend/src/migrate.ts";

const database = new URL(process.env.TEST_DATABASE_URL ?? "");
if (
  !["localhost", "127.0.0.1"].includes(database.hostname) ||
  !/^\/winext_accountqa_[a-z0-9_]+$/.test(database.pathname)
) {
  throw new Error(
    "Use a separate local database named winext_accountqa_<name>.",
  );
}
const pool = createPool(database.toString());
await migrate(pool);
const mailbox = new URL("../../.local/account-qa/", import.meta.url);
await mkdir(mailbox, { recursive: true, mode: 0o700 });
const port = Number(process.env.QA_API_PORT ?? 3001);
const server = createApi(pool, undefined, {
  otpSecret: randomBytes(32).toString("hex"),
  sendCode: async (phone, code) => {
    const file = phone === "+989990000001" ? "latest-code.txt" :
      phone === "+989990000002" ? "guest-code.txt" : null;
    if (!file) throw new Error("Unexpected test recipient");
    await writeFile(new URL(file, mailbox), code, { mode: 0o600 });
  },
});
server.listen(port, "127.0.0.1", () =>
  console.log("Local account QA API listening on " + port),
);
for (const signal of ["SIGINT", "SIGTERM"])
  process.once(signal, () => server.close(() => pool.end()));
