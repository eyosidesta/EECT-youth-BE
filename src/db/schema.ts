import { sql } from "drizzle-orm";
import { boolean, check, index, integer, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

export const FIELD_TYPES = ["text", "textarea", "email", "phone", "number", "date", "select", "radio", "checkbox"] as const;

export interface FormField {
  id: string;
  label: string;
  type: (typeof FIELD_TYPES)[number];
  required: boolean;
  options: string[];
}
export type Answers = Record<string, string | string[]>;

const id = () => uuid().primaryKey().defaultRandom();
const when = () => timestamp({ withTimezone: true, mode: "date" });
const createdAt = () => when().notNull().defaultNow();

/** Property names match the column names, so rows can be sent to the website as they are. */
export const events = pgTable(
  "events",
  {
    id: id(),
    title: text().notNull(),
    description: text().notNull().default(""),
    starts_at: when().notNull(),
    ends_at: when(),
    location: text().notNull().default(""),
    audience: text({ enum: ["all", "youth", "ya"] }).notNull().default("all"),
    category: text({ enum: ["event", "retreat"] }).notNull().default("event"),
    published: boolean().notNull().default(false),
    featured: boolean().notNull().default(false),
    registration_enabled: boolean().notNull().default(false),
    registration_deadline: when(),
    capacity: integer(),
    form_fields: jsonb().$type<FormField[]>().notNull().default([]),
    created_at: createdAt(),
  },
  (t) => [
    index("events_starts_at_idx").on(t.starts_at),
    check("events_audience_check", sql`${t.audience} in ('all', 'youth', 'ya')`),
    check("events_category_check", sql`${t.category} in ('event', 'retreat')`),
    check("events_capacity_check", sql`${t.capacity} is null or ${t.capacity} > 0`),
  ],
);

/** One sign-up for one event. Anyone can sign up; this is not the member list. */
export const registrations = pgTable(
  "registrations",
  {
    id: id(),
    event_id: uuid().notNull().references(() => events.id, { onDelete: "cascade" }),
    name: text().notNull().default(""),
    email: text().notNull().default(""),
    answers: jsonb().$type<Answers>().notNull().default({}),
    created_at: createdAt(),
  },
  (t) => [index("registrations_event_id_idx").on(t.event_id)],
);

/** A single row (id = 1) with the weekly program shown in the countdown. */
export const settings = pgTable(
  "settings",
  {
    id: integer().primaryKey().default(1),
    weekly_enabled: boolean().notNull().default(true),
    weekly_title: text().notNull().default("Saturday Youth Program"),
    weekly_day: integer().notNull().default(6),
    weekly_time: text().notNull().default("18:30"),
    weekly_end_time: text().notNull().default("21:00"),
    weekly_location: text().notNull().default("Youth Room"),
  },
  (t) => [
    check("settings_single_row_check", sql`${t.id} = 1`),
    check("settings_weekly_day_check", sql`${t.weekly_day} between 0 and 6`),
  ],
);

export const retreats = pgTable("retreats", {
  id: id(),
  title: text().notNull(),
  year: integer(),
  theme: text().notNull().default(""),
  verse: text().notNull().default(""),
  dates: text().notNull().default(""),
  location: text().notNull().default(""),
  attendees: integer(),
  summary: text().notNull().default(""),
  guests: jsonb().$type<{ name: string; role: string; photo: string }[]>().notNull().default([]),
  highlights: jsonb().$type<string[]>().notNull().default([]),
  testimonies: jsonb().$type<{ quote: string; name: string }[]>().notNull().default([]),
  photos: jsonb().$type<{ src: string; caption: string }[]>().notNull().default([]),
  videos: jsonb().$type<{ url: string; youtube: string; title: string }[]>().notNull().default([]),
  published: boolean().notNull().default(false),
  created_at: createdAt(),
});

export const ROLES = ["editor", "admin", "super_admin"] as const;
export type Role = (typeof ROLES)[number];

/** Leaders who can sign in to the dashboard. */
export const users = pgTable(
  "users",
  {
    id: id(),
    email: text().notNull().unique(), // always lower case
    name: text().notNull(),
    role: text({ enum: ROLES }).notNull(),
    password_hash: text().notNull(),
    failed_logins: integer().notNull().default(0),
    locked_until: when(),
    last_login_at: when(),
    created_at: createdAt(),
  },
  (t) => [check("users_role_check", sql`${t.role} in ('editor', 'admin', 'super_admin')`)],
);

/** Only a hash of each token is stored, so a copy of the database cannot be used to sign in. */
export const sessions = pgTable(
  "sessions",
  {
    token_hash: text().primaryKey(),
    user_id: uuid().notNull().references(() => users.id, { onDelete: "cascade" }),
    expires_at: when().notNull(),
    created_at: createdAt(),
  },
  (t) => [index("sessions_user_id_idx").on(t.user_id)],
);

/** One-time links to join as a leader or, when user_id is set, to choose a new password. */
export const invites = pgTable(
  "invites",
  {
    id: id(),
    token_hash: text().notNull().unique(),
    email: text().notNull(),
    role: text({ enum: ROLES }).notNull(),
    user_id: uuid().references(() => users.id, { onDelete: "cascade" }),
    expires_at: when().notNull(),
    created_at: createdAt(),
  },
  (t) => [check("invites_role_check", sql`${t.role} in ('editor', 'admin', 'super_admin')`)],
);

export const activity = pgTable(
  "activity",
  {
    id: id(),
    user_id: uuid().references(() => users.id, { onDelete: "set null" }),
    user_name: text().notNull(), // kept after the leader is removed
    action: text().notNull(),
    created_at: createdAt(),
  },
  (t) => [index("activity_created_at_idx").on(t.created_at)],
);

export const MESSAGE_TOPICS = ["visit", "team", "bible", "prayer", "christ", "other"] as const;

/** Sent from the Connect page. */
export const messages = pgTable("messages", {
  id: id(),
  name: text().notNull(),
  email: text().notNull(),
  phone: text().notNull().default(""),
  topic: text({ enum: MESSAGE_TOPICS }).notNull(),
  team: text().notNull().default(""),
  message: text().notNull().default(""),
  done: boolean().notNull().default(false),
  created_at: createdAt(),
});
