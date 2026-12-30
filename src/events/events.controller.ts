import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, Put } from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";
import { IsObject } from "class-validator";
import { CurrentUser, MinRole, Public, type SignedInUser } from "../auth/access.js";
import { SaveEventDto } from "./event.dto.js";
import { EventsService } from "./events.service.js";

class RegisterDto {
  /** Answers by form field id. Checked against the event's own form in the service. */
  @IsObject()
  answers: Record<string, unknown>;
}

@Controller("events")
export class EventsController {
  constructor(private readonly events: EventsService) {}

  @Get()
  @Public()
  list() {
    return this.events.listPublished();
  }

  // Generous, because a whole group may sign up from the same church Wi-Fi
  @Post(":id/registrations")
  @Public()
  @Throttle({ default: { ttl: 60_000, limit: 30 } })
  register(@Param("id", ParseUUIDPipe) id: string, @Body() dto: RegisterDto) {
    return this.events.register(id, dto.answers);
  }

  /** Drafts too, for the dashboard. */
  @Get("all")
  @MinRole("editor")
  listAll() {
    return this.events.listAll();
  }

  @Post()
  @MinRole("editor")
  create(@CurrentUser() user: SignedInUser, @Body() dto: SaveEventDto) {
    return this.events.create(user, dto);
  }

  @Put(":id")
  @MinRole("editor")
  update(@CurrentUser() user: SignedInUser, @Param("id", ParseUUIDPipe) id: string, @Body() dto: SaveEventDto) {
    return this.events.update(user, id, dto);
  }

  @Delete(":id")
  @MinRole("admin")
  @HttpCode(204)
  remove(@CurrentUser() user: SignedInUser, @Param("id", ParseUUIDPipe) id: string) {
    return this.events.remove(user, id);
  }

  @Get(":id/registrations")
  @MinRole("admin")
  registrations(@Param("id", ParseUUIDPipe) id: string) {
    return this.events.registrations(id);
  }

  @Delete(":id/registrations/:registrationId")
  @MinRole("admin")
  @HttpCode(204)
  removeRegistration(
    @CurrentUser() user: SignedInUser,
    @Param("id", ParseUUIDPipe) id: string,
    @Param("registrationId", ParseUUIDPipe) registrationId: string,
  ) {
    return this.events.removeRegistration(user, id, registrationId);
  }
}
