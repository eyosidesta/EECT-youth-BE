import { Body, Controller, Delete, Get, HttpCode, Inject, Module, NotFoundException, Param, ParseUUIDPipe, Patch, Post } from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";
import { IsBoolean, IsEmail, IsIn, IsNotEmpty, IsString, MaxLength } from "class-validator";
import { desc, eq } from "drizzle-orm";
import { ActivityService } from "../activity/activity.service.js";
import { CurrentUser, MinRole, Public, type SignedInUser } from "../auth/access.js";
import { Email } from "../auth/auth.controller.js";
import { DB, type Db } from "../db/db.module.js";
import { MESSAGE_TOPICS, messages } from "../db/schema.js";
import { Trim } from "../events/event.dto.js";

class SendMessageDto {
  @Trim() @IsString() @IsNotEmpty({ message: "Please enter your name." }) @MaxLength(150) name: string;
  @Email() @IsEmail({}, { message: "Please enter a valid email address." }) @MaxLength(200) email: string;
  @Trim() @IsString() @MaxLength(50) phone: string;
  @IsIn(MESSAGE_TOPICS) topic: (typeof MESSAGE_TOPICS)[number];
  @IsString() @MaxLength(50) team: string;
  @Trim() @IsString() @MaxLength(4000) message: string;
}
class DoneDto {
  @IsBoolean() done: boolean;
}

/** Messages from the Connect page. Admins only, because they can hold prayer requests. */
@Controller("messages")
export class MessagesController {
  constructor(@Inject(DB) private readonly db: Db, private readonly activity: ActivityService) {}

  @Post()
  @Public()
  @HttpCode(204)
  @Throttle({ default: { ttl: 60_000, limit: 10 } })
  async send(@Body() dto: SendMessageDto) {
    await this.db.insert(messages).values(dto);
  }

  @Get()
  @MinRole("admin")
  list() {
    return this.db.select().from(messages).orderBy(messages.done, desc(messages.created_at)).limit(500);
  }

  @Patch(":id")
  @MinRole("admin")
  @HttpCode(204)
  async setDone(@Param("id", ParseUUIDPipe) id: string, @Body() { done }: DoneDto) {
    const { rowCount } = await this.db.update(messages).set({ done }).where(eq(messages.id, id));
    if (!rowCount) throw new NotFoundException("This message was not found.");
  }

  @Delete(":id")
  @MinRole("admin")
  @HttpCode(204)
  async remove(@CurrentUser() user: SignedInUser, @Param("id", ParseUUIDPipe) id: string) {
    await this.db.transaction(async (tx) => {
      const { rowCount } = await tx.delete(messages).where(eq(messages.id, id));
      if (!rowCount) throw new NotFoundException("This message was not found.");
      await this.activity.log(tx, user, "Deleted a message");
    });
  }
}

@Module({ controllers: [MessagesController] })
export class MessagesModule {}
