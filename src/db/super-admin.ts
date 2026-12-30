// Prints a one-time link for the super admin to choose a password.
// Usage: npm run super-admin -- you@example.com   (run it again if the password is forgotten)
import "dotenv/config";
import { isEmail } from "class-validator";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import { createInvite } from "../team/invite-links.js";
import * as schema from "./schema.js";

const email = (process.argv[2] ?? "").trim().toLowerCase();
if (!isEmail(email)) {
  console.error("Please add your email: npm run super-admin -- you@example.com");
  process.exit(1);
}
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
try {
  const { token, isReset } = await drizzle(pool, { schema }).transaction(async (tx) => {
    const [existing] = await tx.select().from(schema.users).where(eq(schema.users.role, "super_admin"));
    if (existing && existing.email !== email) throw new Error(`There is already a super admin with a different email: ${existing.email}`);
    const [other] = await tx.select().from(schema.users).where(eq(schema.users.email, email));
    if (other && other.role !== "super_admin") throw new Error("This email already belongs to an admin or editor. Remove them first.");
    if (!existing) await tx.delete(schema.invites).where(eq(schema.invites.role, "super_admin"));
    const { token } = await createInvite(tx, { email, role: "super_admin", userId: existing?.id });
    return { token, isReset: Boolean(existing) };
  });
  const site = process.env.SITE_URL ?? "http://localhost:5173";
  console.log(`\nOpen this link to choose your password. It works once, for ${isReset ? "1 day" : "7 days"}. Do not share it.\n\n${site}/admin.html#invite=${token}\n`);
} catch (err) {
  console.error((err as Error).message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
