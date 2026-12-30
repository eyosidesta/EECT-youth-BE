// Builds the backend, then tests it against a temporary PostgreSQL that is deleted afterwards.
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import EmbeddedPostgres from "embedded-postgres";

const run = (command, args, env) => spawnSync(command, args, { stdio: "inherit", env: { ...process.env, ...env } }).status ?? 1;
// Its own folder, so a running "npm run dev" is not disturbed
rmSync(".test-build", { recursive: true, force: true });
if (run("npx", ["tsc", "--outDir", ".test-build"])) process.exit(1);

const dir = mkdtempSync(join(tmpdir(), "eect-test-"));
const port = 54330;
const db = new EmbeddedPostgres({
  databaseDir: dir, user: "postgres", password: "postgres", port, persistent: false,
  initdbFlags: ["--encoding=UTF8", "--locale=C"], postgresFlags: ["-c", "listen_addresses=127.0.0.1"], onLog: () => {},
});
let status = 1;
try {
  await db.initialise();
  await db.start();
  // Each test file gets its own database, so they can run at the same time
  const files = readdirSync("test").filter((f) => f.endsWith(".test.mjs"));
  const results = [];
  for (const [i, file] of files.entries()) {
    await db.createDatabase(`test${i}`);
    const env = { DATABASE_URL: `postgresql://postgres:postgres@127.0.0.1:${port}/test${i}` };
    if (run("node", [".test-build/db/migrate.js"], env)) throw new Error("The migrations failed.");
    results.push(new Promise((done) => spawn("node", ["--test", `test/${file}`], { stdio: "inherit", env: { ...process.env, ...env } }).on("exit", (code) => done(code ?? 1))));
  }
  status = Math.max(...(await Promise.all(results)));
} finally {
  await db.stop();
  rmSync(dir, { recursive: true, force: true });
}
process.exitCode = status;
