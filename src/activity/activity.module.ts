import { Controller, Get, Global, Inject, Module } from "@nestjs/common";
import { desc } from "drizzle-orm";
import { MinRole } from "../auth/access.js";
import { DB, type Db } from "../db/db.module.js";
import { activity } from "../db/schema.js";
import { ActivityService } from "./activity.service.js";

@Controller("activity")
export class ActivityController {
  constructor(@Inject(DB) private readonly db: Db) {}

  @Get()
  @MinRole("super_admin")
  latest() {
    return this.db.select().from(activity).orderBy(desc(activity.created_at)).limit(200);
  }
}

@Global()
@Module({ controllers: [ActivityController], providers: [ActivityService], exports: [ActivityService] })
export class ActivityModule {}
