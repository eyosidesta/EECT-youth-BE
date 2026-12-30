import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { and, asc, count, eq, getTableColumns, type SQL } from "drizzle-orm";
import { ActivityService } from "../activity/activity.service.js";
import { type SignedInUser } from "../auth/access.js";
import { checkCanSave, savableBy } from "../auth/drafts.js";
import { DB, type Db } from "../db/db.module.js";
import { events, registrations } from "../db/schema.js";
import { checkAnswers, pickNameEmail } from "./answers.js";
import type { SaveEventDto } from "./event.dto.js";

@Injectable()
export class EventsService {
  constructor(@Inject(DB) private readonly db: Db, private readonly activity: ActivityService) {}

  /** Published events with how many people signed up (never who). */
  listPublished() {
    return this.withCounts(eq(events.published, true));
  }

  listAll() {
    return this.withCounts();
  }

  private withCounts(where?: SQL) {
    return this.db
      .select({ ...getTableColumns(events), registered_count: count(registrations.id) })
      .from(events)
      .leftJoin(registrations, eq(registrations.event_id, events.id))
      .where(where)
      .groupBy(events.id)
      .orderBy(asc(events.starts_at));
  }

  async create(user: SignedInUser, dto: SaveEventDto) {
    this.check(user, dto);
    return this.db.transaction(async (tx) => {
      const [event] = await tx.insert(events).values(dto).returning();
      await this.activity.log(tx, user, `Created the event "${event.title}"${event.published ? "" : " (draft)"}`);
      return event;
    });
  }

  async update(user: SignedInUser, id: string, dto: SaveEventDto) {
    this.check(user, dto);
    return this.db.transaction(async (tx) => {
      const [event] = await tx.update(events).set(dto).where(savableBy(user, events, id)).returning();
      if (!event) throw new NotFoundException("This event was not found, or it is already published and only an admin can change it.");
      await this.activity.log(tx, user, `Changed the event "${event.title}"`);
      return event;
    });
  }

  async remove(user: SignedInUser, id: string) {
    await this.db.transaction(async (tx) => {
      const [event] = await tx.delete(events).where(eq(events.id, id)).returning({ title: events.title });
      if (!event) throw new NotFoundException("This event was not found.");
      await this.activity.log(tx, user, `Deleted the event "${event.title}"`);
    });
  }

  registrations(eventId: string) {
    return this.db.select().from(registrations).where(eq(registrations.event_id, eventId)).orderBy(asc(registrations.created_at));
  }

  async removeRegistration(user: SignedInUser, eventId: string, id: string) {
    await this.db.transaction(async (tx) => {
      const [removed] = await tx.delete(registrations).where(and(eq(registrations.id, id), eq(registrations.event_id, eventId))).returning({ id: registrations.id });
      if (!removed) throw new NotFoundException("This sign-up was not found.");
      const [event] = await tx.select({ title: events.title }).from(events).where(eq(events.id, eventId));
      await this.activity.log(tx, user, `Removed a sign-up from "${event.title}"`);
    });
  }

  private check(user: SignedInUser, dto: SaveEventDto) {
    checkCanSave(user, dto);
    if (dto.ends_at && dto.ends_at < dto.starts_at) throw new BadRequestException("The end time is before the start time.");
    if (dto.registration_enabled && !dto.form_fields.length) throw new BadRequestException("Add at least one question to the registration form.");
    const noChoices = dto.form_fields.find((f) => ["select", "radio", "checkbox"].includes(f.type) && !f.options.length);
    if (noChoices) throw new BadRequestException(`"${noChoices.label}" needs at least one choice.`);
  }

  async register(eventId: string, input: Record<string, unknown>) {
    return this.db.transaction(async (tx) => {
      // Locking the event makes sign-ups for it wait their turn, so two people cannot take the last spot
      const [event] = await tx
        .select()
        .from(events)
        .where(and(eq(events.id, eventId), eq(events.published, true)))
        .for("update");
      if (!event) throw new NotFoundException("This event was not found.");
      if (!event.registration_enabled) throw new ConflictException("Registration is not open for this event.");

      const now = new Date();
      const deadlinePassed = event.registration_deadline && now > event.registration_deadline;
      if (deadlinePassed || now > (event.ends_at ?? event.starts_at)) throw new ConflictException("Registration is closed.");

      const [{ taken }] = await tx.select({ taken: count() }).from(registrations).where(eq(registrations.event_id, eventId));
      if (event.capacity !== null && taken >= event.capacity) throw new ConflictException("Sorry, this event is full.");

      const answers = checkAnswers(event.form_fields, input);
      await tx.insert(registrations).values({ event_id: eventId, ...pickNameEmail(event.form_fields, answers), answers });
      return { registered_count: taken + 1 };
    });
  }
}
