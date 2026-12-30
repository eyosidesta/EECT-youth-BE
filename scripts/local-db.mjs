// Runs a PostgreSQL server for development, with its data in .local-db/. Stop it with Ctrl+C.
import { existsSync } from "node:fs";
import EmbeddedPostgres from "embedded-postgres";

const dir = ".local-db";
const isNew = !existsSync(`${dir}/PG_VERSION`);
const db = new EmbeddedPostgres({
  databaseDir: dir, user: "postgres", password: "postgres", port: 54329, persistent: true,
  initdbFlags: ["--encoding=UTF8", "--locale=C"], postgresFlags: ["-c", "listen_addresses=127.0.0.1"], onLog: () => {},
});
if (isNew) await db.initialise();
await db.start();
if (isNew) await db.createDatabase("eect");
console.log("Local database is running at postgresql://postgres:postgres@127.0.0.1:54329/eect");
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, async () => { await db.stop(); process.exit(0); });
