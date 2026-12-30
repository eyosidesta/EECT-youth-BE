import { Body, ConflictException, Controller, Delete, Get, HttpCode, Inject, Module, NotFoundException, Param, ParseUUIDPipe, Patch, Post } from "@nestjs/common";
import { IsEmail, IsIn, MaxLength } from "class-validator";
import { and, asc, eq, gt, isNull, ne } from "drizzle-orm";
import { ActivityService } from "../activity/activity.service.js";
import { CurrentUser, MinRole, type SignedInUser } from "../auth/access.js";
import { Email } from "../auth/auth.controller.js";
import { DB, type Db } from "../db/db.module.js";
import { invites, users } from "../db/schema.js";
import { createInvite } from "./invite-links.js";

// The super admin account is only ever made with "npm run super-admin"
const GIVEABLE = ["editor", "admin"] as const;
class RoleDto {
  @IsIn(GIVEABLE) role: (typeof GIVEABLE)[number];
}
class InviteDto extends RoleDto {
  @Email() @IsEmail() @MaxLength(200) email: string;
}

@Controller("team")
@MinRole("super_admin")
export class TeamController {
  constructor(@Inject(DB) private readonly db: Db, private readonly activity: ActivityService) {}

  @Get()
  async list() {
    const [members, pending] = await Promise.all([
      this.db
        .select({ id: users.id, name: users.name, email: users.email, role: users.role, last_login_at: users.last_login_at })
        .from(users)
        .orderBy(asc(users.created_at)),
      this.db
        .select({ id: invites.id, email: invites.email, role: invites.role, expires_at: invites.expires_at })
        .from(invites)
        .where(and(isNull(invites.user_id), gt(invites.expires_at, new Date())))
        .orderBy(asc(invites.created_at)),
    ]);
    return { members, invites: pending };
  }

  @Post("invites")
  async invite(@CurrentUser() me: SignedInUser, @Body() { email, role }: InviteDto) {
    return this.db.transaction(async (tx) => {
      const [taken] = await tx.select({ id: users.id }).from(users).where(eq(users.email, email));
      if (taken) throw new ConflictException("This person is already on the team.");
      const invite = await createInvite(tx, { email, role });
      await this.activity.log(tx, me, `Invited ${email} as ${role}`);
      return invite;
    });
  }

  @Delete("invites/:id")
  @HttpCode(204)
  async cancelInvite(@CurrentUser() me: SignedInUser, @Param("id", ParseUUIDPipe) id: string) {
    await this.db.transaction(async (tx) => {
      const [invite] = await tx.delete(invites).where(and(eq(invites.id, id), isNull(invites.user_id))).returning();
      if (!invite) throw new NotFoundException("This invite was already used or cancelled.");
      await this.activity.log(tx, me, `Cancelled the invite for ${invite.email}`);
    });
  }

  @Patch(":id")
  async changeRole(@CurrentUser() me: SignedInUser, @Param("id", ParseUUIDPipe) id: string, @Body() { role }: RoleDto) {
    return this.db.transaction(async (tx) => {
      const [user] = await tx.update(users).set({ role }).where(this.otherLeader(id)).returning({ id: users.id, name: users.name, role: users.role });
      if (!user) throw new NotFoundException("This leader was not found.");
      await this.activity.log(tx, me, `Changed ${user.name}'s role to ${role}`);
      return user;
    });
  }

  @Post(":id/reset")
  async resetLink(@CurrentUser() me: SignedInUser, @Param("id", ParseUUIDPipe) id: string) {
    return this.db.transaction(async (tx) => {
      const [user] = await tx.select().from(users).where(this.otherLeader(id));
      if (!user) throw new NotFoundException("This leader was not found.");
      const invite = await createInvite(tx, { email: user.email, role: user.role, userId: user.id });
      await this.activity.log(tx, me, `Made a password reset link for ${user.name}`);
      return invite;
    });
  }

  @Delete(":id")
  @HttpCode(204)
  async remove(@CurrentUser() me: SignedInUser, @Param("id", ParseUUIDPipe) id: string) {
    await this.db.transaction(async (tx) => {
      const [user] = await tx.delete(users).where(this.otherLeader(id)).returning({ name: users.name });
      if (!user) throw new NotFoundException("This leader was not found.");
      await this.activity.log(tx, me, `Removed ${user.name} from the team`);
    });
  }

  /** The super admin account cannot be changed here, so nobody can lock themselves out. */
  private otherLeader(id: string) {
    return and(eq(users.id, id), ne(users.role, "super_admin"));
  }
}

@Module({ controllers: [TeamController] })
export class TeamModule {}
