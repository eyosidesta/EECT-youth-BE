import { BadRequestException, Body, Controller, Get, Inject, Module, Put } from "@nestjs/common";
import { IsBoolean, IsInt, IsNotEmpty, IsString, Matches, Max, MaxLength, Min } from "class-validator";
import { eq } from "drizzle-orm";
import { ActivityService } from "../activity/activity.service.js";
import { CurrentUser, MinRole, Public, type SignedInUser } from "../auth/access.js";
import { DB, type Db } from "../db/db.module.js";
import { settings } from "../db/schema.js";
import { Trim } from "../events/event.dto.js";

class WeeklyProgramDto {
  @IsBoolean() weekly_enabled: boolean;
  @Trim() @IsString() @IsNotEmpty({ message: "Please give the weekly program a name." }) @MaxLength(100) weekly_title: string;
  @IsInt() @Min(0) @Max(6) weekly_day: number;
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/, { message: "Please choose a start time." }) weekly_time: string;
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/, { message: "Please choose an end time." }) weekly_end_time: string;
  @IsString() @MaxLength(200) weekly_location: string;
}

@Controller("settings")
export class SettingsController {
  constructor(@Inject(DB) private readonly db: Db, private readonly activity: ActivityService) {}

  @Get()
  @Public()
  async read() {
    const [row] = await this.db.select().from(settings);
    return row;
  }

  @Put()
  @MinRole("admin")
  async save(@CurrentUser() user: SignedInUser, @Body() dto: WeeklyProgramDto) {
    if (dto.weekly_end_time <= dto.weekly_time) throw new BadRequestException("The end time must be after the start time.");
    return this.db.transaction(async (tx) => {
      const [row] = await tx.update(settings).set(dto).where(eq(settings.id, 1)).returning();
      await this.activity.log(tx, user, "Changed the weekly program");
      return row;
    });
  }
}

@Module({ controllers: [SettingsController] })
export class SettingsModule {}
