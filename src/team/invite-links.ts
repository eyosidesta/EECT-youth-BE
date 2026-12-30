import { and, eq, isNull } from "drizzle-orm";
import { hashToken, newToken } from "../auth/crypto.js";
import type { Db } from "../db/db.module.js";
import { invites, type Role } from "../db/schema.js";

const DAY = 86_400_000;

/** Makes a one-time link token. Any earlier link for the same person stops working. */
export async function createInvite(db: Pick<Db, "insert" | "delete">, { email, role, userId = null }: { email: string; role: Role; userId?: string | null }) {
  await db.delete(invites).where(userId ? eq(invites.user_id, userId) : and(eq(invites.email, email), isNull(invites.user_id)));
  const token = newToken();
  const expires_at = new Date(Date.now() + (userId ? 1 : 7) * DAY);
  await db.insert(invites).values({ token_hash: hashToken(token), email, role, user_id: userId, expires_at });
  return { token, expires_at };
}
