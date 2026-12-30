import { BadRequestException, ConflictException, Inject, Injectable, UnauthorizedException } from "@nestjs/common";
import { and, eq, gt, lt, ne, sql } from "drizzle-orm";
import { ActivityService } from "../activity/activity.service.js";
import { DB, type Db } from "../db/db.module.js";
import { invites, sessions, users } from "../db/schema.js";
import type { SignedInUser } from "./access.js";
import { SESSION_DAYS } from "./cookie.js";
import { hashPassword, hashToken, newToken, verifyPassword } from "./crypto.js";

const MAX_FAILED_LOGINS = 10;
const publicUser = { id: users.id, name: users.name, email: users.email, role: users.role };
const BAD_LINK = "This link has expired or was already used. Please ask for a new one.";

@Injectable()
export class AuthService {
  /** Checked when the email is unknown, so both cases take the same time. */
  private readonly decoyHash = hashPassword(newToken());

  constructor(@Inject(DB) private readonly db: Db, private readonly activity: ActivityService) {}

  async userForSession(token?: string): Promise<SignedInUser | null> {
    if (!token) return null;
    const [user] = await this.db
      .select(publicUser)
      .from(sessions)
      .innerJoin(users, eq(users.id, sessions.user_id))
      .where(and(eq(sessions.token_hash, hashToken(token)), gt(sessions.expires_at, new Date())));
    return user ?? null;
  }

  async signIn(email: string, password: string) {
    const [user] = await this.db.select().from(users).where(eq(users.email, email));
    const correct = await verifyPassword(password, user?.password_hash ?? (await this.decoyHash));
    const locked = user?.locked_until && user.locked_until > new Date();
    if (!user || !correct || locked) {
      if (user && !locked) await this.countFailure(user.id);
      // The same message every time, so it does not reveal who has an account
      throw new UnauthorizedException("The email or password is not correct. After several wrong tries, sign-in is paused for 15 minutes.");
    }
    await this.db.update(users).set({ failed_logins: 0, locked_until: null, last_login_at: new Date() }).where(eq(users.id, user.id));
    return this.startSession(this.db, user);
  }

  private countFailure(id: string) {
    const isLast = sql`${users.failed_logins} + 1 >= ${MAX_FAILED_LOGINS}`;
    return this.db
      .update(users)
      .set({
        failed_logins: sql`case when ${isLast} then 0 else ${users.failed_logins} + 1 end`,
        locked_until: sql`case when ${isLast} then now() + interval '15 minutes' else ${users.locked_until} end`,
      })
      .where(eq(users.id, id));
  }

  private async startSession(db: Pick<Db, "insert" | "delete">, { id, name, email, role }: SignedInUser) {
    const token = newToken();
    await db.delete(sessions).where(lt(sessions.expires_at, new Date()));
    await db.insert(sessions).values({ token_hash: hashToken(token), user_id: id, expires_at: new Date(Date.now() + SESSION_DAYS * 86_400_000) });
    return { token, user: { id, name, email, role } };
  }

  async signOut(token?: string) {
    if (token) await this.db.delete(sessions).where(eq(sessions.token_hash, hashToken(token)));
  }

  async changePassword(user: SignedInUser, current: string, next: string, token?: string) {
    const [row] = await this.db.select().from(users).where(eq(users.id, user.id));
    if (!row || !(await verifyPassword(current, row.password_hash))) throw new BadRequestException("Your current password is not correct.");
    const password_hash = await hashPassword(next);
    await this.db.transaction(async (tx) => {
      await tx.update(users).set({ password_hash }).where(eq(users.id, user.id));
      // Sign out everywhere else
      await tx.delete(sessions).where(and(eq(sessions.user_id, user.id), ne(sessions.token_hash, hashToken(token ?? ""))));
      await this.activity.log(tx, user, "Changed their password");
    });
  }

  async checkInvite(token: string) {
    const [invite] = await this.db
      .select({ email: invites.email, role: invites.role, user_id: invites.user_id, name: users.name })
      .from(invites)
      .leftJoin(users, eq(users.id, invites.user_id))
      .where(and(eq(invites.token_hash, hashToken(token)), gt(invites.expires_at, new Date())));
    if (!invite) throw new BadRequestException(BAD_LINK);
    return { email: invite.email, role: invite.role, name: invite.name ?? "", is_reset: invite.user_id !== null };
  }

  async acceptInvite(token: string, name: string, password: string) {
    await this.checkInvite(token); // before the slow password hashing
    const password_hash = await hashPassword(password);
    return this.db.transaction(async (tx) => {
      // Deleting the link first makes sure it works only once
      const [invite] = await tx
        .delete(invites)
        .where(and(eq(invites.token_hash, hashToken(token)), gt(invites.expires_at, new Date())))
        .returning();
      if (!invite) throw new BadRequestException(BAD_LINK);

      if (invite.user_id) {
        const [user] = await tx.update(users).set({ password_hash, failed_logins: 0, locked_until: null, last_login_at: new Date() }).where(eq(users.id, invite.user_id)).returning(publicUser);
        await tx.delete(sessions).where(eq(sessions.user_id, user.id));
        await this.activity.log(tx, user, "Chose a new password with a reset link");
        return this.startSession(tx, user);
      }
      const [user] = await tx
        .insert(users)
        .values({ email: invite.email, name, role: invite.role, password_hash, last_login_at: new Date() })
        .onConflictDoNothing()
        .returning(publicUser);
      if (!user) throw new ConflictException("There is already an account with this email.");
      await this.activity.log(tx, user, "Joined the dashboard");
      return this.startSession(tx, user);
    });
  }
}
