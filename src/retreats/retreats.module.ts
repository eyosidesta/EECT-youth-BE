import { Body, Controller, Delete, Get, HttpCode, Inject, Module, NotFoundException, Param, ParseUUIDPipe, Post, Put } from "@nestjs/common";
import { desc, eq } from "drizzle-orm";
import { ActivityService } from "../activity/activity.service.js";
import { CurrentUser, MinRole, Public, type SignedInUser } from "../auth/access.js";
import { checkCanSave, savableBy } from "../auth/drafts.js";
import { DB, type Db } from "../db/db.module.js";
import { retreats } from "../db/schema.js";
import { SaveRetreatDto } from "./retreat.dto.js";

@Controller("retreats")
export class RetreatsController {
  constructor(@Inject(DB) private readonly db: Db, private readonly activity: ActivityService) {}

  @Get()
  @Public()
  list() {
    return this.db.select().from(retreats).where(eq(retreats.published, true)).orderBy(desc(retreats.year));
  }

  /** Drafts too, for the dashboard. */
  @Get("all")
  @MinRole("editor")
  listAll() {
    return this.db.select().from(retreats).orderBy(desc(retreats.year));
  }

  @Post()
  @MinRole("editor")
  async create(@CurrentUser() user: SignedInUser, @Body() dto: SaveRetreatDto) {
    checkCanSave(user, dto);
    return this.db.transaction(async (tx) => {
      const [retreat] = await tx.insert(retreats).values(dto).returning();
      await this.activity.log(tx, user, `Added the retreat "${retreat.title}"${retreat.published ? "" : " (draft)"}`);
      return retreat;
    });
  }

  @Put(":id")
  @MinRole("editor")
  async update(@CurrentUser() user: SignedInUser, @Param("id", ParseUUIDPipe) id: string, @Body() dto: SaveRetreatDto) {
    checkCanSave(user, dto);
    return this.db.transaction(async (tx) => {
      const [retreat] = await tx.update(retreats).set(dto).where(savableBy(user, retreats, id)).returning();
      if (!retreat) throw new NotFoundException("This retreat was not found, or it is already published and only an admin can change it.");
      await this.activity.log(tx, user, `Changed the retreat "${retreat.title}"`);
      return retreat;
    });
  }

  @Delete(":id")
  @MinRole("admin")
  @HttpCode(204)
  async remove(@CurrentUser() user: SignedInUser, @Param("id", ParseUUIDPipe) id: string) {
    await this.db.transaction(async (tx) => {
      const [retreat] = await tx.delete(retreats).where(eq(retreats.id, id)).returning({ title: retreats.title });
      if (!retreat) throw new NotFoundException("This retreat was not found.");
      await this.activity.log(tx, user, `Deleted the retreat "${retreat.title}"`);
    });
  }
}

@Module({ controllers: [RetreatsController] })
export class RetreatsModule {}
